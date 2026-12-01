from __future__ import annotations

import uuid

from app.models import (
    TaskCreate,
    TaskRecord,
    TaskStatus,
    TaskUpdate,
    UserContext,
    VerificationStatus,
    utc_now_iso,
)
from app.repositories.base import BaseRepository
from app.services.audit_service import AuditService
from app.services.realtime import event_bus
from app.services.verification_service import VerificationResult, VerificationService


class TaskService:
    """Domain service for corrective and assignment tasks with verification."""

    def __init__(
        self,
        repo: BaseRepository,
        audit: AuditService,
        verifier: VerificationService,
    ) -> None:
        self._repo = repo
        self._audit = audit
        self._verifier = verifier

    async def create_task(
        self, user: UserContext, payload: TaskCreate
    ) -> tuple[TaskRecord, VerificationResult, bool]:
        if payload.incident_id:
            inc = self._repo.get_incident(user.org_id, user.scope, payload.incident_id)
            if not inc:
                raise ValueError(f"Referenced incident '{payload.incident_id}' does not exist")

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
            all_staff = self._repo.list_personnel(user.org_id)
            matched = next(
                (p for p in all_staff if p.name.lower() == assigned_person_name.lower()), None
            )
            if not matched:
                raise ValueError(
                    f"Personnel '{assigned_person_name}' does not exist in the organisation directory"
                )
            assigned_person_id = matched.person_id
            assigned_person_name = matched.name
            assigned_department = matched.department

        now = utc_now_iso()
        status = payload.status
        if assigned_person_id and status == TaskStatus.PENDING:
            status = TaskStatus.ASSIGNED

        record = TaskRecord(
            task_id=f"TSK-{uuid.uuid4().hex[:6].upper()}",
            org_id=user.org_id,
            scope=user.scope,
            incident_id=payload.incident_id,
            title=payload.title,
            description=payload.description,
            priority=payload.priority,
            assigned_person_id=assigned_person_id,
            assigned_person=assigned_person_name,
            assigned_department=assigned_department,
            assigned_agent=payload.assigned_agent,
            due_by=payload.due_by,
            status=status,
            verification_status=VerificationStatus.UNVERIFIED,
            execution_id=payload.execution_id,
            idempotency_key=payload.idempotency_key,
            created_at=now,
            updated_at=now,
        )

        saved, created_new = self._repo.create_task(record)
        if created_new:
            await self._audit.log(
                user,
                agent=payload.assigned_agent,
                action="Task Assigned" if saved.assigned_person else "Task Created",
                status="Succeeded",
                result=f"{saved.task_id}: {saved.title} -> {saved.assigned_person or 'Unassigned'}",
                incident_id=saved.incident_id,
                task_id=saved.task_id,
                execution_id=payload.execution_id,
            )

        ver_res, verified_task = await self._verifier.verify_task(
            user, saved, execution_id=payload.execution_id, agent=payload.assigned_agent
        )
        final_task = verified_task or saved
        if created_new:
            await event_bus.publish(
                "task.created",
                final_task.model_dump(mode="json"),
                org_id=user.org_id,
                scope=user.scope.value,
            )
        return final_task, ver_res, created_new

    async def update_task(
        self, user: UserContext, task_id: str, patch: TaskUpdate
    ) -> TaskRecord | None:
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
                patch_dict["status"] = TaskStatus.ASSIGNED

        updated = self._repo.update_task(user.org_id, user.scope, task_id, patch_dict)
        if not updated:
            return None

        await self._audit.log(
            user,
            agent=updated.assigned_agent,
            action="Task Updated",
            status="Succeeded",
            result=f"Updated {task_id}: status={updated.status.value}",
            incident_id=updated.incident_id,
            task_id=task_id,
        )
        _, verified = await self._verifier.verify_task(user, updated, agent=updated.assigned_agent)
        final_task = verified or updated
        await event_bus.publish(
            "task.updated",
            final_task.model_dump(mode="json"),
            org_id=user.org_id,
            scope=user.scope.value,
        )
        return final_task
