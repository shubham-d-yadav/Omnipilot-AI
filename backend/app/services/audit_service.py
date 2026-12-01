from __future__ import annotations

import uuid
from typing import Any

from app.models import ActivityLogRecord, UserContext, utc_now_iso
from app.repositories.base import BaseRepository
from app.services.realtime import event_bus


class AuditService:
    """Persists traceable operational audit records and emits real-time events."""

    def __init__(self, repo: BaseRepository) -> None:
        self._repo = repo

    async def log(
        self,
        user: UserContext,
        *,
        agent: str,
        action: str,
        status: str,
        result: str,
        incident_id: str | None = None,
        task_id: str | None = None,
        execution_id: str | None = None,
        voice_session_id: str | None = None,
        error_details: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> ActivityLogRecord:
        record = ActivityLogRecord(
            event_id=f"EVT-{uuid.uuid4().hex[:10].upper()}",
            org_id=user.org_id,
            scope=user.scope,
            timestamp=utc_now_iso(),
            user_id=user.user_id,
            user_name=user.name,
            agent=agent,
            action=action,
            incident_id=incident_id,
            task_id=task_id,
            execution_id=execution_id,
            voice_session_id=voice_session_id,
            status=status,
            result=result,
            error_details=error_details,
            metadata=metadata or {},
        )
        saved = self._repo.append_activity_log(record)
        await event_bus.publish(
            "activity.logged",
            saved.model_dump(mode="json"),
            org_id=user.org_id,
            scope=user.scope.value,
        )
        return saved
