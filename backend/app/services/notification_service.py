from __future__ import annotations

import uuid

import httpx

from app.config import get_settings
from app.models import (
    NotificationDeliveryStatus,
    NotificationRecord,
    UserContext,
    utc_now_iso,
)
from app.repositories.base import BaseRepository
from app.services.audit_service import AuditService
from app.services.realtime import event_bus


class NotificationService:
    """Dispatches external webhook notifications if configured, else records simulated status."""

    def __init__(self, repo: BaseRepository, audit: AuditService) -> None:
        self._repo = repo
        self._audit = audit

    async def dispatch(
        self,
        user: UserContext,
        *,
        recipient_id: str | None,
        recipient_name: str,
        recipient_role: str,
        message: str,
        incident_id: str | None = None,
        execution_id: str | None = None,
        agent: str = "supervisor",
    ) -> NotificationRecord:
        settings = get_settings()
        webhook_url = settings.notification_webhook_url.strip()

        delivery_status = NotificationDeliveryStatus.SIMULATED_NO_PROVIDER
        provider_note = (
            "No external SMS/webhook provider configured (NOTIFICATION_WEBHOOK_URL unset). "
            "Recorded as simulated dispatch - not delivered externally."
        )
        channel = "simulated_dispatch"

        if webhook_url:
            channel = "webhook"
            try:
                async with httpx.AsyncClient(timeout=6.0) as client:
                    resp = await client.post(
                        webhook_url,
                        json={
                            "org_id": user.org_id,
                            "incident_id": incident_id,
                            "recipient_name": recipient_name,
                            "recipient_role": recipient_role,
                            "message": message,
                        },
                    )
                if 200 <= resp.status_code < 300:
                    delivery_status = NotificationDeliveryStatus.DELIVERED
                    provider_note = f"Delivered via webhook (HTTP {resp.status_code})"
                else:
                    delivery_status = NotificationDeliveryStatus.FAILED
                    provider_note = f"Webhook returned HTTP {resp.status_code}"
            except Exception as exc:
                delivery_status = NotificationDeliveryStatus.FAILED
                provider_note = f"Webhook delivery error: {exc}"

        record = NotificationRecord(
            notification_id=f"NTF-{uuid.uuid4().hex[:8].upper()}",
            org_id=user.org_id,
            scope=user.scope,
            incident_id=incident_id,
            execution_id=execution_id,
            recipient_id=recipient_id,
            recipient_name=recipient_name,
            recipient_role=recipient_role,
            channel=channel,
            message=message,
            delivery_status=delivery_status,
            provider_note=provider_note,
            created_at=utc_now_iso(),
        )
        saved = self._repo.create_notification(record)
        await self._audit.log(
            user,
            agent=agent,
            action="Notification Dispatched",
            status="Succeeded" if delivery_status != NotificationDeliveryStatus.FAILED else "Failed",
            result=(
                f"{recipient_name} ({recipient_role}): "
                + (
                    "Simulated Dispatch (no webhook configured)"
                    if delivery_status == NotificationDeliveryStatus.SIMULATED_NO_PROVIDER
                    else delivery_status.value
                )
            ),
            incident_id=incident_id,
            execution_id=execution_id,
            metadata={"notification_id": saved.notification_id, "provider_note": provider_note},
        )
        await event_bus.publish(
            "notification.created",
            saved.model_dump(mode="json"),
            org_id=user.org_id,
            scope=user.scope.value,
        )
        return saved
