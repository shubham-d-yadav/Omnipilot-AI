from __future__ import annotations

from datetime import UTC, datetime
from enum import StrEnum
from typing import TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


def utc_now() -> datetime:
    return datetime.now(UTC)


def utc_now_iso() -> str:
    return utc_now().isoformat()


class WorkspaceScope(StrEnum):
    LIVE = "live"
    DEMO = "demo"


class UserRole(StrEnum):
    OPERATOR = "operator"
    SUPERVISOR = "supervisor"
    ADMIN = "admin"
    AUDITOR = "auditor"


class Severity(StrEnum):
    LOW = "Low"
    MEDIUM = "Medium"
    HIGH = "High"
    CRITICAL = "Critical"


class IncidentStatus(StrEnum):
    REPORTED = "Reported"
    AWAITING_APPROVAL = "Awaiting Approval"
    ASSIGNED = "Assigned"
    IN_PROGRESS = "In Progress"
    RESOLVED = "Resolved"
    VERIFIED = "Verified"
    REJECTED = "Rejected"


class TaskStatus(StrEnum):
    PENDING = "Pending"
    AWAITING_APPROVAL = "Awaiting Approval"
    ASSIGNED = "Assigned"
    IN_PROGRESS = "In Progress"
    COMPLETED = "Completed"
    VERIFIED = "Verified"
    CANCELLED = "Cancelled"


class ExecutionStatus(StrEnum):
    PENDING = "Pending"
    AWAITING_APPROVAL = "Awaiting Approval"
    RUNNING = "Running"
    SUCCEEDED = "Succeeded"
    FAILED = "Failed"
    PARTIALLY_COMPLETED = "Partially Completed"
    REJECTED = "Rejected"


class VerificationStatus(StrEnum):
    UNVERIFIED = "Unverified"
    VERIFIED = "Verified"
    FAILED = "Failed"


class AgentKey(StrEnum):
    SUPERVISOR = "supervisor"
    SITEGUARD = "siteguard"
    ROUTESYNC = "routesync"
    MEDIFLOW = "mediflow"
    STOCKPILOT = "stockpilot"
    CLAIMFLOW = "claimflow"
    OPSPILOT = "opspilot"
    LEXAVOICE = "lexavoice"


class AgentStatus(StrEnum):
    ACTIVE = "Active"
    IDLE = "Idle"
    PROCESSING = "Processing"
    FAILED = "Failed"
    OFFLINE = "Offline"
    PLANNED = "Planned"


class NotificationDeliveryStatus(StrEnum):
    DELIVERED = "delivered"
    PENDING = "pending"
    SIMULATED_NO_PROVIDER = "simulated_no_provider"
    FAILED = "failed"


class PaginatedResponse[T](BaseModel):
    items: list[T]
    total: int
    page: int
    page_size: int
    total_pages: int


class UserContext(BaseModel):
    user_id: str = Field(default="usr_supervisor_01")
    name: str = Field(default="Arjun Mehta")
    email: str = Field(default="arjun.mehta@apexbuild.example")
    role: UserRole = Field(default=UserRole.SUPERVISOR)
    org_id: str = Field(default="org_apex_build")
    org_name: str = Field(default="Apex Infrastructure & Logistics")
    scope: WorkspaceScope = Field(default=WorkspaceScope.LIVE)
    auth_mode: str = Field(default="demo")
