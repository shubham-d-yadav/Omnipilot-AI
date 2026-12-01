from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any

from app.models import (
    ActivityLogRecord,
    AgentInfo,
    ExecutionRecord,
    IncidentRecord,
    NotificationRecord,
    PaginatedResponse,
    PersonnelRecord,
    TaskRecord,
    WorkspaceScope,
)


class RepositoryError(RuntimeError):
    """Raised when a persistence operation fails."""


class BaseRepository(ABC):
    """Abstract persistence repository supporting Firestore and local SQLite."""

    @property
    @abstractmethod
    def backend_mode(self) -> str:
        """Return 'firestore', 'firestore_emulator', or 'local_sqlite'."""

    @abstractmethod
    def health_check(self) -> tuple[bool, str]:
        """Verify database connectivity and return (ok, detail)."""

    # --- Personnel & Reference Data ---
    @abstractmethod
    def list_personnel(self, org_id: str, specialty: str | None = None) -> list[PersonnelRecord]:
        pass

    @abstractmethod
    def get_personnel(self, org_id: str, person_id: str) -> PersonnelRecord | None:
        pass

    @abstractmethod
    def upsert_personnel(self, person: PersonnelRecord) -> PersonnelRecord:
        pass

    # --- Agents ---
    @abstractmethod
    def list_agents(self, org_id: str) -> list[AgentInfo]:
        pass

    @abstractmethod
    def upsert_agent(self, org_id: str, agent: AgentInfo) -> AgentInfo:
        pass

    # --- Incidents ---
    @abstractmethod
    def create_incident(self, incident: IncidentRecord) -> tuple[IncidentRecord, bool]:
        """Create incident atomically with idempotency check. Returns (record, created_new)."""

    @abstractmethod
    def get_incident(self, org_id: str, scope: WorkspaceScope, incident_id: str) -> IncidentRecord | None:
        pass

    @abstractmethod
    def update_incident(
        self, org_id: str, scope: WorkspaceScope, incident_id: str, patch: dict[str, Any]
    ) -> IncidentRecord | None:
        pass

    @abstractmethod
    def list_incidents(
        self,
        org_id: str,
        scope: WorkspaceScope,
        *,
        page: int = 1,
        page_size: int = 20,
        severity: str | None = None,
        status: str | None = None,
        location: str | None = None,
        search: str | None = None,
        assigned_agent: str | None = None,
        sort_by: str = "created_at",
        sort_order: str = "desc",
    ) -> PaginatedResponse[IncidentRecord]:
        pass

    @abstractmethod
    def find_recent_duplicate_incident(
        self, org_id: str, scope: WorkspaceScope, location: str, title: str
    ) -> IncidentRecord | None:
        pass

    # --- Tasks ---
    @abstractmethod
    def create_task(self, task: TaskRecord) -> tuple[TaskRecord, bool]:
        """Create task atomically with idempotency check. Returns (record, created_new)."""

    @abstractmethod
    def get_task(self, org_id: str, scope: WorkspaceScope, task_id: str) -> TaskRecord | None:
        pass

    @abstractmethod
    def update_task(
        self, org_id: str, scope: WorkspaceScope, task_id: str, patch: dict[str, Any]
    ) -> TaskRecord | None:
        pass

    @abstractmethod
    def list_tasks(
        self,
        org_id: str,
        scope: WorkspaceScope,
        *,
        page: int = 1,
        page_size: int = 20,
        status: str | None = None,
        priority: str | None = None,
        incident_id: str | None = None,
        search: str | None = None,
        sort_by: str = "created_at",
        sort_order: str = "desc",
    ) -> PaginatedResponse[TaskRecord]:
        pass

    # --- Executions ---
    @abstractmethod
    def save_execution(self, execution: ExecutionRecord) -> ExecutionRecord:
        pass

    @abstractmethod
    def get_execution(self, org_id: str, scope: WorkspaceScope, execution_id: str) -> ExecutionRecord | None:
        pass

    @abstractmethod
    def get_execution_by_idempotency(
        self, org_id: str, scope: WorkspaceScope, idempotency_key: str
    ) -> ExecutionRecord | None:
        pass

    @abstractmethod
    def list_executions(
        self, org_id: str, scope: WorkspaceScope, *, limit: int = 50
    ) -> list[ExecutionRecord]:
        pass

    # --- Notifications ---
    @abstractmethod
    def create_notification(self, notification: NotificationRecord) -> NotificationRecord:
        pass

    @abstractmethod
    def get_notification(
        self, org_id: str, scope: WorkspaceScope, notification_id: str
    ) -> NotificationRecord | None:
        pass

    @abstractmethod
    def list_notifications(
        self, org_id: str, scope: WorkspaceScope, *, limit: int = 50
    ) -> list[NotificationRecord]:
        pass

    # --- Activity & Audit Logs ---
    @abstractmethod
    def append_activity_log(self, log: ActivityLogRecord) -> ActivityLogRecord:
        pass

    @abstractmethod
    def list_activity_logs(
        self,
        org_id: str,
        scope: WorkspaceScope,
        *,
        page: int = 1,
        page_size: int = 50,
        agent: str | None = None,
        status: str | None = None,
        incident_id: str | None = None,
        search: str | None = None,
    ) -> PaginatedResponse[ActivityLogRecord]:
        pass

    # --- Governance Settings ---
    @abstractmethod
    def get_org_policy(self, org_id: str) -> dict[str, Any]:
        pass

    @abstractmethod
    def update_org_policy(self, org_id: str, patch: dict[str, Any]) -> dict[str, Any]:
        pass

    # --- Scope Cleanup (for Demo Reset) ---
    @abstractmethod
    def clear_scope(self, org_id: str, scope: WorkspaceScope) -> dict[str, int]:
        pass
