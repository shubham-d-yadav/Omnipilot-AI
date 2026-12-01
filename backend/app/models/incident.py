from __future__ import annotations

from pydantic import BaseModel, Field, field_validator

from .common import IncidentStatus, Severity, VerificationStatus, WorkspaceScope


class IncidentCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    description: str = Field(..., min_length=5, max_length=2000)
    location: str = Field(..., min_length=2, max_length=200)
    building_block: str = Field(default="", max_length=100)
    floor: str = Field(default="", max_length=50)
    hazard_category: str = Field(default="General Safety", max_length=100)
    severity: Severity = Field(default=Severity.MEDIUM)
    reported_by: str = Field(default="Field Engineer", max_length=120)
    assigned_person_id: str | None = Field(default=None, max_length=80)
    assigned_person: str | None = Field(default=None, max_length=120)
    assigned_department: str = Field(default="Site Safety", max_length=100)
    assigned_agent: str = Field(default="siteguard", max_length=60)
    corrective_action: str = Field(default="", max_length=1000)
    shipment_id: str | None = Field(default=None, max_length=80)
    idempotency_key: str | None = Field(default=None, max_length=120)
    execution_id: str | None = Field(default=None, max_length=80)
    status: IncidentStatus = Field(default=IncidentStatus.REPORTED)

    @field_validator("title", "description", "location")
    @classmethod
    def strip_text(cls, v: str) -> str:
        return " ".join(v.strip().split())


class IncidentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    description: str | None = Field(default=None, min_length=5, max_length=2000)
    location: str | None = Field(default=None, min_length=2, max_length=200)
    building_block: str | None = Field(default=None, max_length=100)
    floor: str | None = Field(default=None, max_length=50)
    hazard_category: str | None = Field(default=None, max_length=100)
    severity: Severity | None = None
    assigned_person_id: str | None = Field(default=None, max_length=80)
    assigned_person: str | None = Field(default=None, max_length=120)
    assigned_department: str | None = Field(default=None, max_length=100)
    status: IncidentStatus | None = None
    corrective_action: str | None = Field(default=None, max_length=1000)
    verification_status: VerificationStatus | None = None


class IncidentRecord(BaseModel):
    incident_id: str
    org_id: str
    scope: WorkspaceScope = WorkspaceScope.LIVE
    title: str
    description: str
    location: str
    building_block: str = ""
    floor: str = ""
    hazard_category: str = "General Safety"
    severity: Severity
    reported_by: str
    assigned_person_id: str | None = None
    assigned_person: str | None = None
    assigned_department: str = "Site Safety"
    assigned_agent: str = "siteguard"
    created_at: str
    updated_at: str
    status: IncidentStatus
    corrective_action: str = ""
    verification_status: VerificationStatus = VerificationStatus.UNVERIFIED
    verification_notes: str = ""
    shipment_id: str | None = None
    execution_id: str | None = None
    idempotency_key: str | None = None
