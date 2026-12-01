from __future__ import annotations

import json
import math
import sqlite3
import threading
from pathlib import Path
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
    utc_now_iso,
)
from app.repositories.base import BaseRepository, RepositoryError


class LocalSQLiteRepository(BaseRepository):
    """Persistent local SQLite repository matching the Firestore collection contract."""

    def __init__(self, db_path: str) -> None:
        self._db_path = db_path
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init_schema()

    @property
    def backend_mode(self) -> str:
        return "local_sqlite"

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self._db_path, check_same_thread=False, timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        return conn

    def _init_schema(self) -> None:
        with self._lock:
            conn = self._connect()
            try:
                conn.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS personnel (
                        org_id TEXT NOT NULL,
                        person_id TEXT NOT NULL,
                        data TEXT NOT NULL,
                        PRIMARY KEY (org_id, person_id)
                    );
                    CREATE TABLE IF NOT EXISTS agents (
                        org_id TEXT NOT NULL,
                        agent_key TEXT NOT NULL,
                        data TEXT NOT NULL,
                        PRIMARY KEY (org_id, agent_key)
                    );
                    CREATE TABLE IF NOT EXISTS incidents (
                        org_id TEXT NOT NULL,
                        scope TEXT NOT NULL,
                        incident_id TEXT NOT NULL,
                        idempotency_key TEXT,
                        severity TEXT NOT NULL,
                        status TEXT NOT NULL,
                        location TEXT NOT NULL,
                        assigned_agent TEXT NOT NULL,
                        created_at TEXT NOT NULL,
                        data TEXT NOT NULL,
                        PRIMARY KEY (org_id, scope, incident_id)
                    );
                    CREATE UNIQUE INDEX IF NOT EXISTS idx_incidents_idem
                        ON incidents(org_id, scope, idempotency_key)
                        WHERE idempotency_key IS NOT NULL AND idempotency_key != '';
                    CREATE TABLE IF NOT EXISTS tasks (
                        org_id TEXT NOT NULL,
                        scope TEXT NOT NULL,
                        task_id TEXT NOT NULL,
                        idempotency_key TEXT,
                        incident_id TEXT,
                        priority TEXT NOT NULL,
                        status TEXT NOT NULL,
                        created_at TEXT NOT NULL,
                        data TEXT NOT NULL,
                        PRIMARY KEY (org_id, scope, task_id)
                    );
                    CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_idem
                        ON tasks(org_id, scope, idempotency_key)
                        WHERE idempotency_key IS NOT NULL AND idempotency_key != '';
                    CREATE TABLE IF NOT EXISTS executions (
                        org_id TEXT NOT NULL,
                        scope TEXT NOT NULL,
                        execution_id TEXT NOT NULL,
                        idempotency_key TEXT,
                        created_at TEXT NOT NULL,
                        data TEXT NOT NULL,
                        PRIMARY KEY (org_id, scope, execution_id)
                    );
                    CREATE TABLE IF NOT EXISTS notifications (
                        org_id TEXT NOT NULL,
                        scope TEXT NOT NULL,
                        notification_id TEXT NOT NULL,
                        created_at TEXT NOT NULL,
                        data TEXT NOT NULL,
                        PRIMARY KEY (org_id, scope, notification_id)
                    );
                    CREATE TABLE IF NOT EXISTS activity_logs (
                        org_id TEXT NOT NULL,
                        scope TEXT NOT NULL,
                        event_id TEXT NOT NULL,
                        timestamp TEXT NOT NULL,
                        agent TEXT NOT NULL,
                        status TEXT NOT NULL,
                        incident_id TEXT,
                        data TEXT NOT NULL,
                        PRIMARY KEY (org_id, scope, event_id)
                    );
                    CREATE TABLE IF NOT EXISTS org_policies (
                        org_id TEXT PRIMARY KEY,
                        data TEXT NOT NULL
                    );
                    """
                )
                conn.commit()
            finally:
                conn.close()

    def health_check(self) -> tuple[bool, str]:
        try:
            with self._lock:
                conn = self._connect()
                try:
                    conn.execute("SELECT 1").fetchone()
                finally:
                    conn.close()
            return True, f"SQLite ready ({self._db_path})"
        except Exception as exc:
            return False, str(exc)

    # --- Personnel ---
    def list_personnel(self, org_id: str, specialty: str | None = None) -> list[PersonnelRecord]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT data FROM personnel WHERE org_id = ?", (org_id,)
                ).fetchall()
            finally:
                conn.close()
        items = [PersonnelRecord.model_validate_json(r["data"]) for r in rows]
        if specialty:
            q = specialty.lower()
            items = [
                p
                for p in items
                if q in p.specialty.lower() or q in p.role.lower() or q in p.department.lower()
            ]
        return sorted(items, key=lambda p: p.person_id)

    def get_personnel(self, org_id: str, person_id: str) -> PersonnelRecord | None:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT data FROM personnel WHERE org_id = ? AND person_id = ?",
                    (org_id, person_id),
                ).fetchone()
            finally:
                conn.close()
        return PersonnelRecord.model_validate_json(row["data"]) if row else None

    def upsert_personnel(self, person: PersonnelRecord) -> PersonnelRecord:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO personnel(org_id, person_id, data)
                    VALUES (?, ?, ?)
                    ON CONFLICT(org_id, person_id) DO UPDATE SET data = excluded.data
                    """,
                    (person.org_id, person.person_id, person.model_dump_json()),
                )
                conn.commit()
            finally:
                conn.close()
        return person

    # --- Agents ---
    def list_agents(self, org_id: str) -> list[AgentInfo]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT data FROM agents WHERE org_id = ?", (org_id,)
                ).fetchall()
            finally:
                conn.close()
        return [AgentInfo.model_validate_json(r["data"]) for r in rows]

    def upsert_agent(self, org_id: str, agent: AgentInfo) -> AgentInfo:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO agents(org_id, agent_key, data)
                    VALUES (?, ?, ?)
                    ON CONFLICT(org_id, agent_key) DO UPDATE SET data = excluded.data
                    """,
                    (org_id, agent.agent_key.value, agent.model_dump_json()),
                )
                conn.commit()
            finally:
                conn.close()
        return agent

    # --- Incidents ---
    def create_incident(self, incident: IncidentRecord) -> tuple[IncidentRecord, bool]:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute("BEGIN IMMEDIATE")
                if incident.idempotency_key:
                    existing = conn.execute(
                        """
                        SELECT data FROM incidents
                        WHERE org_id = ? AND scope = ? AND idempotency_key = ?
                        """,
                        (incident.org_id, incident.scope.value, incident.idempotency_key),
                    ).fetchone()
                    if existing:
                        conn.rollback()
                        return IncidentRecord.model_validate_json(existing["data"]), False

                conn.execute(
                    """
                    INSERT INTO incidents(
                        org_id, scope, incident_id, idempotency_key,
                        severity, status, location, assigned_agent, created_at, data
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        incident.org_id,
                        incident.scope.value,
                        incident.incident_id,
                        incident.idempotency_key,
                        incident.severity.value,
                        incident.status.value,
                        incident.location,
                        incident.assigned_agent,
                        incident.created_at,
                        incident.model_dump_json(),
                    ),
                )
                conn.commit()
                return incident, True
            except Exception as exc:
                conn.rollback()
                raise RepositoryError(f"Failed to create incident: {exc}") from exc
            finally:
                conn.close()

    def get_incident(
        self, org_id: str, scope: WorkspaceScope, incident_id: str
    ) -> IncidentRecord | None:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT data FROM incidents WHERE org_id = ? AND scope = ? AND incident_id = ?",
                    (org_id, scope.value, incident_id),
                ).fetchone()
            finally:
                conn.close()
        return IncidentRecord.model_validate_json(row["data"]) if row else None

    def update_incident(
        self, org_id: str, scope: WorkspaceScope, incident_id: str, patch: dict[str, Any]
    ) -> IncidentRecord | None:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute("BEGIN IMMEDIATE")
                row = conn.execute(
                    "SELECT data FROM incidents WHERE org_id = ? AND scope = ? AND incident_id = ?",
                    (org_id, scope.value, incident_id),
                ).fetchone()
                if not row:
                    conn.rollback()
                    return None
                current = IncidentRecord.model_validate_json(row["data"])
                updated_data = current.model_dump()
                for k, v in patch.items():
                    if v is not None and k in updated_data:
                        updated_data[k] = v.value if hasattr(v, "value") else v
                updated_data["updated_at"] = utc_now_iso()
                updated = IncidentRecord.model_validate(updated_data)
                conn.execute(
                    """
                    UPDATE incidents
                    SET severity = ?, status = ?, location = ?, assigned_agent = ?, data = ?
                    WHERE org_id = ? AND scope = ? AND incident_id = ?
                    """,
                    (
                        updated.severity.value,
                        updated.status.value,
                        updated.location,
                        updated.assigned_agent,
                        updated.model_dump_json(),
                        org_id,
                        scope.value,
                        incident_id,
                    ),
                )
                conn.commit()
                return updated
            except Exception as exc:
                conn.rollback()
                raise RepositoryError(f"Failed to update incident: {exc}") from exc
            finally:
                conn.close()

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
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT data FROM incidents WHERE org_id = ? AND scope = ?",
                    (org_id, scope.value),
                ).fetchall()
            finally:
                conn.close()

        items = [IncidentRecord.model_validate_json(r["data"]) for r in rows]
        if severity:
            items = [i for i in items if i.severity.value.lower() == severity.lower()]
        if status:
            items = [i for i in items if i.status.value.lower() == status.lower()]
        if assigned_agent:
            items = [i for i in items if i.assigned_agent.lower() == assigned_agent.lower()]
        if location:
            lq = location.lower()
            items = [
                i
                for i in items
                if lq in i.location.lower()
                or lq in i.building_block.lower()
                or lq in i.floor.lower()
            ]
        if search:
            sq = search.lower()
            items = [
                i
                for i in items
                if sq in i.incident_id.lower()
                or sq in i.title.lower()
                or sq in i.description.lower()
                or sq in i.location.lower()
                or sq in (i.assigned_person or "").lower()
                or sq in i.hazard_category.lower()
            ]

        reverse = sort_order.lower() != "asc"
        if sort_by == "severity":
            rank = {"Critical": 4, "High": 3, "Medium": 2, "Low": 1}
            items.sort(key=lambda x: rank.get(x.severity.value, 0), reverse=reverse)
        else:
            items.sort(key=lambda x: getattr(x, sort_by, x.created_at) or "", reverse=reverse)

        total = len(items)
        total_pages = max(1, math.ceil(total / page_size))
        start = (page - 1) * page_size
        return PaginatedResponse[IncidentRecord](
            items=items[start : start + page_size],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def find_recent_duplicate_incident(
        self, org_id: str, scope: WorkspaceScope, location: str, title: str
    ) -> IncidentRecord | None:
        resp = self.list_incidents(org_id, scope, page=1, page_size=50)
        loc_norm = " ".join(location.lower().split())
        title_norm = " ".join(title.lower().split())
        for item in resp.items:
            if item.status.value in {"Resolved", "Verified", "Rejected"}:
                continue
            if (
                " ".join(item.location.lower().split()) == loc_norm
                and " ".join(item.title.lower().split()) == title_norm
            ):
                return item
        return None

    # --- Tasks ---
    def create_task(self, task: TaskRecord) -> tuple[TaskRecord, bool]:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute("BEGIN IMMEDIATE")
                if task.idempotency_key:
                    existing = conn.execute(
                        "SELECT data FROM tasks WHERE org_id = ? AND scope = ? AND idempotency_key = ?",
                        (task.org_id, task.scope.value, task.idempotency_key),
                    ).fetchone()
                    if existing:
                        conn.rollback()
                        return TaskRecord.model_validate_json(existing["data"]), False
                conn.execute(
                    """
                    INSERT INTO tasks(
                        org_id, scope, task_id, idempotency_key,
                        incident_id, priority, status, created_at, data
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        task.org_id,
                        task.scope.value,
                        task.task_id,
                        task.idempotency_key,
                        task.incident_id,
                        task.priority.value,
                        task.status.value,
                        task.created_at,
                        task.model_dump_json(),
                    ),
                )
                conn.commit()
                return task, True
            except Exception as exc:
                conn.rollback()
                raise RepositoryError(f"Failed to create task: {exc}") from exc
            finally:
                conn.close()

    def get_task(self, org_id: str, scope: WorkspaceScope, task_id: str) -> TaskRecord | None:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT data FROM tasks WHERE org_id = ? AND scope = ? AND task_id = ?",
                    (org_id, scope.value, task_id),
                ).fetchone()
            finally:
                conn.close()
        return TaskRecord.model_validate_json(row["data"]) if row else None

    def update_task(
        self, org_id: str, scope: WorkspaceScope, task_id: str, patch: dict[str, Any]
    ) -> TaskRecord | None:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute("BEGIN IMMEDIATE")
                row = conn.execute(
                    "SELECT data FROM tasks WHERE org_id = ? AND scope = ? AND task_id = ?",
                    (org_id, scope.value, task_id),
                ).fetchone()
                if not row:
                    conn.rollback()
                    return None
                current = TaskRecord.model_validate_json(row["data"])
                updated_data = current.model_dump()
                for k, v in patch.items():
                    if v is not None and k in updated_data:
                        updated_data[k] = v.value if hasattr(v, "value") else v
                updated_data["updated_at"] = utc_now_iso()
                updated = TaskRecord.model_validate(updated_data)
                conn.execute(
                    """
                    UPDATE tasks
                    SET priority = ?, status = ?, data = ?
                    WHERE org_id = ? AND scope = ? AND task_id = ?
                    """,
                    (
                        updated.priority.value,
                        updated.status.value,
                        updated.model_dump_json(),
                        org_id,
                        scope.value,
                        task_id,
                    ),
                )
                conn.commit()
                return updated
            except Exception as exc:
                conn.rollback()
                raise RepositoryError(f"Failed to update task: {exc}") from exc
            finally:
                conn.close()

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
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT data FROM tasks WHERE org_id = ? AND scope = ?",
                    (org_id, scope.value),
                ).fetchall()
            finally:
                conn.close()

        items = [TaskRecord.model_validate_json(r["data"]) for r in rows]
        if status:
            items = [t for t in items if t.status.value.lower() == status.lower()]
        if priority:
            items = [t for t in items if t.priority.value.lower() == priority.lower()]
        if incident_id:
            items = [t for t in items if t.incident_id == incident_id]
        if search:
            sq = search.lower()
            items = [
                t
                for t in items
                if sq in t.task_id.lower()
                or sq in t.title.lower()
                or sq in t.description.lower()
                or sq in (t.assigned_person or "").lower()
            ]
        reverse = sort_order.lower() != "asc"
        items.sort(key=lambda x: getattr(x, sort_by, x.created_at) or "", reverse=reverse)
        total = len(items)
        total_pages = max(1, math.ceil(total / page_size))
        start = (page - 1) * page_size
        return PaginatedResponse[TaskRecord](
            items=items[start : start + page_size],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    # --- Executions ---
    def save_execution(self, execution: ExecutionRecord) -> ExecutionRecord:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO executions(org_id, scope, execution_id, idempotency_key, created_at, data)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT(org_id, scope, execution_id) DO UPDATE SET data = excluded.data
                    """,
                    (
                        execution.org_id,
                        execution.scope.value,
                        execution.execution_id,
                        execution.idempotency_key,
                        execution.created_at,
                        execution.model_dump_json(),
                    ),
                )
                conn.commit()
            finally:
                conn.close()
        return execution

    def get_execution(
        self, org_id: str, scope: WorkspaceScope, execution_id: str
    ) -> ExecutionRecord | None:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT data FROM executions WHERE org_id = ? AND scope = ? AND execution_id = ?",
                    (org_id, scope.value, execution_id),
                ).fetchone()
            finally:
                conn.close()
        return ExecutionRecord.model_validate_json(row["data"]) if row else None

    def get_execution_by_idempotency(
        self, org_id: str, scope: WorkspaceScope, idempotency_key: str
    ) -> ExecutionRecord | None:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT data FROM executions WHERE org_id = ? AND scope = ? AND idempotency_key = ?",
                    (org_id, scope.value, idempotency_key),
                ).fetchone()
            finally:
                conn.close()
        return ExecutionRecord.model_validate_json(row["data"]) if row else None

    def list_executions(
        self, org_id: str, scope: WorkspaceScope, *, limit: int = 50
    ) -> list[ExecutionRecord]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT data FROM executions WHERE org_id = ? AND scope = ? ORDER BY created_at DESC LIMIT ?",
                    (org_id, scope.value, limit),
                ).fetchall()
            finally:
                conn.close()
        return [ExecutionRecord.model_validate_json(r["data"]) for r in rows]

    # --- Notifications ---
    def create_notification(self, notification: NotificationRecord) -> NotificationRecord:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO notifications(org_id, scope, notification_id, created_at, data)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        notification.org_id,
                        notification.scope.value,
                        notification.notification_id,
                        notification.created_at,
                        notification.model_dump_json(),
                    ),
                )
                conn.commit()
            finally:
                conn.close()
        return notification

    def get_notification(
        self, org_id: str, scope: WorkspaceScope, notification_id: str
    ) -> NotificationRecord | None:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT data FROM notifications WHERE org_id = ? AND scope = ? AND notification_id = ?",
                    (org_id, scope.value, notification_id),
                ).fetchone()
            finally:
                conn.close()
        return NotificationRecord.model_validate_json(row["data"]) if row else None

    def list_notifications(
        self, org_id: str, scope: WorkspaceScope, *, limit: int = 50
    ) -> list[NotificationRecord]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT data FROM notifications WHERE org_id = ? AND scope = ? ORDER BY created_at DESC LIMIT ?",
                    (org_id, scope.value, limit),
                ).fetchall()
            finally:
                conn.close()
        return [NotificationRecord.model_validate_json(r["data"]) for r in rows]

    # --- Activity Logs ---
    def append_activity_log(self, log: ActivityLogRecord) -> ActivityLogRecord:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO activity_logs(
                        org_id, scope, event_id, timestamp, agent, status, incident_id, data
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        log.org_id,
                        log.scope.value,
                        log.event_id,
                        log.timestamp,
                        log.agent,
                        log.status,
                        log.incident_id,
                        log.model_dump_json(),
                    ),
                )
                conn.commit()
            finally:
                conn.close()
        return log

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
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT data FROM activity_logs WHERE org_id = ? AND scope = ? ORDER BY timestamp DESC",
                    (org_id, scope.value),
                ).fetchall()
            finally:
                conn.close()
        items = [ActivityLogRecord.model_validate_json(r["data"]) for r in rows]
        if agent:
            items = [i for i in items if i.agent.lower() == agent.lower()]
        if status:
            items = [i for i in items if i.status.lower() == status.lower()]
        if incident_id:
            items = [i for i in items if i.incident_id == incident_id]
        if search:
            sq = search.lower()
            items = [
                i
                for i in items
                if sq in i.action.lower()
                or sq in i.result.lower()
                or sq in i.agent.lower()
                or sq in i.user_name.lower()
                or sq in (i.incident_id or "").lower()
                or sq in (i.task_id or "").lower()
            ]
        total = len(items)
        total_pages = max(1, math.ceil(total / page_size))
        start = (page - 1) * page_size
        return PaginatedResponse[ActivityLogRecord](
            items=items[start : start + page_size],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    # --- Policies ---
    def get_org_policy(self, org_id: str) -> dict[str, Any]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT data FROM org_policies WHERE org_id = ?", (org_id,)
                ).fetchone()
            finally:
                conn.close()
        return json.loads(row["data"]) if row else {}

    def update_org_policy(self, org_id: str, patch: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            current = self.get_org_policy(org_id)
            for k, v in patch.items():
                if v is not None:
                    current[k] = v
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO org_policies(org_id, data)
                    VALUES (?, ?)
                    ON CONFLICT(org_id) DO UPDATE SET data = excluded.data
                    """,
                    (org_id, json.dumps(current)),
                )
                conn.commit()
            finally:
                conn.close()
        return current

    # --- Clear Scope ---
    def clear_scope(self, org_id: str, scope: WorkspaceScope) -> dict[str, int]:
        counts: dict[str, int] = {}
        with self._lock:
            conn = self._connect()
            try:
                conn.execute("BEGIN IMMEDIATE")
                for table in ("incidents", "tasks", "executions", "notifications", "activity_logs"):
                    cur = conn.execute(
                        f"DELETE FROM {table} WHERE org_id = ? AND scope = ?",
                        (org_id, scope.value),
                    )
                    counts[table] = cur.rowcount
                conn.commit()
            finally:
                conn.close()
        return counts
