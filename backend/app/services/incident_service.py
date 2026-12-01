from __future__ import annotations

import uuid

from app.models import (
    IncidentCreate,
    IncidentRecord,
    IncidentStatus,
    IncidentUpdate,
    PersonnelRecord,
    UserContext,
    VerificationStatus,
    utc_now_iso,
)
from app.repositories.base import BaseRepository
from app.services.audit_service import AuditService
from app.services.realtime import event_bus
from app.services.verification_service import VerificationResult, VerificationService


class IncidentService:
    """Domain service for safety & operational incidents with verification."""

    def __init__(
        self,
        repo: BaseRepository,
        audit: AuditService,
        verifier: VerificationService,
    ) -> None:
        self._repo = repo
        self._audit = audit
        self._verifier = verifier

    def resolve_personnel(
        self, org_id: str, person_id: str | None = None, specialty_hint: str | None = None
    ) -> PersonnelRecord | None:
        if person_id:
            person = self._repo.get_personnel(org_id, person_id)
            if person:
                return person
        if specialty_hint:
            matches = self._repo.list_personnel(org_id, specialty=specialty_hint)
            available = [p for p in matches if p.available]
            return available[0] if available else (matches[0] if matches else None)
        return None

    async def create_incident(
        self,
        user: UserContext,
        payload: IncidentCreate,
        *,
        skip_duplicate_check: bool = False,
    ) -> tuple[IncidentRecord, VerificationResult, bool]:
        if not skip_duplicate_check:
            dup = self._repo.find_recent_duplicate_incident(
                user.org_id, user.scope, payload.location, payload.title
            )
            if dup:
                res = VerificationResult(
                    verified=dup.verification_status == VerificationStatus.VERIFIED,
                    entity_type="incident",
                    entity_id=dup.incident_id,
                    checks_passed=["idempotent_duplicate_prevented"],
                    failures=[],
                    summary=f"Existing open incident {dup.incident_id} matched at {dup.location}",
                )
                return dup, res, False

        assigned_person_id = payload.assigned_person_id
        assigned_person_name = payload.assigned_person
        assigned_department = payload.assigned_department

        if assigned_person_id:
            person = self._repo.get_personnel(user.org_id, assigned_person_id)
            if not person:
                raise ValueError(f"Assigned person ID '{assigned_person_id}' not found in directory")
            assigned_person_name = person.name
            assigned_department = person.department
        elif assigned_person_name:
            # Verify against directory rather than accepting unverified names blindly
            all_staff = self._repo.list_personnel(user.org_id)
            matched = next(
                (p for p in all_staff if p.name.lower() == assigned_person_name.lower()), None
            )
            if matched:
                assigned_person_id = matched.person_id
                assigned_person_name = matched.name
                assigned_department = matched.department
            else:
                raise ValueError(
                    f"Personnel '{assigned_person_name}' does not exist in the organisation directory"
                )

        now = utc_now_iso()
        incident_id = f"INC-{uuid.uuid4().hex[:6].upper()}"
        status = payload.status
        if assigned_person_id and status == IncidentStatus.REPORTED:
            status = IncidentStatus.ASSIGNED

        record = IncidentRecord(
            incident_id=incident_id,
            org_id=user.org_id,
            scope=user.scope,
            title=payload.title,
            description=payload.description,
            location=payload.location,
            building_block=payload.building_block,
            floor=payload.floor,
            hazard_category=payload.hazard_category,
            severity=payload.severity,
            reported_by=payload.reported_by or user.name,
            assigned_person_id=assigned_person_id,
            assigned_person=assigned_person_name,
            assigned_department=assigned_department,
            assigned_agent=payload.assigned_agent,
            created_at=now,
            updated_at=now,
            status=status,
            corrective_action=payload.corrective_action,
            verification_status=VerificationStatus.UNVERIFIED,
            shipment_id=payload.shipment_id,
            execution_id=payload.execution_id,
            idempotency_key=payload.idempotency_key,
        )

        saved, created_new = self._repo.create_incident(record)
        if created_new:
            await self._audit.log(
                user,
                agent=payload.assigned_agent,
                action="Incident Created",
                status="Succeeded",
                result=f"{saved.incident_id}: {saved.title} ({saved.severity.value}) at {saved.location}",
                incident_id=saved.incident_id,
                execution_id=payload.execution_id,
            )

        ver_res, verified_record = await self._verifier.verify_incident(
            user,
            saved,
            execution_id=payload.execution_id,
            agent=payload.assigned_agent,
        )
        final_record = verified_record or saved
        if created_new:
            await event_bus.publish(
                "incident.created",
                final_record.model_dump(mode="json"),
                org_id=user.org_id,
                scope=user.scope.value,
            )
        return final_record, ver_res, created_new

    async def update_incident(
        self, user: UserContext, incident_id: str, patch: IncidentUpdate
    ) -> IncidentRecord | None:
        patch_dict = patch.model_dump(exclude_none=True)
        if patch_dict.get("assigned_person_id"):
            person = self._repo.get_personnel(user.org_id, patch_dict["assigned_person_id"])
            if not person:
                raise ValueError(
                    f"Assigned person ID '{patch_dict['assigned_person_id']}' not found in directory"
                )
            patch_dict["assigned_person"] = person.name
            patch_dict["assigned_department"] = person.department
            if "status" not in patch_dict:
                patch_dict["status"] = IncidentStatus.ASSIGNED

        updated = self._repo.update_incident(user.org_id, user.scope, incident_id, patch_dict)
        if not updated:
            return None

        await self._audit.log(
            user,
            agent=updated.assigned_agent,
            action="Incident Updated",
            status="Succeeded",
            result=f"Updated {incident_id}: status={updated.status.value}, severity={updated.severity.value}",
            incident_id=incident_id,
        )
        _, verified = await self._verifier.verify_incident(
            user, updated, agent=updated.assigned_agent
        )
        final_rec = verified or updated
        await event_bus.publish(
            "incident.updated",
            final_rec.model_dump(mode="json"),
            org_id=user.org_id,
            scope=user.scope.value,
        )
        return final_rec
