from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field

from .common import AgentKey, AgentStatus, WorkspaceScope


class AgentInfo(BaseModel):
    agent_key: AgentKey
    name: str
    domain: str
    description: str
    status: AgentStatus
    implemented: bool
    capabilities: list[str] = Field(default_factory=list)
    executions_total: int = 0
    executions_succeeded: int = 0
    executions_failed: int = 0
    last_active_at: str | None = None


class PersonnelRecord(BaseModel):
    person_id: str
    org_id: str
    name: str
    role: str
    specialty: str
    department: str
    shift: str = "Day Shift"
    available: bool = True
    contact_channel: str = "radio_dispatch"


class ActivityLogRecord(BaseModel):
    event_id: str
    org_id: str
    scope: WorkspaceScope = WorkspaceScope.LIVE
    timestamp: str
    user_id: str
    user_name: str
    agent: str
    action: str
    incident_id: str | None = None
    task_id: str | None = None
    execution_id: str | None = None
    voice_session_id: str | None = None
    status: str
    result: str
    error_details: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class AnalyticsOverview(BaseModel):
    total_incidents: int
    open_incidents: int
    critical_incidents: int
    active_tasks: int
    completed_tasks: int
    agent_execution_success_rate: float
    total_executions: int
    pending_approvals: int
    transactions_completed: int = 0
    avg_latency_ms: int = 0
    automation_rate_pct: float = 0.0
    estimated_minutes_saved: int = 0
    exceptions_caught: int = 0
    languages_detected: list[str] = Field(default_factory=list)
    incidents_by_severity: dict[str, int]
    incidents_by_status: dict[str, int]
    incident_trends: list[dict[str, Any]]
    agent_execution_stats: list[dict[str, Any]]
    task_completion_trends: list[dict[str, Any]]


class SystemSettingsResponse(BaseModel):
    organisation_id: str
    organisation_name: str
    user_id: str
    user_name: str
    user_role: str
    auth_mode: str
    workspace_scope: WorkspaceScope
    ai_provider: str
    gemini_connected: bool
    gemini_model: str
    gemini_live_model: str
    gemini_live_supported: bool
    database_mode: str
    firestore_connected: bool
    backend_health: str
    notification_provider: str
    require_approval_for_critical: bool
    require_approval_for_notifications: bool
    require_approval_for_assignments: bool
    agents: list[AgentInfo]


class SystemSettingsUpdate(BaseModel):
    require_approval_for_critical: bool | None = None
    require_approval_for_notifications: bool | None = None
    require_approval_for_assignments: bool | None = None
