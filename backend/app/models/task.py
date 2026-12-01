from __future__ import annotations

from pydantic import BaseModel, Field, field_validator

from .common import Severity, TaskStatus, VerificationStatus, WorkspaceScope


class TaskCreate(BaseModel):
    incident_id: str | None = Field(default=None, max_length=80)
    title: str = Field(..., min_length=3, max_length=200)
    description: str = Field(default="", max_length=1500)
    priority: Severity = Field(default=Severity.MEDIUM)
    assigned_person_id: str | None = Field(default=None, max_length=80)
    assigned_person: str | None = Field(default=None, max_length=120)
    assigned_department: str = Field(default="Maintenance", max_length=100)
    assigned_agent: str = Field(default="siteguard", max_length=60)
    due_by: str | None = Field(default=None, max_length=64)
    status: TaskStatus = Field(default=TaskStatus.PENDING)
    execution_id: str | None = Field(default=None, max_length=80)
    idempotency_key: str | None = Field(default=None, max_length=120)

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: str) -> str:
        return " ".join(v.strip().split())


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    description: str | None = Field(default=None, max_length=1500)
    priority: Severity | None = None
    assigned_person_id: str | None = Field(default=None, max_length=80)
    assigned_person: str | None = Field(default=None, max_length=120)
    assigned_department: str | None = Field(default=None, max_length=100)
    due_by: str | None = Field(default=None, max_length=64)
    status: TaskStatus | None = None
    verification_status: VerificationStatus | None = None


class TaskRecord(BaseModel):
    task_id: str
    org_id: str
    scope: WorkspaceScope = WorkspaceScope.LIVE
    incident_id: str | None = None
    title: str
    description: str = ""
    priority: Severity
    assigned_person_id: str | None = None
    assigned_person: str | None = None
    assigned_department: str = "Maintenance"
    assigned_agent: str = "siteguard"
    due_by: str | None = None
    status: TaskStatus
    verification_status: VerificationStatus = VerificationStatus.UNVERIFIED
    execution_id: str | None = None
    idempotency_key: str | None = None
    created_at: str
    updated_at: str
