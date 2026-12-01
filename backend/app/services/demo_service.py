from __future__ import annotations

from datetime import UTC, datetime, timedelta

from app.models import (
    ActivityLogRecord,
    AgentInfo,
    AgentKey,
    AgentStatus,
    ExecutionRecord,
    ExecutionStatus,
    ExecutionTimelineEvent,
    IncidentRecord,
    IncidentStatus,
    PersonnelRecord,
    Severity,
    TaskRecord,
    TaskStatus,
    VerificationStatus,
    WorkspaceScope,
)
from app.repositories.base import BaseRepository


def default_personnel(org_id: str) -> list[PersonnelRecord]:
    return [
        PersonnelRecord(
            person_id="PER-ELEC-01",
            org_id=org_id,
            name="Vikram Nair",
            role="Lead Electrician",
            specialty="electrical",
            department="Electrical Safety & Power",
            shift="Day Shift (07:00 - 19:00)",
            available=True,
        ),
        PersonnelRecord(
            person_id="PER-ELEC-02",
            org_id=org_id,
            name="Deepak Kulkarni",
            role="High-Voltage Technician",
            specialty="electrical",
            department="Electrical Safety & Power",
            shift="Day Shift (07:00 - 19:00)",
            available=True,
        ),
        PersonnelRecord(
            person_id="PER-SAFE-01",
            org_id=org_id,
            name="Rohan Deshmukh",
            role="Site Safety Manager",
            specialty="safety manager",
            department="Site Safety & HSE",
            shift="Day Shift (07:00 - 19:00)",
            available=True,
        ),
        PersonnelRecord(
            person_id="PER-STRUCT-01",
            org_id=org_id,
            name="Ananya Iyer",
            role="Structural Integrity Engineer",
            specialty="structural",
            department="Civil & Structural",
            shift="Day Shift (08:00 - 20:00)",
            available=True,
        ),
        PersonnelRecord(
            person_id="PER-MECH-01",
            org_id=org_id,
            name="Karan Verma",
            role="Crane & Rigging Specialist",
            specialty="mechanical rigging",
            department="Heavy Equipment",
            shift="Day Shift (07:00 - 19:00)",
            available=True,
        ),
        PersonnelRecord(
            person_id="PER-LOG-01",
            org_id=org_id,
            name="Sneha Kapoor",
            role="Fleet & Logistics Dispatcher",
            specialty="logistics shipment delivery",
            department="RouteSync Logistics",
            shift="Day Shift (06:00 - 18:00)",
            available=True,
        ),
    ]


def default_agents() -> list[AgentInfo]:
    return [
        AgentInfo(
            agent_key=AgentKey.SUPERVISOR,
            name="Supervisor Agent",
            domain="Central Orchestration",
            description="Interprets voice/text instructions, extracts entities, detects missing info, plans execution, and verifies tool results.",
            status=AgentStatus.ACTIVE,
            implemented=True,
            capabilities=[
                "Intent & urgency classification",
                "Missing-parameter clarification",
                "Multi-agent routing",
                "Approval policy gating",
                "Post-write verification",
            ],
        ),
        AgentInfo(
            agent_key=AgentKey.SITEGUARD,
            name="SiteGuard",
            domain="Construction Safety & HSE",
            description="Registers construction hazards, assigns qualified site specialists, creates corrective tasks, and escalates critical incidents.",
            status=AgentStatus.ACTIVE,
            implemented=True,
            capabilities=[
                "Hazard & location extraction",
                "Severity classification",
                "Corrective task creation",
                "Directory-verified personnel assignment",
                "Critical HSE escalation",
            ],
        ),
        AgentInfo(
            agent_key=AgentKey.ROUTESYNC,
            name="RouteSync",
            domain="Logistics & Fleet Exceptions",
            description="Registers shipment delays and delivery exceptions, extracts shipment IDs, and dispatches fleet reassignment tasks.",
            status=AgentStatus.IDLE,
            implemented=True,
            capabilities=[
                "Shipment exception intake",
                "Shipment ID & dock extraction",
                "Delay classification",
                "Fleet reassignment tasks",
            ],
        ),
        AgentInfo(
            agent_key=AgentKey.MEDIFLOW,
            name="MediFlow",
            domain="Hospital Operations",
            description="Planned extension for discharge coordination, ward readiness, and clinical bed turnover workflows.",
            status=AgentStatus.PLANNED,
            implemented=False,
            capabilities=["Planned — not yet implemented"],
        ),
        AgentInfo(
            agent_key=AgentKey.STOCKPILOT,
            name="StockPilot",
            domain="Retail Inventory",
            description="Planned extension for store stock checks, branch transfers, and automated replenishment requests.",
            status=AgentStatus.PLANNED,
            implemented=False,
            capabilities=["Planned — not yet implemented"],
        ),
        AgentInfo(
            agent_key=AgentKey.CLAIMFLOW,
            name="ClaimFlow",
            domain="Insurance Claims",
            description="Planned extension for claim registration, policy document checks, and field inspection dispatch.",
            status=AgentStatus.PLANNED,
            implemented=False,
            capabilities=["Planned — not yet implemented"],
        ),
        AgentInfo(
            agent_key=AgentKey.OPSPILOT,
            name="OpsPilot",
            domain="IT Service Management",
            description="Planned extension for service health checks, P1 incident ticketing, and on-call paging.",
            status=AgentStatus.PLANNED,
            implemented=False,
            capabilities=["Planned — not yet implemented"],
        ),
        AgentInfo(
            agent_key=AgentKey.LEXAVOICE,
            name="LexaVoice",
            domain="Compliance & Audit",
            description="Planned extension for compliance observations, policy verification, and remediation logs.",
            status=AgentStatus.PLANNED,
            implemented=False,
            capabilities=["Planned — not yet implemented"],
        ),
    ]


def ensure_org_bootstrap(repo: BaseRepository, org_id: str) -> None:
    """Ensure baseline personnel and agent registry exist for the organisation."""
    if not repo.list_personnel(org_id):
        for p in default_personnel(org_id):
            repo.upsert_personnel(p)

    existing_agents = {a.agent_key for a in repo.list_agents(org_id)}
    for agent in default_agents():
        if agent.agent_key not in existing_agents:
            repo.upsert_agent(org_id, agent)


def reset_demo_dataset(repo: BaseRepository, org_id: str) -> dict[str, int]:
    """Clear only DEMO scope records and re-seed realistic demonstration records."""
    ensure_org_bootstrap(repo, org_id)
    repo.clear_scope(org_id, WorkspaceScope.DEMO)

    now = datetime.now(UTC)

    def ts(hours_ago: float) -> str:
        return (now - timedelta(hours=hours_ago)).isoformat()

    demo_incidents = [
        IncidentRecord(
            incident_id="INC-DEMO01",
            org_id=org_id,
            scope=WorkspaceScope.DEMO,
            title="Unsecured scaffolding guardrail on West Elevation",
            description="[DEMO] Loose perimeter toe-board and guardrail clamp observed on Block A Level 4 scaffolding.",
            location="Block A, 4th Floor, West Elevation",
            building_block="Block A",
            floor="4th Floor",
            hazard_category="Fall Hazard",
            severity=Severity.HIGH,
            reported_by="Meera Patel (Demo)",
            assigned_person_id="PER-STRUCT-01",
            assigned_person="Ananya Iyer",
            assigned_department="Civil & Structural",
            assigned_agent="siteguard",
            created_at=ts(30),
            updated_at=ts(28),
            status=IncidentStatus.IN_PROGRESS,
            corrective_action="Lock scaffolding coupler pins and install secondary safety netting.",
            verification_status=VerificationStatus.VERIFIED,
            verification_notes="Verified demo baseline record",
            execution_id="EXE-DEMO01",
        ),
        IncidentRecord(
            incident_id="INC-DEMO02",
            org_id=org_id,
            scope=WorkspaceScope.DEMO,
            title="Hydraulic fluid leak under Tower Crane 2",
            description="[DEMO] Active hydraulic seepage near main slewing ring base; slip hazard and equipment load risk.",
            location="Sector 2, Crane Pad B",
            building_block="Sector 2",
            floor="Ground Level",
            hazard_category="Mechanical & Spill",
            severity=Severity.CRITICAL,
            reported_by="Suresh Rao (Demo)",
            assigned_person_id="PER-MECH-01",
            assigned_person="Karan Verma",
            assigned_department="Heavy Equipment",
            assigned_agent="siteguard",
            created_at=ts(18),
            updated_at=ts(16),
            status=IncidentStatus.ASSIGNED,
            corrective_action="Suspend crane lifts, deploy spill containment mat, replace pressure hose.",
            verification_status=VerificationStatus.VERIFIED,
            verification_notes="Verified demo baseline record",
            execution_id="EXE-DEMO02",
        ),
        IncidentRecord(
            incident_id="INC-DEMO03",
            org_id=org_id,
            scope=WorkspaceScope.DEMO,
            title="Delayed concrete rebar shipment at Gate 4",
            description="[DEMO] Shipment SHP-4419 delayed by 95 minutes due to highway diversion; crane pour window impacted.",
            location="Gate 4 Receiving Bay",
            building_block="Gate 4",
            floor="Ground Level",
            hazard_category="Delivery Exception",
            severity=Severity.MEDIUM,
            reported_by="Logistics Desk (Demo)",
            assigned_person_id="PER-LOG-01",
            assigned_person="Sneha Kapoor",
            assigned_department="RouteSync Logistics",
            assigned_agent="routesync",
            created_at=ts(10),
            updated_at=ts(8),
            status=IncidentStatus.RESOLVED,
            corrective_action="Rerouted secondary flatbed via East Arterial and rescheduled Bay 2 slot.",
            verification_status=VerificationStatus.VERIFIED,
            verification_notes="Verified demo baseline record",
            shipment_id="SHP-4419",
            execution_id="EXE-DEMO03",
        ),
        IncidentRecord(
            incident_id="INC-DEMO04",
            org_id=org_id,
            scope=WorkspaceScope.DEMO,
            title="Sub-panel moisture ingress near Basement Sump",
            description="[DEMO] Condensation detected inside auxiliary distribution box B2-South.",
            location="Block B, Basement Level 2",
            building_block="Block B",
            floor="Basement 2",
            hazard_category="Electrical Hazard",
            severity=Severity.HIGH,
            reported_by="Vikram Nair (Demo)",
            assigned_person_id="PER-ELEC-02",
            assigned_person="Deepak Kulkarni",
            assigned_department="Electrical Safety & Power",
            assigned_agent="siteguard",
            created_at=ts(4),
            updated_at=ts(2),
            status=IncidentStatus.VERIFIED,
            corrective_action="Isolated breaker, dried enclosure, replaced IP66 gasket.",
            verification_status=VerificationStatus.VERIFIED,
            verification_notes="Verified demo baseline record",
            execution_id="EXE-DEMO04",
        ),
    ]

    for inc in demo_incidents:
        repo.create_incident(inc)

    demo_tasks = [
        TaskRecord(
            task_id="TSK-DEMO01",
            org_id=org_id,
            scope=WorkspaceScope.DEMO,
            incident_id="INC-DEMO01",
            title="Secure Block A Level 4 scaffolding guardrail clamps",
            description="Inspect all west elevation couplers and certify fall-arrest perimeter.",
            priority=Severity.HIGH,
            assigned_person_id="PER-STRUCT-01",
            assigned_person="Ananya Iyer",
            assigned_department="Civil & Structural",
            assigned_agent="siteguard",
            status=TaskStatus.IN_PROGRESS,
            verification_status=VerificationStatus.VERIFIED,
            execution_id="EXE-DEMO01",
            created_at=ts(29.5),
            updated_at=ts(27),
        ),
        TaskRecord(
            task_id="TSK-DEMO02",
            org_id=org_id,
            scope=WorkspaceScope.DEMO,
            incident_id="INC-DEMO02",
            title="Isolate Tower Crane 2 and replace hydraulic line",
            description="Tag-out crane controls and remediate hydraulic spill on Pad B.",
            priority=Severity.CRITICAL,
            assigned_person_id="PER-MECH-01",
            assigned_person="Karan Verma",
            assigned_department="Heavy Equipment",
            assigned_agent="siteguard",
            status=TaskStatus.ASSIGNED,
            verification_status=VerificationStatus.VERIFIED,
            execution_id="EXE-DEMO02",
            created_at=ts(17.5),
            updated_at=ts(16),
        ),
        TaskRecord(
            task_id="TSK-DEMO03",
            org_id=org_id,
            scope=WorkspaceScope.DEMO,
            incident_id="INC-DEMO03",
            title="Reassign Gate 4 receiving bay for SHP-4419",
            description="Coordinate Bay 2 unload slot for delayed rebar carrier.",
            priority=Severity.MEDIUM,
            assigned_person_id="PER-LOG-01",
            assigned_person="Sneha Kapoor",
            assigned_department="RouteSync Logistics",
            assigned_agent="routesync",
            status=TaskStatus.COMPLETED,
            verification_status=VerificationStatus.VERIFIED,
            execution_id="EXE-DEMO03",
            created_at=ts(9.5),
            updated_at=ts(8),
        ),
    ]

    for tsk in demo_tasks:
        repo.create_task(tsk)

    demo_exec = ExecutionRecord(
        execution_id="EXE-DEMO02",
        org_id=org_id,
        scope=WorkspaceScope.DEMO,
        user_id="usr_supervisor_01",
        user_name="Arjun Mehta",
        transcript="[DEMO] Sector 2 Crane Pad B has hydraulic fluid leaking under Tower Crane 2. Register critical incident and assign Karan Verma.",
        intent="report_safety_incident",
        category="Construction Safety",
        urgency=Severity.CRITICAL,
        selected_agent="siteguard",
        requires_approval=True,
        approval_status="approved",
        approved_by="Arjun Mehta",
        approved_at=ts(17.8),
        status=ExecutionStatus.SUCCEEDED,
        created_incident_id="INC-DEMO02",
        created_task_ids=["TSK-DEMO02"],
        verified=True,
        verification_summary="Verified incident INC-DEMO02 and task TSK-DEMO02 in persistence layer.",
        assistant_response="Critical incident INC-DEMO02 registered at Sector 2 Crane Pad B and assigned to Karan Verma.",
        ai_mode="demo_seed",
        created_at=ts(18),
        updated_at=ts(17.5),
        timeline=[
            ExecutionTimelineEvent(
                stage="VOICE_INPUT_RECEIVED",
                label="Voice Input Received",
                status="completed",
                timestamp=ts(18),
                detail="Transcript captured in demo workspace",
                agent="supervisor",
            ),
            ExecutionTimelineEvent(
                stage="SUPERVISOR_CLASSIFICATION",
                label="Supervisor Classification",
                status="completed",
                timestamp=ts(17.95),
                detail="Classified as Critical Mechanical & Spill Hazard -> SiteGuard",
                agent="supervisor",
            ),
            ExecutionTimelineEvent(
                stage="HUMAN_APPROVAL",
                label="Human Approval Granted",
                status="completed",
                timestamp=ts(17.8),
                detail="Approved by Arjun Mehta",
                agent="supervisor",
            ),
            ExecutionTimelineEvent(
                stage="BACKEND_VERIFICATION",
                label="Backend Verification",
                status="completed",
                timestamp=ts(17.5),
                detail="Read-back check confirmed INC-DEMO02 and TSK-DEMO02",
                agent="siteguard",
            ),
        ],
    )
    repo.save_execution(demo_exec)

    demo_logs = [
        ActivityLogRecord(
            event_id="EVT-DEMO01",
            org_id=org_id,
            scope=WorkspaceScope.DEMO,
            timestamp=ts(18),
            user_id="usr_supervisor_01",
            user_name="Arjun Mehta",
            agent="supervisor",
            action="Supervisor Classification Completed",
            incident_id="INC-DEMO02",
            execution_id="EXE-DEMO02",
            status="Succeeded",
            result="Routed critical hydraulic leak report to SiteGuard",
        ),
        ActivityLogRecord(
            event_id="EVT-DEMO02",
            org_id=org_id,
            scope=WorkspaceScope.DEMO,
            timestamp=ts(17.6),
            user_id="usr_supervisor_01",
            user_name="Arjun Mehta",
            agent="siteguard",
            action="Incident Created",
            incident_id="INC-DEMO02",
            task_id="TSK-DEMO02",
            execution_id="EXE-DEMO02",
            status="Succeeded",
            result="Registered INC-DEMO02 and assigned task TSK-DEMO02 to Karan Verma",
        ),
        ActivityLogRecord(
            event_id="EVT-DEMO03",
            org_id=org_id,
            scope=WorkspaceScope.DEMO,
            timestamp=ts(8),
            user_id="usr_supervisor_01",
            user_name="Arjun Mehta",
            agent="routesync",
            action="Verification Completed",
            incident_id="INC-DEMO03",
            task_id="TSK-DEMO03",
            execution_id="EXE-DEMO03",
            status="Succeeded",
            result="Verified shipment exception SHP-4419 reassignment",
        ),
    ]
    for log in demo_logs:
        repo.append_activity_log(log)

    return {
        "incidents": len(demo_incidents),
        "tasks": len(demo_tasks),
        "executions": 1,
        "activity_logs": len(demo_logs),
    }
