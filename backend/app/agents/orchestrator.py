from __future__ import annotations

import contextlib
import contextvars
import re
import time
import uuid
from dataclasses import dataclass, field
from typing import Any

from google import genai
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types

from app.agents.routesync import build_routesync_agent
from app.agents.siteguard import build_siteguard_agent
from app.agents.supervisor import build_supervisor_agent
from app.config import get_settings
from app.models import (
    AgentKey,
    AgentStatus,
    ExecutionRecord,
    ExecutionStatus,
    ExecutionTimelineEvent,
    IncidentCreate,
    IncidentStatus,
    MultiChannelBrief,
    PlannedAction,
    Severity,
    TaskCreate,
    TaskStatus,
    UserContext,
    UserRole,
    utc_now_iso,
)
from app.repositories.base import BaseRepository
from app.services.audit_service import AuditService
from app.services.incident_service import IncidentService
from app.services.notification_service import NotificationService
from app.services.realtime import event_bus
from app.services.task_service import TaskService
from app.services.verification_service import VerificationService


@dataclass
class _RunCollector:
    user: UserContext
    selected_agent: str = "supervisor"
    intent: str = "operational_request"
    category: str = "General Operations"
    urgency: Severity = Severity.MEDIUM
    missing_fields: list[str] = field(default_factory=list)
    clarification_question: str | None = None
    planned_actions: list[PlannedAction] = field(default_factory=list)
    tool_events: list[str] = field(default_factory=list)


_collector_var: contextvars.ContextVar[_RunCollector | None] = contextvars.ContextVar(
    "omnipilot_run_collector", default=None
)


_HINGLISH_TERMS = (
    "manzil",
    "bijli",
    "taar",
    "nangi",
    "seedhi",
    "karo",
    "bhejo",
    "gaadi",
    "deri",
    "maal",
    "khatarnak",
    "pehli",
    "doosri",
    "teesri",
    "chauthi",
    "nahi",
    "bhai",
    "galti",
    "par",
    "hai",
)
_TANGLISH_TERMS = (
    "pakkathula",
    "pannunga",
    "anuppunga",
    "madi",
    "aayirukku",
    "aayiduchu",
    "irukku",
    "rendavathu",
    "moonavathu",
)


def _detect_language(transcript: str, language_hint: str = "auto") -> str:
    if any("\u0900" <= ch <= "\u097f" for ch in transcript):
        return "Hindi"
    if any("\u0b80" <= ch <= "\u0bff" for ch in transcript):
        return "Tamil"
    words = set(re.findall(r"[a-z]+", transcript.lower()))
    if words.intersection(_TANGLISH_TERMS) or language_hint.lower().startswith("ta"):
        return "Tanglish"
    if words.intersection(_HINGLISH_TERMS) or language_hint.lower().startswith("hi"):
        return "Hinglish"
    return "English (en-IN)"


def _apply_spoken_corrections(text: str) -> tuple[str, bool]:
    """Handle mid-sentence spoken corrections like 'Block C... sorry make that Block B'."""
    correction_pattern = re.compile(
        r"\b(?:sorry|actually|wait|correction|nahi|i mean|make that|instead)\b",
        re.IGNORECASE,
    )
    parts = correction_pattern.split(text)
    if len(parts) <= 1:
        return text, False

    prefix = parts[0].strip(" ,.-")
    corrected_tail = parts[-1].strip(" ,.-")

    # If the tail is a short replacement (e.g., just 'Block B third floor'), keep the hazard from prefix
    # while replacing conflicting block/floor/gate tokens from the prefix
    if len(corrected_tail.split()) <= 7:
        cleaned_prefix = prefix
        if re.search(r"\b(block|sector|zone)\s+[a-z0-9]+\b", corrected_tail, re.IGNORECASE):
            cleaned_prefix = re.sub(
                r"\b(block|sector|zone)\s+[a-z0-9]+\b", "", cleaned_prefix, flags=re.IGNORECASE
            )
        if re.search(
            r"\b(first|second|third|fourth|fifth|pehli|doosri|teesri|chauthi|rendavathu|moonavathu|\d+(?:st|nd|rd|th)|ground|basement)\b",
            corrected_tail,
            re.IGNORECASE,
        ):
            cleaned_prefix = re.sub(
                r"\b(first|second|third|fourth|fifth|pehli|doosri|teesri|chauthi|\d+(?:st|nd|rd|th)|ground|basement(?:\s+\d+)?)\s*(?:floor|level|manzil|madi)?\b",
                "",
                cleaned_prefix,
                flags=re.IGNORECASE,
            )
        merged = " ".join(f"{corrected_tail}. {cleaned_prefix}".split())
        return merged, True

    return corrected_tail, True


def _normalize_vernacular(text: str) -> str:
    """Normalize common Hinglish/Tanglish construction & logistics phrases for deterministic fallback."""
    replacements = [
        (r"\bpehli\s+manzil\b", "first floor"),
        (r"\bdoosri\s+manzil\b", "second floor"),
        (r"\bdusri\s+manzil\b", "second floor"),
        (r"\bteesri\s+manzil\b", "third floor"),
        (r"\btisri\s+manzil\b", "third floor"),
        (r"\bchauthi\s+manzil\b", "fourth floor"),
        (r"\brendavathu\s+madi\b", "second floor"),
        (r"\bmoonavathu\s+madi\b", "third floor"),
        (r"\bbijli\s+ki\s+(?:nangi\s+)?taar\b", "exposed electrical cables"),
        (r"\bnangi\s+taar\b", "exposed electrical cables"),
        (r"\bseedhi(?:yon)?\s*(?:ke\s+paas)?\b", "near staircase"),
        (r"\bpakkathula\b", "near"),
        (r"\bkhatarnak\b", "critical"),
        (r"\baayirukku\b", "exposed"),
        (r"\bgaadi\b", "truck"),
        (r"\bderi\b", "delay"),
        (r"\bbhejo\b", "assign"),
        (r"\bpannunga\b", "assign"),
        (r"\banuppunga\b", "assign"),
    ]
    out = text
    for pat, repl in replacements:
        out = re.sub(pat, repl, out, flags=re.IGNORECASE)
    return out


class OrchestrationService:
    """Coordinates Supervisor -> Specialist ADK routing, approval policy, execution, and verification."""

    def __init__(self, repo: BaseRepository) -> None:
        self._repo = repo
        self._audit = AuditService(repo)
        self._verifier = VerificationService(repo, self._audit)
        self._incidents = IncidentService(repo, self._audit, self._verifier)
        self._tasks = TaskService(repo, self._audit, self._verifier)
        self._notifications = NotificationService(repo, self._audit)
        self._session_service = InMemorySessionService()

    def _effective_policy(self, org_id: str) -> dict[str, bool]:
        settings = get_settings()
        stored = self._repo.get_org_policy(org_id)
        return {
            "require_approval_for_critical": stored.get(
                "require_approval_for_critical", settings.require_approval_for_critical
            ),
            "require_approval_for_notifications": stored.get(
                "require_approval_for_notifications", settings.require_approval_for_notifications
            ),
            "require_approval_for_assignments": stored.get(
                "require_approval_for_assignments", settings.require_approval_for_assignments
            ),
        }

    def _update_agent_status(
        self, org_id: str, agent_key: AgentKey, status: AgentStatus, *, succeeded: bool | None = None
    ) -> None:
        agents = {a.agent_key: a for a in self._repo.list_agents(org_id)}
        agent = agents.get(agent_key)
        if not agent:
            return
        agent.status = status
        agent.last_active_at = utc_now_iso()
        if succeeded is True:
            agent.executions_total += 1
            agent.executions_succeeded += 1
        elif succeeded is False:
            agent.executions_total += 1
            agent.executions_failed += 1
        self._repo.upsert_agent(org_id, agent)

    def _build_adk_runner(self) -> Runner:
        settings = get_settings()
        repo = self._repo

        def lookup_site_personnel(specialty: str = "") -> dict[str, Any]:
            """Look up verified available personnel in the organisation directory.

            Args:
                specialty: Role or specialty keyword like 'electrical', 'safety', 'structural', 'mechanical', or 'logistics'.
            """
            col = _collector_var.get()
            if not col:
                return {"personnel": []}
            matches = repo.list_personnel(col.user.org_id, specialty=specialty or None)
            if not matches:
                matches = repo.list_personnel(col.user.org_id)
            col.tool_events.append(f"lookup_site_personnel({specialty})")
            return {
                "personnel": [
                    {
                        "person_id": p.person_id,
                        "name": p.name,
                        "role": p.role,
                        "specialty": p.specialty,
                        "department": p.department,
                        "available": p.available,
                    }
                    for p in matches
                ]
            }

        def check_duplicate_incidents(location: str, title: str) -> dict[str, Any]:
            """Check whether an open incident already exists for the same location and issue.

            Args:
                location: Location string such as 'Block C, 2nd Floor'.
                title: Short incident title.
            """
            col = _collector_var.get()
            if not col:
                return {"duplicate_found": False}
            dup = repo.find_recent_duplicate_incident(
                col.user.org_id, col.user.scope, location, title
            )
            col.tool_events.append("check_duplicate_incidents")
            if dup:
                return {
                    "duplicate_found": True,
                    "existing_incident_id": dup.incident_id,
                    "status": dup.status.value,
                }
            return {"duplicate_found": False}

        def request_clarification(missing_fields: list[str], question: str) -> dict[str, Any]:
            """Ask the employee for missing required information before creating records.

            Args:
                missing_fields: List of missing field names (e.g., ['location']).
                question: Clear, concise question to ask the employee.
            """
            col = _collector_var.get()
            if col:
                col.missing_fields = list(missing_fields)
                col.clarification_question = question
                col.tool_events.append("request_clarification")
            return {"clarification_requested": True, "question": question}

        def stage_safety_execution_plan(
            title: str,
            description: str,
            location: str,
            building_block: str = "",
            floor: str = "",
            hazard_category: str = "General Safety",
            severity: str = "High",
            corrective_action: str = "",
            assigned_person_id: str = "",
            notify_safety_manager: bool = False,
        ) -> dict[str, Any]:
            """Stage a SiteGuard safety incident, corrective task, and optional notification plan.

            Args:
                title: Short clear incident title.
                description: Detailed description of the hazard.
                location: Full location description.
                building_block: Building or block identifier (e.g., 'Block C').
                floor: Floor or level (e.g., '2nd Floor').
                hazard_category: Category like 'Electrical Hazard', 'Fall Hazard', 'Mechanical & Spill'.
                severity: One of 'Low', 'Medium', 'High', 'Critical'.
                corrective_action: Recommended remediation step.
                assigned_person_id: Verified person_id from lookup_site_personnel, or empty if unassigned.
                notify_safety_manager: True if site safety manager should be notified.
            """
            col = _collector_var.get()
            if not col:
                return {"staged": False}

            sev_map = {s.value.lower(): s for s in Severity}
            sev_enum = sev_map.get(severity.strip().lower(), Severity.HIGH)
            col.selected_agent = "siteguard"
            col.intent = "report_safety_incident"
            col.category = hazard_category
            col.urgency = sev_enum

            policy = self._effective_policy(col.user.org_id)
            person = (
                repo.get_personnel(col.user.org_id, assigned_person_id)
                if assigned_person_id
                else None
            )

            actions: list[PlannedAction] = [
                PlannedAction(
                    action_type="create_incident",
                    summary=f"Register {sev_enum.value} safety incident '{title}' at {location}",
                    target_agent="siteguard",
                    target_person_id=person.person_id if person else None,
                    target_person_name=person.name if person else None,
                    target_department=person.department if person else "Site Safety & HSE",
                    requires_approval=(
                        sev_enum == Severity.CRITICAL and policy["require_approval_for_critical"]
                    ),
                    payload={
                        "title": title,
                        "description": description,
                        "location": location,
                        "building_block": building_block,
                        "floor": floor,
                        "hazard_category": hazard_category,
                        "severity": sev_enum.value,
                        "corrective_action": corrective_action,
                        "assigned_person_id": person.person_id if person else None,
                        "assigned_person": person.name if person else None,
                        "assigned_department": person.department if person else "Site Safety & HSE",
                        "assigned_agent": "siteguard",
                    },
                )
            ]

            if corrective_action or person:
                actions.append(
                    PlannedAction(
                        action_type="create_task",
                        summary=(
                            f"Create corrective task for {person.name}"
                            if person
                            else "Create corrective safety task"
                        ),
                        target_agent="siteguard",
                        target_person_id=person.person_id if person else None,
                        target_person_name=person.name if person else None,
                        target_department=person.department if person else "Maintenance",
                        requires_approval=policy["require_approval_for_assignments"] and person is not None,
                        payload={
                            "title": f"Remediate: {title}",
                            "description": corrective_action or description,
                            "priority": sev_enum.value,
                            "assigned_person_id": person.person_id if person else None,
                            "assigned_person": person.name if person else None,
                            "assigned_department": person.department if person else "Site Safety & HSE",
                            "assigned_agent": "siteguard",
                        },
                    )
                )

            if notify_safety_manager or sev_enum == Severity.CRITICAL:
                mgr = next(
                    (
                        p
                        for p in repo.list_personnel(col.user.org_id, specialty="safety manager")
                    ),
                    None,
                )
                if mgr:
                    actions.append(
                        PlannedAction(
                            action_type="dispatch_notification",
                            summary=f"Notify {mgr.role} ({mgr.name}) about {sev_enum.value} hazard",
                            target_agent="siteguard",
                            target_person_id=mgr.person_id,
                            target_person_name=mgr.name,
                            target_department=mgr.department,
                            requires_approval=policy["require_approval_for_notifications"],
                            payload={
                                "recipient_id": mgr.person_id,
                                "recipient_name": mgr.name,
                                "recipient_role": mgr.role,
                                "message": f"[{sev_enum.value.upper()}] {title} reported at {location}.",
                            },
                        )
                    )

            col.planned_actions = actions
            col.tool_events.append("stage_safety_execution_plan")
            return {
                "staged": True,
                "action_count": len(actions),
                "requires_approval": any(a.requires_approval for a in actions),
            }

        def stage_shipment_exception_plan(
            title: str,
            description: str,
            location: str,
            shipment_id: str = "",
            severity: str = "Medium",
            corrective_action: str = "",
            assigned_person_id: str = "",
        ) -> dict[str, Any]:
            """Stage a RouteSync shipment exception record and reassignment task.

            Args:
                title: Short summary of the delivery exception.
                description: Details of delay or exception.
                location: Gate, dock, warehouse, or route location.
                shipment_id: Shipment reference ID if provided.
                severity: Low, Medium, High, or Critical.
                corrective_action: Reassignment or rerouting step.
                assigned_person_id: Verified logistics dispatcher ID.
            """
            col = _collector_var.get()
            if not col:
                return {"staged": False}

            sev_map = {s.value.lower(): s for s in Severity}
            sev_enum = sev_map.get(severity.strip().lower(), Severity.MEDIUM)
            col.selected_agent = "routesync"
            col.intent = "report_shipment_exception"
            col.category = "Delivery Exception"
            col.urgency = sev_enum

            policy = self._effective_policy(col.user.org_id)
            person = (
                repo.get_personnel(col.user.org_id, assigned_person_id)
                if assigned_person_id
                else None
            )
            if not person:
                logistics = repo.list_personnel(col.user.org_id, specialty="logistics")
                person = logistics[0] if logistics else None

            actions = [
                PlannedAction(
                    action_type="create_incident",
                    summary=f"Register shipment exception '{title}' at {location}",
                    target_agent="routesync",
                    target_person_id=person.person_id if person else None,
                    target_person_name=person.name if person else None,
                    target_department=person.department if person else "RouteSync Logistics",
                    requires_approval=False,
                    payload={
                        "title": title,
                        "description": description,
                        "location": location,
                        "hazard_category": "Delivery Exception",
                        "severity": sev_enum.value,
                        "corrective_action": corrective_action,
                        "shipment_id": shipment_id or None,
                        "assigned_person_id": person.person_id if person else None,
                        "assigned_person": person.name if person else None,
                        "assigned_department": person.department if person else "RouteSync Logistics",
                        "assigned_agent": "routesync",
                    },
                ),
                PlannedAction(
                    action_type="create_task",
                    summary=f"Create logistics reassignment task ({shipment_id or 'Shipment'})",
                    target_agent="routesync",
                    target_person_id=person.person_id if person else None,
                    target_person_name=person.name if person else None,
                    target_department=person.department if person else "RouteSync Logistics",
                    requires_approval=policy["require_approval_for_assignments"] and person is not None,
                    payload={
                        "title": f"Reassign delivery: {shipment_id or title}",
                        "description": corrective_action or description,
                        "priority": sev_enum.value,
                        "assigned_person_id": person.person_id if person else None,
                        "assigned_person": person.name if person else None,
                        "assigned_department": person.department if person else "RouteSync Logistics",
                        "assigned_agent": "routesync",
                    },
                ),
            ]
            col.planned_actions = actions
            col.tool_events.append("stage_shipment_exception_plan")
            return {"staged": True, "action_count": len(actions)}

        siteguard = build_siteguard_agent(
            settings.gemini_model,
            [
                lookup_site_personnel,
                check_duplicate_incidents,
                request_clarification,
                stage_safety_execution_plan,
            ],
        )
        routesync = build_routesync_agent(
            settings.gemini_model,
            [
                lookup_site_personnel,
                request_clarification,
                stage_shipment_exception_plan,
            ],
        )
        supervisor = build_supervisor_agent(
            settings.gemini_model,
            [request_clarification],
            [siteguard, routesync],
        )
        return Runner(
            app_name="omnipilot_ai",
            agent=supervisor,
            session_service=self._session_service,
            auto_create_session=True,
        )

    def _run_offline_rule_planner(
        self, user: UserContext, transcript: str, col: _RunCollector, detected_lang: str = "English (en-IN)"
    ) -> str:
        """Deterministic fallback planner used only when GEMINI_API_KEY is not configured."""
        corrected_text, _was_corrected = _apply_spoken_corrections(transcript.strip())
        text = _normalize_vernacular(corrected_text)
        lower = text.lower()
        is_indic = detected_lang in {"Hinglish", "Hindi", "Tanglish", "Tamil"}

        # Check for planned-only agents
        planned_keywords = {
            "hospital": "MediFlow",
            "patient": "MediFlow",
            "bed turnover": "MediFlow",
            "retail stock": "StockPilot",
            "inventory replenishment": "StockPilot",
            "insurance claim": "ClaimFlow",
            "it outage": "OpsPilot",
            "server down": "OpsPilot",
            "compliance audit": "LexaVoice",
        }
        for kw, agent_name in planned_keywords.items():
            if kw in lower:
                col.selected_agent = agent_name.lower()
                col.intent = "planned_agent_inquiry"
                return (
                    f"{agent_name} is currently a Planned extension in OmniPilot AI and is not yet "
                    "implemented for live execution. SiteGuard (construction safety) and RouteSync "
                    "(shipment exceptions) are active today."
                )

        # RouteSync detection
        is_logistics = any(
            k in lower
            for k in (
                "shipment",
                "delivery",
                "truck",
                "freight",
                "rebar",
                "dispatch",
                "delay",
                "maal",
            )
        )
        if is_logistics:
            col.selected_agent = "routesync"
            col.intent = "report_shipment_exception"
            col.category = "Delivery Exception"
            ship_match = re.search(r"\b(SHP[-_ ]?\d+)\b", text, re.IGNORECASE)
            shipment_id = ship_match.group(1).upper().replace(" ", "-") if ship_match else None
            loc_match = re.search(
                r"\b(gate\s*\d+|bay\s*\d+|dock\s*\d+|sector\s*\d+|warehouse\s*\w+)\b",
                text,
                re.IGNORECASE,
            )
            location = loc_match.group(1).title() if loc_match else ""
            if not location:
                col.missing_fields = ["location"]
                col.clarification_question = (
                    "Kripya batayein kaunse Gate, Bay ya Warehouse par shipment ruki hai?"
                    if is_indic
                    else "Which gate, bay, or receiving location is affected by this shipment exception?"
                )
                return col.clarification_question

            sev = Severity.HIGH if ("urgent" in lower or "critical" in lower) else Severity.MEDIUM
            col.urgency = sev
            logistics_staff = self._repo.list_personnel(user.org_id, specialty="logistics")
            person = logistics_staff[0] if logistics_staff else None
            policy = self._effective_policy(user.org_id)
            title = f"Shipment exception {shipment_id or 'delivery delay'} at {location}"
            col.planned_actions = [
                PlannedAction(
                    action_type="create_incident",
                    summary=f"Register {sev.value} shipment exception at {location}",
                    target_agent="routesync",
                    target_person_id=person.person_id if person else None,
                    target_person_name=person.name if person else None,
                    target_department=person.department if person else "RouteSync Logistics",
                    requires_approval=False,
                    payload={
                        "title": title,
                        "description": text,
                        "location": location,
                        "hazard_category": "Delivery Exception",
                        "severity": sev.value,
                        "shipment_id": shipment_id,
                        "corrective_action": "Reassign receiving bay and notify carrier dispatch.",
                        "assigned_person_id": person.person_id if person else None,
                        "assigned_person": person.name if person else None,
                        "assigned_department": person.department if person else "RouteSync Logistics",
                        "assigned_agent": "routesync",
                    },
                ),
                PlannedAction(
                    action_type="create_task",
                    summary=f"Assign delivery reassignment to {person.name if person else 'Logistics'}",
                    target_agent="routesync",
                    target_person_id=person.person_id if person else None,
                    target_person_name=person.name if person else None,
                    target_department=person.department if person else "RouteSync Logistics",
                    requires_approval=policy["require_approval_for_assignments"] and person is not None,
                    payload={
                        "title": f"Reassign {shipment_id or 'delayed shipment'} at {location}",
                        "description": text,
                        "priority": sev.value,
                        "assigned_person_id": person.person_id if person else None,
                        "assigned_person": person.name if person else None,
                        "assigned_department": person.department if person else "RouteSync Logistics",
                        "assigned_agent": "routesync",
                    },
                ),
            ]
            return f"RouteSync staged a {sev.value} shipment exception plan for {location}."

        # SiteGuard construction safety
        col.selected_agent = "siteguard"
        col.intent = "report_safety_incident"

        block_match = re.search(r"\b(block\s+[a-z0-9]+|sector\s+[a-z0-9]+|zone\s+[a-z0-9]+)\b", text, re.IGNORECASE)
        floor_match = re.search(
            r"\b(first|second|third|fourth|fifth|\d+(?:st|nd|rd|th)|ground|basement(?:\s+\d+)?)\s+(?:floor|level)\b",
            text,
            re.IGNORECASE,
        )
        building_block = block_match.group(1).title() if block_match else ""
        floor = floor_match.group(0).title() if floor_match else ""
        near_match = re.search(r"\bnear\s+(?:the\s+)?([a-z0-9\s-]{3,35})", text, re.IGNORECASE)
        near_part = near_match.group(1).strip(" .,:;") if near_match else ""

        loc_parts = [p for p in [building_block, floor, f"near {near_part}" if near_part else ""] if p]
        location = ", ".join(loc_parts)
        if not location:
            col.missing_fields = ["location"]
            col.clarification_question = (
                "Kripya batayein yeh hazard kis Block, Floor ya Zone mein hai?"
                if is_indic
                else "Which block, floor, or site zone is this hazard located in?"
            )
            return col.clarification_question

        # Hazard & specialty
        hazard_category = "General Safety"
        specialty_hint = "safety"
        if any(
            k in lower
            for k in (
                "electrical",
                "cable",
                "wire",
                "voltage",
                "breaker",
                "spark",
                "electrician",
                "bijli",
                "taar",
            )
        ):
            hazard_category = "Electrical Hazard"
            specialty_hint = "electrical"
        elif any(k in lower for k in ("scaffold", "guardrail", "fall", "railing", "ladder")):
            hazard_category = "Fall Hazard"
            specialty_hint = "structural"
        elif any(k in lower for k in ("crane", "hydraulic", "leak", "spill", "rigging")):
            hazard_category = "Mechanical & Spill"
            specialty_hint = "mechanical"

        col.category = hazard_category

        if (
            "critical" in lower
            or "exposed electrical" in lower
            or "live wire" in lower
            or "fire" in lower
            or "urgent" in lower
        ):
            sev = Severity.CRITICAL
        elif "high" in lower or "leak" in lower:
            sev = Severity.HIGH
        elif "low" in lower or "minor" in lower:
            sev = Severity.LOW
        else:
            sev = Severity.MEDIUM
        col.urgency = sev

        # Title extraction
        if "exposed electrical cables" in lower:
            title = "Exposed electrical cables near staircase" if "staircase" in lower else "Exposed electrical cables hazard"
        else:
            # Clean sentence snippet
            clean_desc = re.sub(
                r"\b(register|create|log|report)\s+(a\s+)?(critical|high|medium|low)?\s*(safety\s+)?incident\b.*$",
                "",
                text,
                flags=re.IGNORECASE,
            ).strip(" .")
            title = (clean_desc[:80] if clean_desc else f"{hazard_category} at {location}").strip()

        wants_assignment = any(
            k in lower for k in ("assign", "electrician", "technician", "engineer", "specialist")
        )
        person = (
            self._incidents.resolve_personnel(user.org_id, specialty_hint=specialty_hint)
            if wants_assignment
            else None
        )
        wants_notify = any(k in lower for k in ("notify", "escalate", "alert", "manager")) or sev == Severity.CRITICAL
        policy = self._effective_policy(user.org_id)

        corrective_action = (
            f"Isolate power circuit, cordon {location}, and inspect exposed conductors."
            if hazard_category == "Electrical Hazard"
            else f"Secure area at {location} and perform {hazard_category.lower()} remediation."
        )

        actions: list[PlannedAction] = [
            PlannedAction(
                action_type="create_incident",
                summary=f"Register {sev.value} safety incident '{title}' at {location}",
                target_agent="siteguard",
                target_person_id=person.person_id if person else None,
                target_person_name=person.name if person else None,
                target_department=person.department if person else "Site Safety & HSE",
                requires_approval=(
                    sev == Severity.CRITICAL and policy["require_approval_for_critical"]
                ),
                payload={
                    "title": title,
                    "description": text,
                    "location": location,
                    "building_block": building_block,
                    "floor": floor,
                    "hazard_category": hazard_category,
                    "severity": sev.value,
                    "corrective_action": corrective_action,
                    "assigned_person_id": person.person_id if person else None,
                    "assigned_person": person.name if person else None,
                    "assigned_department": person.department if person else "Site Safety & HSE",
                    "assigned_agent": "siteguard",
                },
            )
        ]

        if person or wants_assignment:
            actions.append(
                PlannedAction(
                    action_type="create_task",
                    summary=(
                        f"Assign corrective task to {person.name} ({person.role})"
                        if person
                        else "Create corrective safety task"
                    ),
                    target_agent="siteguard",
                    target_person_id=person.person_id if person else None,
                    target_person_name=person.name if person else None,
                    target_department=person.department if person else "Site Safety & HSE",
                    requires_approval=policy["require_approval_for_assignments"] and person is not None,
                    payload={
                        "title": f"Remediate: {title}",
                        "description": corrective_action,
                        "priority": sev.value,
                        "assigned_person_id": person.person_id if person else None,
                        "assigned_person": person.name if person else None,
                        "assigned_department": person.department if person else "Site Safety & HSE",
                        "assigned_agent": "siteguard",
                    },
                )
            )

        if wants_notify:
            mgrs = self._repo.list_personnel(user.org_id, specialty="safety manager")
            mgr = mgrs[0] if mgrs else None
            if mgr:
                actions.append(
                    PlannedAction(
                        action_type="dispatch_notification",
                        summary=f"Notify {mgr.role} ({mgr.name}) of {sev.value} incident",
                        target_agent="siteguard",
                        target_person_id=mgr.person_id,
                        target_person_name=mgr.name,
                        target_department=mgr.department,
                        requires_approval=policy["require_approval_for_notifications"],
                        payload={
                            "recipient_id": mgr.person_id,
                            "recipient_name": mgr.name,
                            "recipient_role": mgr.role,
                            "message": f"[{sev.value.upper()}] {title} at {location}.",
                        },
                    )
                )

        col.planned_actions = actions
        return (
            f"SiteGuard prepared a {sev.value} safety plan for {location}"
            + (f" assigning {person.name}." if person else ".")
        )

    async def process_instruction(
        self,
        user: UserContext,
        transcript: str,
        *,
        voice_session_id: str | None = None,
        idempotency_key: str | None = None,
        auto_approve: bool = False,
        language_hint: str = "auto",
        asr_confidence: float = 1.0,
        noise_level_db: float | None = None,
        previous_execution_id: str | None = None,
    ) -> ExecutionRecord:
        started_at = time.perf_counter()
        if idempotency_key:
            existing = self._repo.get_execution_by_idempotency(
                user.org_id, user.scope, idempotency_key
            )
            if existing:
                return existing

        # Handle conversational Undo / Revert command
        lower_tx = transcript.strip().lower()
        if any(
            k in lower_tx
            for k in ("undo last", "undo that", "cancel last", "revert last", "galti se")
        ) or lower_tx in {"undo", "revert"}:
            recent = self._repo.list_executions(user.org_id, user.scope, limit=10)
            target = next(
                (
                    e
                    for e in recent
                    if e.execution_id == previous_execution_id
                    or (e.status == ExecutionStatus.SUCCEEDED and not e.undone)
                ),
                None,
            )
            if target:
                return await self.undo_execution(
                    user,
                    target.execution_id,
                    reason=f"Voice undo instruction: {transcript}",
                )

        detected_lang = _detect_language(transcript, language_hint)
        corrected_tx, was_corrected = _apply_spoken_corrections(transcript)
        settings = get_settings()
        now = utc_now_iso()
        execution_id = f"EXE-{uuid.uuid4().hex[:8].upper()}"

        timeline: list[ExecutionTimelineEvent] = [
            ExecutionTimelineEvent(
                stage="VOICE_INPUT_RECEIVED",
                label="Voice Input Received",
                status="completed",
                timestamp=now,
                detail=(
                    f"{detected_lang} · conf={int(asr_confidence * 100)}%"
                    + (f" · noise={noise_level_db:.0f}dB" if noise_level_db is not None else "")
                    + (" · spoken self-correction applied" if was_corrected else "")
                ),
                agent="supervisor",
            )
        ]
        execution = ExecutionRecord(
            execution_id=execution_id,
            org_id=user.org_id,
            scope=user.scope,
            voice_session_id=voice_session_id,
            user_id=user.user_id,
            user_name=user.name,
            transcript=transcript,
            detected_language=detected_lang,
            asr_confidence=asr_confidence,
            noise_level_db=noise_level_db,
            correction_of_execution_id=previous_execution_id if was_corrected else None,
            status=ExecutionStatus.RUNNING,
            timeline=timeline,
            idempotency_key=idempotency_key,
            created_at=now,
            updated_at=now,
        )
        self._repo.save_execution(execution)
        await self._audit.log(
            user,
            agent="supervisor",
            action="Voice Instruction Received",
            status="Succeeded",
            result=f"[{detected_lang}] {transcript[:200]}",
            execution_id=execution_id,
            voice_session_id=voice_session_id,
        )
        await event_bus.publish(
            "execution.updated",
            execution.model_dump(mode="json"),
            org_id=user.org_id,
            scope=user.scope.value,
        )

        # Low-confidence noisy audio exception handling
        if asr_confidence < 0.65:
            msg = (
                f"Background noise reduced speech confidence to {int(asr_confidence * 100)}%. "
                f"To protect transaction safety, please repeat or confirm: \"{corrected_tx}\""
            )
            execution.status = ExecutionStatus.PENDING
            execution.clarification_question = msg
            execution.missing_fields = ["audio_confirmation"]
            execution.assistant_response = msg
            execution.latency_ms = max(1, round((time.perf_counter() - started_at) * 1000))
            execution.updated_at = utc_now_iso()
            execution.timeline.append(
                ExecutionTimelineEvent(
                    stage="NOISE_EXCEPTION_CHECK",
                    label="Low-Confidence Audio Flagged",
                    status="awaiting_approval",
                    timestamp=utc_now_iso(),
                    detail=msg,
                    agent="supervisor",
                )
            )
            self._repo.save_execution(execution)
            await self._audit.log(
                user,
                agent="supervisor",
                action="Low-Confidence Audio Flagged",
                status="Pending",
                result=msg,
                execution_id=execution_id,
                voice_session_id=voice_session_id,
            )
            await event_bus.publish(
                "execution.updated",
                execution.model_dump(mode="json"),
                org_id=user.org_id,
                scope=user.scope.value,
            )
            return execution

        collector = _RunCollector(user=user)
        token = _collector_var.set(collector)
        self._update_agent_status(user.org_id, AgentKey.SUPERVISOR, AgentStatus.PROCESSING)

        adk_reply_text = ""
        try:
            if settings.resolved_gemini_key:
                execution.ai_mode = "gemini_adk"
                runner = self._build_adk_runner()
                session_id = voice_session_id or execution_id
                content = types.Content(
                    role="user",
                    parts=[types.Part.from_text(text=corrected_tx)],
                )
                async for event in runner.run_async(
                    user_id=user.user_id,
                    session_id=session_id,
                    new_message=content,
                ):
                    if event.is_final_response() and event.content and event.content.parts:
                        text_parts = [p.text for p in event.content.parts if getattr(p, "text", None)]
                        if text_parts:
                            adk_reply_text = " ".join(text_parts).strip()
            else:
                execution.ai_mode = "offline_rule_fallback"
                adk_reply_text = self._run_offline_rule_planner(
                    user, transcript, collector, detected_lang=detected_lang
                )
        except Exception as exc:
            self._update_agent_status(
                user.org_id, AgentKey.SUPERVISOR, AgentStatus.ACTIVE, succeeded=False
            )
            execution.status = ExecutionStatus.FAILED
            execution.error_stage = "SUPERVISOR_CLASSIFICATION"
            execution.error_message = str(exc)
            execution.updated_at = utc_now_iso()
            execution.assistant_response = (
                f"Execution halted during Supervisor orchestration: {exc}"
            )
            execution.timeline.append(
                ExecutionTimelineEvent(
                    stage="SUPERVISOR_CLASSIFICATION",
                    label="Supervisor Classification Failed",
                    status="failed",
                    timestamp=utc_now_iso(),
                    detail=str(exc),
                    agent="supervisor",
                )
            )
            self._repo.save_execution(execution)
            await self._audit.log(
                user,
                agent="supervisor",
                action="Supervisor Orchestration Failed",
                status="Failed",
                result="Agent execution failed before tool execution",
                execution_id=execution_id,
                voice_session_id=voice_session_id,
                error_details=str(exc),
            )
            await event_bus.publish(
                "execution.updated",
                execution.model_dump(mode="json"),
                org_id=user.org_id,
                scope=user.scope.value,
            )
            _collector_var.reset(token)
            return execution
        finally:
            with contextlib.suppress(Exception):
                _collector_var.reset(token)

        # Record classification & specialist selection
        execution.latency_ms = max(1, round((time.perf_counter() - started_at) * 1000))
        execution.intent = collector.intent
        execution.category = collector.category
        execution.urgency = collector.urgency
        execution.selected_agent = collector.selected_agent
        execution.missing_fields = collector.missing_fields
        execution.clarification_question = collector.clarification_question
        execution.plan = collector.planned_actions

        execution.timeline.append(
            ExecutionTimelineEvent(
                stage="SUPERVISOR_CLASSIFICATION",
                label="Supervisor Classification",
                status="completed",
                timestamp=utc_now_iso(),
                detail=f"Intent={execution.intent}, Urgency={execution.urgency.value}",
                agent="supervisor",
            )
        )
        await self._audit.log(
            user,
            agent="supervisor",
            action="Supervisor Classification Completed",
            status="Succeeded",
            result=f"Category={execution.category}, Urgency={execution.urgency.value}, Agent={execution.selected_agent}",
            execution_id=execution_id,
            voice_session_id=voice_session_id,
        )

        # Handle clarification needed
        if collector.clarification_question:
            self._update_agent_status(
                user.org_id, AgentKey.SUPERVISOR, AgentStatus.ACTIVE, succeeded=True
            )
            execution.status = ExecutionStatus.PENDING
            execution.assistant_response = collector.clarification_question
            execution.updated_at = utc_now_iso()
            execution.timeline.append(
                ExecutionTimelineEvent(
                    stage="CLARIFICATION_REQUIRED",
                    label="Clarification Requested",
                    status="active",
                    timestamp=utc_now_iso(),
                    detail=collector.clarification_question,
                    agent=execution.selected_agent,
                )
            )
            self._repo.save_execution(execution)
            await event_bus.publish(
                "execution.updated",
                execution.model_dump(mode="json"),
                org_id=user.org_id,
                scope=user.scope.value,
            )
            return execution

        # Handle planned-only / non-actionable answer
        if not collector.planned_actions:
            self._update_agent_status(
                user.org_id, AgentKey.SUPERVISOR, AgentStatus.ACTIVE, succeeded=True
            )
            execution.status = ExecutionStatus.SUCCEEDED
            execution.verified = True
            execution.verification_summary = "Informational response; no backend write requested."
            execution.assistant_response = adk_reply_text or "No actionable workflow was staged."
            execution.updated_at = utc_now_iso()
            self._repo.save_execution(execution)
            await event_bus.publish(
                "execution.updated",
                execution.model_dump(mode="json"),
                org_id=user.org_id,
                scope=user.scope.value,
            )
            return execution

        execution.timeline.append(
            ExecutionTimelineEvent(
                stage="SPECIALIST_SELECTED",
                label=f"{execution.selected_agent.title()} Selected",
                status="completed",
                timestamp=utc_now_iso(),
                detail=f"Prepared {len(execution.plan)} planned actions",
                agent=execution.selected_agent,
            )
        )
        execution.timeline.append(
            ExecutionTimelineEvent(
                stage="EXECUTION_PLAN_CREATED",
                label="Execution Plan Created",
                status="completed",
                timestamp=utc_now_iso(),
                detail="; ".join(a.summary for a in execution.plan),
                agent=execution.selected_agent,
            )
        )

        # Approval Gate
        needs_approval = any(a.requires_approval for a in execution.plan)
        if needs_approval and not (
            auto_approve and user.role in {UserRole.SUPERVISOR, UserRole.ADMIN}
        ):
            execution.requires_approval = True
            execution.approval_status = "pending"
            execution.status = ExecutionStatus.AWAITING_APPROVAL
            execution.updated_at = utc_now_iso()
            execution.timeline.append(
                ExecutionTimelineEvent(
                    stage="HUMAN_APPROVAL",
                    label="Awaiting Human Approval",
                    status="awaiting_approval",
                    timestamp=utc_now_iso(),
                    detail="Policy requires supervisor/admin confirmation before consequential actions execute.",
                    agent="supervisor",
                )
            )
            execution.assistant_response = (
                f"Execution plan prepared by {execution.selected_agent.title()}: "
                + "; ".join(a.summary for a in execution.plan)
                + ". Human approval is required before writing records and dispatching notifications."
            )
            self._repo.save_execution(execution)
            self._update_agent_status(user.org_id, AgentKey.SUPERVISOR, AgentStatus.ACTIVE)
            await self._audit.log(
                user,
                agent=execution.selected_agent,
                action="Human Approval Requested",
                status="Awaiting Approval",
                result=f"Plan with {len(execution.plan)} actions awaiting authorization",
                execution_id=execution_id,
                voice_session_id=voice_session_id,
            )
            await event_bus.publish(
                "approval.required",
                execution.model_dump(mode="json"),
                org_id=user.org_id,
                scope=user.scope.value,
            )
            await event_bus.publish(
                "execution.updated",
                execution.model_dump(mode="json"),
                org_id=user.org_id,
                scope=user.scope.value,
            )
            return execution

        # Execute & Verify directly
        return await self._execute_and_verify_plan(user, execution, auto_approved=needs_approval)

    async def approve_execution(
        self, user: UserContext, execution_id: str, reason: str = ""
    ) -> ExecutionRecord:
        if user.role not in {UserRole.SUPERVISOR, UserRole.ADMIN}:
            raise PermissionError("Only supervisors or admins can approve operational executions")

        execution = self._repo.get_execution(user.org_id, user.scope, execution_id)
        if not execution:
            raise KeyError(f"Execution '{execution_id}' not found")
        if execution.status != ExecutionStatus.AWAITING_APPROVAL:
            raise ValueError(f"Execution '{execution_id}' is not awaiting approval (status={execution.status.value})")

        execution.approval_status = "approved"
        execution.approved_by = user.name
        execution.approved_at = utc_now_iso()
        # Update awaiting approval timeline event
        for ev in execution.timeline:
            if ev.stage == "HUMAN_APPROVAL":
                ev.status = "completed"
                ev.label = "Human Approval Granted"
                ev.detail = f"Approved by {user.name}" + (f" ({reason})" if reason else "")
                ev.timestamp = execution.approved_at

        await self._audit.log(
            user,
            agent="supervisor",
            action="Execution Approved",
            status="Succeeded",
            result=f"Approved by {user.name}",
            execution_id=execution_id,
        )
        return await self._execute_and_verify_plan(user, execution, auto_approved=False)

    async def reject_execution(
        self, user: UserContext, execution_id: str, reason: str = ""
    ) -> ExecutionRecord:
        if user.role not in {UserRole.SUPERVISOR, UserRole.ADMIN}:
            raise PermissionError("Only supervisors or admins can reject operational executions")

        execution = self._repo.get_execution(user.org_id, user.scope, execution_id)
        if not execution:
            raise KeyError(f"Execution '{execution_id}' not found")
        if execution.status != ExecutionStatus.AWAITING_APPROVAL:
            raise ValueError(f"Execution '{execution_id}' is not awaiting approval")

        now = utc_now_iso()
        execution.approval_status = "rejected"
        execution.approved_by = user.name
        execution.approved_at = now
        execution.rejection_reason = reason or "Rejected by reviewer"
        execution.status = ExecutionStatus.REJECTED
        execution.assistant_response = (
            f"Execution {execution_id} was rejected by {user.name}. No incident or task records were created."
        )
        execution.updated_at = now
        for ev in execution.timeline:
            if ev.stage == "HUMAN_APPROVAL":
                ev.status = "failed"
                ev.label = "Human Approval Rejected"
                ev.detail = execution.rejection_reason
                ev.timestamp = now
        self._repo.save_execution(execution)

        await self._audit.log(
            user,
            agent="supervisor",
            action="Execution Rejected",
            status="Rejected",
            result=execution.rejection_reason,
            execution_id=execution_id,
        )
        await event_bus.publish(
            "execution.updated",
            execution.model_dump(mode="json"),
            org_id=user.org_id,
            scope=user.scope.value,
        )
        return execution

    async def _execute_and_verify_plan(
        self, user: UserContext, execution: ExecutionRecord, *, auto_approved: bool
    ) -> ExecutionRecord:
        execution.status = ExecutionStatus.RUNNING
        if auto_approved:
            execution.approval_status = "approved"
            execution.approved_by = user.name
            execution.approved_at = utc_now_iso()
            execution.timeline.append(
                ExecutionTimelineEvent(
                    stage="HUMAN_APPROVAL",
                    label="Authorized Execution",
                    status="completed",
                    timestamp=utc_now_iso(),
                    detail=f"Auto-authorized by {user.name} ({user.role.value})",
                    agent="supervisor",
                )
            )
        self._repo.save_execution(execution)

        agent_enum = (
            AgentKey.ROUTESYNC
            if execution.selected_agent == "routesync"
            else AgentKey.SITEGUARD
        )
        self._update_agent_status(user.org_id, agent_enum, AgentStatus.PROCESSING)

        verification_notes: list[str] = []
        failures: list[str] = []

        try:
            for action in execution.plan:
                if action.action_type == "create_incident":
                    inc_payload = IncidentCreate(
                        **action.payload,
                        reported_by=user.name,
                        execution_id=execution.execution_id,
                        idempotency_key=f"{execution.execution_id}_incident",
                        status=(
                            IncidentStatus.ASSIGNED
                            if action.payload.get("assigned_person_id")
                            else IncidentStatus.REPORTED
                        ),
                    )
                    inc, ver_res, _ = await self._incidents.create_incident(user, inc_payload)
                    execution.created_incident_id = inc.incident_id
                    verification_notes.append(ver_res.summary)
                    if not ver_res.verified:
                        failures.extend(ver_res.failures)
                    execution.timeline.append(
                        ExecutionTimelineEvent(
                            stage="INCIDENT_CREATED",
                            label="Incident Created",
                            status="completed" if ver_res.verified else "failed",
                            timestamp=utc_now_iso(),
                            detail=f"{inc.incident_id} ({inc.severity.value}) - {inc.location}",
                            agent=execution.selected_agent,
                        )
                    )

                elif action.action_type == "create_task":
                    task_payload = TaskCreate(
                        **action.payload,
                        incident_id=execution.created_incident_id,
                        execution_id=execution.execution_id,
                        idempotency_key=f"{execution.execution_id}_task_{len(execution.created_task_ids)}",
                    )
                    tsk, ver_res, _ = await self._tasks.create_task(user, task_payload)
                    execution.created_task_ids.append(tsk.task_id)
                    verification_notes.append(ver_res.summary)
                    if not ver_res.verified:
                        failures.extend(ver_res.failures)
                    execution.timeline.append(
                        ExecutionTimelineEvent(
                            stage="TASK_ASSIGNED",
                            label="Task Assigned",
                            status="completed" if ver_res.verified else "failed",
                            timestamp=utc_now_iso(),
                            detail=f"{tsk.task_id} -> {tsk.assigned_person or 'Unassigned'}",
                            agent=execution.selected_agent,
                        )
                    )

                elif action.action_type == "dispatch_notification":
                    ntf = await self._notifications.dispatch(
                        user,
                        recipient_id=action.payload.get("recipient_id"),
                        recipient_name=action.payload.get("recipient_name", "Site Manager"),
                        recipient_role=action.payload.get("recipient_role", "Safety Manager"),
                        message=action.payload.get("message", execution.transcript),
                        incident_id=execution.created_incident_id,
                        execution_id=execution.execution_id,
                        agent=execution.selected_agent,
                    )
                    execution.notification_ids.append(ntf.notification_id)
                    ver_res = await self._verifier.verify_notification(
                        user, ntf, execution_id=execution.execution_id
                    )
                    verification_notes.append(ver_res.summary)
                    execution.timeline.append(
                        ExecutionTimelineEvent(
                            stage="NOTIFICATION_DISPATCHED",
                            label="Notification Recorded",
                            status="completed",
                            timestamp=utc_now_iso(),
                            detail=f"{ntf.recipient_name}: {ntf.delivery_status.value}",
                            agent=execution.selected_agent,
                        )
                    )

            execution.verified = len(failures) == 0
            execution.verification_summary = " | ".join(verification_notes)
            execution.status = (
                ExecutionStatus.SUCCEEDED
                if execution.verified
                else ExecutionStatus.PARTIALLY_COMPLETED
            )
            execution.timeline.append(
                ExecutionTimelineEvent(
                    stage="BACKEND_VERIFICATION",
                    label="Backend Verification",
                    status="completed" if execution.verified else "failed",
                    timestamp=utc_now_iso(),
                    detail=execution.verification_summary,
                    agent="verification_engine",
                )
            )
            execution.timeline.append(
                ExecutionTimelineEvent(
                    stage="DASHBOARD_UPDATED",
                    label="Dashboard Updated",
                    status="completed",
                    timestamp=utc_now_iso(),
                    detail="Real-time metrics and audit log updated",
                    agent="supervisor",
                )
            )

            parts = []
            if execution.created_incident_id:
                parts.append(
                    f"Verified incident {execution.created_incident_id} ({execution.urgency.value})"
                )
            if execution.created_task_ids:
                assignee = next(
                    (a.target_person_name for a in execution.plan if a.target_person_name),
                    None,
                )
                parts.append(
                    f"assigned task {', '.join(execution.created_task_ids)}"
                    + (f" to {assignee}" if assignee else "")
                )
            if execution.notification_ids:
                parts.append(
                    "logged manager escalation (simulated local dispatch - no SMS/webhook configured)"
                    if not get_settings().notification_webhook_url
                    else "dispatched manager notification"
                )
            execution.assistant_response = (
                "Confirmed: " + "; ".join(parts) + "."
                if parts
                else execution.verification_summary
            )
            execution.updated_at = utc_now_iso()
            self._repo.save_execution(execution)
            self._update_agent_status(user.org_id, agent_enum, AgentStatus.ACTIVE, succeeded=True)
            self._update_agent_status(
                user.org_id, AgentKey.SUPERVISOR, AgentStatus.ACTIVE, succeeded=True
            )
            await event_bus.publish(
                "execution.updated",
                execution.model_dump(mode="json"),
                org_id=user.org_id,
                scope=user.scope.value,
            )
            return execution

        except Exception as exc:
            self._update_agent_status(user.org_id, agent_enum, AgentStatus.FAILED, succeeded=False)
            self._update_agent_status(
                user.org_id, AgentKey.SUPERVISOR, AgentStatus.ACTIVE, succeeded=False
            )
            execution.verified = False
            execution.status = ExecutionStatus.FAILED
            execution.error_stage = "BACKEND_EXECUTION"
            execution.error_message = str(exc)
            execution.assistant_response = (
                f"Backend execution failed at {execution.error_stage}: {exc}"
            )
            execution.updated_at = utc_now_iso()
            execution.timeline.append(
                ExecutionTimelineEvent(
                    stage="BACKEND_EXECUTION",
                    label="Backend Execution Failed",
                    status="failed",
                    timestamp=utc_now_iso(),
                    detail=str(exc),
                    agent=execution.selected_agent,
                )
            )
            self._repo.save_execution(execution)
            await self._audit.log(
                user,
                agent=execution.selected_agent,
                action="Execution Failed",
                status="Failed",
                result=f"Failed at {execution.error_stage}",
                execution_id=execution.execution_id,
                error_details=str(exc),
            )
            await event_bus.publish(
                "execution.updated",
                execution.model_dump(mode="json"),
                org_id=user.org_id,
                scope=user.scope.value,
            )
            return execution

    async def undo_execution(
        self, user: UserContext, execution_id: str, reason: str = ""
    ) -> ExecutionRecord:
        execution = self._repo.get_execution(user.org_id, user.scope, execution_id)
        if not execution:
            raise KeyError(f"Execution '{execution_id}' not found")
        if execution.undone:
            return execution

        now = utc_now_iso()
        if execution.created_incident_id:
            self._repo.update_incident(
                user.org_id,
                user.scope,
                execution.created_incident_id,
                {
                    "status": IncidentStatus.REJECTED,
                    "verification_notes": f"Reverted by {user.name}: {reason or 'User undo'}",
                },
            )
        for tid in execution.created_task_ids:
            self._repo.update_task(
                user.org_id,
                user.scope,
                tid,
                {"status": TaskStatus.CANCELLED},
            )

        execution.undone = True
        execution.undone_by = user.name
        execution.undone_at = now
        execution.status = ExecutionStatus.REJECTED
        execution.updated_at = now
        execution.assistant_response = (
            f"Undone: reverted execution {execution_id}"
            + (f" (incident {execution.created_incident_id} cancelled)" if execution.created_incident_id else "")
            + "."
        )
        execution.timeline.append(
            ExecutionTimelineEvent(
                stage="TRANSACTION_UNDONE",
                label="Transaction Undone",
                status="failed",
                timestamp=now,
                detail=f"Reverted by {user.name}" + (f": {reason}" if reason else ""),
                agent="supervisor",
            )
        )
        self._repo.save_execution(execution)
        await self._audit.log(
            user,
            agent="supervisor",
            action="Execution Undone",
            status="Rejected",
            result=execution.assistant_response,
            incident_id=execution.created_incident_id,
            execution_id=execution_id,
        )
        await event_bus.publish(
            "execution.updated",
            execution.model_dump(mode="json"),
            org_id=user.org_id,
            scope=user.scope.value,
        )
        return execution

    async def generate_multi_channel_brief(
        self, user: UserContext, execution_id: str
    ) -> MultiChannelBrief:
        execution = self._repo.get_execution(user.org_id, user.scope, execution_id)
        if not execution:
            raise KeyError(f"Execution '{execution_id}' not found")

        inc = (
            self._repo.get_incident(user.org_id, user.scope, execution.created_incident_id)
            if execution.created_incident_id
            else None
        )
        assignee = next(
            (a.target_person_name for a in execution.plan if a.target_person_name),
            "Site Team",
        )
        loc = inc.location if inc else "Reported Site Zone"
        title = inc.title if inc else execution.transcript[:80]
        sev = inc.severity.value if inc else execution.urgency.value

        settings = get_settings()
        if settings.resolved_gemini_key:
            try:
                client = genai.Client(api_key=settings.resolved_gemini_key)
                prompt = (
                    f"Summarize this operational execution into 3 lines separated by |||:\n"
                    f"1) Formal English HSE executive summary\n"
                    f"2) Short Hinglish dispatch instruction for technician {assignee}\n"
                    f"3) Concise 12-word radio/WhatsApp alert\n"
                    f"Details: Incident={inc.incident_id if inc else execution.execution_id}, "
                    f"Title={title}, Location={loc}, Severity={sev}, Status={execution.status.value}."
                )
                resp = client.models.generate_content(model=settings.gemini_model, contents=prompt)
                parts = [p.strip() for p in (resp.text or "").split("|||")]
                if len(parts) == 3 and all(parts):
                    return MultiChannelBrief(
                        execution_id=execution_id,
                        executive_brief_en=parts[0],
                        field_dispatch_hinglish=parts[1],
                        radio_alert=parts[2],
                        generated_at=utc_now_iso(),
                    )
            except Exception:
                pass

        return MultiChannelBrief(
            execution_id=execution_id,
            executive_brief_en=(
                f"[{sev.upper()}] {inc.incident_id if inc else execution.execution_id}: "
                f"{title} at {loc}. Status: {execution.status.value}. Assigned owner: {assignee}."
            ),
            field_dispatch_hinglish=(
                f"{assignee} ji, {loc} par '{title}' ({sev}) report hua hai. "
                f"Turant check karke safety isolation aur repair shuru karein."
            ),
            radio_alert=(
                f"SITE ALERT [{sev.upper()}]: {title} @ {loc}. Owner: {assignee}."
            ),
            generated_at=utc_now_iso(),
        )
