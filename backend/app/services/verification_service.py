from __future__ import annotations

from dataclasses import dataclass

from app.models import (
    IncidentRecord,
    NotificationRecord,
    TaskRecord,
    UserContext,
    VerificationStatus,
)
from app.repositories.base import BaseRepository
from app.services.audit_service import AuditService


@dataclass
class VerificationResult:
    verified: bool
    entity_type: str
    entity_id: str
    checks_passed: list[str]
    failures: list[str]
    summary: str


class VerificationService:
    """Reads back persisted records from the database to confirm expected state."""

    def __init__(self, repo: BaseRepository, audit: AuditService) -> None:
        self._repo = repo
        self._audit = audit

    async def verify_incident(
        self,
        user: UserContext,
        expected: IncidentRecord,
        *,
        execution_id: str | None = None,
        agent: str = "verification_engine",
    ) -> tuple[VerificationResult, IncidentRecord | None]:
        checks: list[str] = []
        failures: list[str] = []

        persisted = self._repo.get_incident(user.org_id, user.scope, expected.incident_id)
        if not persisted:
            failures.append(f"Incident {expected.incident_id} not found after write")
            res = VerificationResult(
                verified=False,
                entity_type="incident",
                entity_id=expected.incident_id,
                checks_passed=checks,
                failures=failures,
                summary=f"Verification failed: {'; '.join(failures)}",
            )
            await self._audit.log(
                user,
                agent=agent,
                action="Verification Failed (Incident)",
                status="Failed",
                result=res.summary,
                incident_id=expected.incident_id,
                execution_id=execution_id,
                error_details="; ".join(failures),
            )
            return res, None

        checks.append("record_exists")
        if persisted.org_id != expected.org_id:
            failures.append("org_id mismatch")
        else:
            checks.append("org_isolation_match")

        if persisted.title != expected.title:
            failures.append("title mismatch")
        else:
            checks.append("title_match")

        if persisted.severity != expected.severity:
            failures.append("severity mismatch")
        else:
            checks.append("severity_match")

        if persisted.location != expected.location:
            failures.append("location mismatch")
        else:
            checks.append("location_match")

        if persisted.status != expected.status:
            failures.append("status mismatch")
        else:
            checks.append("status_match")

        verified = len(failures) == 0
        summary = (
            f"Verified incident {persisted.incident_id} ({', '.join(checks)})"
            if verified
            else f"Verification failed for {persisted.incident_id}: {'; '.join(failures)}"
        )

        updated = self._repo.update_incident(
            user.org_id,
            user.scope,
            persisted.incident_id,
            {
                "verification_status": (
                    VerificationStatus.VERIFIED if verified else VerificationStatus.FAILED
                ),
                "verification_notes": summary,
            },
        )
        res = VerificationResult(
            verified=verified,
            entity_type="incident",
            entity_id=persisted.incident_id,
            checks_passed=checks,
            failures=failures,
            summary=summary,
        )
        await self._audit.log(
            user,
            agent=agent,
            action="Verification Completed (Incident)" if verified else "Verification Failed (Incident)",
            status="Succeeded" if verified else "Failed",
            result=summary,
            incident_id=persisted.incident_id,
            execution_id=execution_id,
            error_details="; ".join(failures) if failures else None,
        )
        return res, updated

    async def verify_task(
        self,
        user: UserContext,
        expected: TaskRecord,
        *,
        execution_id: str | None = None,
        agent: str = "verification_engine",
    ) -> tuple[VerificationResult, TaskRecord | None]:
        checks: list[str] = []
        failures: list[str] = []

        persisted = self._repo.get_task(user.org_id, user.scope, expected.task_id)
        if not persisted:
            failures.append(f"Task {expected.task_id} not found after write")
            res = VerificationResult(
                verified=False,
                entity_type="task",
                entity_id=expected.task_id,
                checks_passed=checks,
                failures=failures,
                summary=f"Verification failed: {'; '.join(failures)}",
            )
            await self._audit.log(
                user,
                agent=agent,
                action="Verification Failed (Task)",
                status="Failed",
                result=res.summary,
                incident_id=expected.incident_id,
                task_id=expected.task_id,
                execution_id=execution_id,
                error_details="; ".join(failures),
            )
            return res, None

        checks.append("record_exists")
        if persisted.title == expected.title:
            checks.append("title_match")
        else:
            failures.append("title mismatch")

        if persisted.assigned_person == expected.assigned_person:
            checks.append("assignee_match")
        else:
            failures.append("assignee mismatch")

        if persisted.status == expected.status:
            checks.append("status_match")
        else:
            failures.append("status mismatch")

        verified = len(failures) == 0
        summary = (
            f"Verified task {persisted.task_id} ({', '.join(checks)})"
            if verified
            else f"Verification failed for {persisted.task_id}: {'; '.join(failures)}"
        )
        updated = self._repo.update_task(
            user.org_id,
            user.scope,
            persisted.task_id,
            {
                "verification_status": (
                    VerificationStatus.VERIFIED if verified else VerificationStatus.FAILED
                )
            },
        )
        res = VerificationResult(
            verified=verified,
            entity_type="task",
            entity_id=persisted.task_id,
            checks_passed=checks,
            failures=failures,
            summary=summary,
        )
        await self._audit.log(
            user,
            agent=agent,
            action="Verification Completed (Task)" if verified else "Verification Failed (Task)",
            status="Succeeded" if verified else "Failed",
            result=summary,
            incident_id=persisted.incident_id,
            task_id=persisted.task_id,
            execution_id=execution_id,
            error_details="; ".join(failures) if failures else None,
        )
        return res, updated

    async def verify_notification(
        self,
        user: UserContext,
        expected: NotificationRecord,
        *,
        execution_id: str | None = None,
    ) -> VerificationResult:
        persisted = self._repo.get_notification(user.org_id, user.scope, expected.notification_id)
        if not persisted:
            return VerificationResult(
                verified=False,
                entity_type="notification",
                entity_id=expected.notification_id,
                checks_passed=[],
                failures=["Notification record missing"],
                summary="Notification verification failed",
            )
        return VerificationResult(
            verified=True,
            entity_type="notification",
            entity_id=persisted.notification_id,
            checks_passed=["record_exists", f"delivery_status:{persisted.delivery_status.value}"],
            failures=[],
            summary=(
                f"Notification {persisted.notification_id} logged with status "
                f"'{persisted.delivery_status.value}'"
            ),
        )
