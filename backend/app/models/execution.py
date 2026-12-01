from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field

from .common import ExecutionStatus, NotificationDeliveryStatus, Severity, WorkspaceScope


class ExecutionTimelineEvent(BaseModel):
    stage: str
    label: str
    status: str  # completed | active | awaiting_approval | failed | skipped
    timestamp: str
    detail: str = ""
    agent: str = "supervisor"


class PlannedAction(BaseModel):
    action_type: str  # create_incident | create_task | assign_personnel | dispatch_notification | register_shipment_exception
    summary: str
    target_agent: str
    target_person_id: str | None = None
    target_person_name: str | None = None
    target_department: str | None = None
    requires_approval: bool = True
    payload: dict[str, Any] = Field(default_factory=dict)


class ExecutionRecord(BaseModel):
    execution_id: str
    org_id: str
    scope: WorkspaceScope = WorkspaceScope.LIVE
    voice_session_id: str | None = None
    user_id: str
    user_name: str
    transcript: str
    detected_language: str = "en-IN"
    asr_confidence: float = 1.0
    noise_level_db: float | None = None
    latency_ms: int = 0
    intent: str = ""
    category: str = ""
    urgency: Severity = Severity.MEDIUM
    selected_agent: str = "supervisor"
    missing_fields: list[str] = Field(default_factory=list)
    clarification_question: str | None = None
    plan: list[PlannedAction] = Field(default_factory=list)
    requires_approval: bool = False
    approval_status: str = "not_required"  # not_required | pending | approved | rejected
    approved_by: str | None = None
    approved_at: str | None = None
    rejection_reason: str | None = None
    undone: bool = False
    undone_by: str | None = None
    undone_at: str | None = None
    correction_of_execution_id: str | None = None
    status: ExecutionStatus = ExecutionStatus.PENDING
    timeline: list[ExecutionTimelineEvent] = Field(default_factory=list)
    created_incident_id: str | None = None
    created_task_ids: list[str] = Field(default_factory=list)
    notification_ids: list[str] = Field(default_factory=list)
    verified: bool = False
    verification_summary: str = ""
    assistant_response: str = ""
    ai_mode: str = "gemini_adk"
    error_stage: str | None = None
    error_message: str | None = None
    idempotency_key: str | None = None
    created_at: str
    updated_at: str


class VoiceProcessRequest(BaseModel):
    transcript: str = Field(..., min_length=2, max_length=2500)
    voice_session_id: str | None = Field(default=None, max_length=100)
    idempotency_key: str | None = Field(default=None, max_length=120)
    auto_approve: bool = Field(default=False)
    language_hint: str = Field(default="auto", max_length=32)
    asr_confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    noise_level_db: float | None = Field(default=None)
    previous_execution_id: str | None = Field(default=None, max_length=80)


class MultiChannelBrief(BaseModel):
    execution_id: str
    executive_brief_en: str
    field_dispatch_hinglish: str
    radio_alert: str
    generated_at: str


class VoiceProcessResponse(BaseModel):
    execution: ExecutionRecord
    needs_clarification: bool = False
    clarification_question: str | None = None
    needs_approval: bool = False
    spoken_response: str
    ai_mode: str


class ApprovalDecisionRequest(BaseModel):
    reason: str = Field(default="", max_length=500)


class NotificationRecord(BaseModel):
    notification_id: str
    org_id: str
    scope: WorkspaceScope = WorkspaceScope.LIVE
    incident_id: str | None = None
    execution_id: str | None = None
    recipient_id: str | None = None
    recipient_name: str
    recipient_role: str = ""
    channel: str = "ops_dispatch"
    message: str
    delivery_status: NotificationDeliveryStatus
    provider_note: str = ""
    created_at: str
