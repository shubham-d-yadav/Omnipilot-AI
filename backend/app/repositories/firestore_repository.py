from __future__ import annotations

import math
import os
from typing import Any

from google.cloud import firestore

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


class FirestoreRepository(BaseRepository):
    """Google Cloud Firestore repository with org-isolated subcollections and transactions."""

    def __init__(self, project_id: str | None = None) -> None:
        try:
            self._client = firestore.Client(project=project_id or None)
        except Exception as exc:
            raise RepositoryError(f"Failed to initialize Firestore client: {exc}") from exc

    @property
    def backend_mode(self) -> str:
        if os.environ.get("FIRESTORE_EMULATOR_HOST"):
            return "firestore_emulator"
        return "firestore"

    def _org_ref(self, org_id: str):
        return self._client.collection("organisations").document(org_id)

    def _col(self, org_id: str, name: str):
        return self._org_ref(org_id).collection(name)

    def health_check(self) -> tuple[bool, str]:
        try:
            # Lightweight metadata read to verify connectivity
            list(self._client.collection("organisations").limit(1).stream())
            return True, f"Firestore connected ({self.backend_mode})"
        except Exception as exc:
            return False, f"Firestore connection failed: {exc}"

    # --- Personnel ---
    def list_personnel(self, org_id: str, specialty: str | None = None) -> list[PersonnelRecord]:
        docs = self._col(org_id, "personnel").stream()
        items = [PersonnelRecord.model_validate(d.to_dict()) for d in docs if d.to_dict()]
        if specialty:
            q = specialty.lower()
            items = [
                p
                for p in items
                if q in p.specialty.lower() or q in p.role.lower() or q in p.department.lower()
            ]
        return sorted(items, key=lambda p: p.person_id)

    def get_personnel(self, org_id: str, person_id: str) -> PersonnelRecord | None:
        snap = self._col(org_id, "personnel").document(person_id).get()
        return PersonnelRecord.model_validate(snap.to_dict()) if snap.exists else None

    def upsert_personnel(self, person: PersonnelRecord) -> PersonnelRecord:
        payload = person.model_dump()
        payload["server_ts"] = firestore.SERVER_TIMESTAMP
        self._col(person.org_id, "personnel").document(person.person_id).set(payload, merge=True)
        return person

    # --- Agents ---
    def list_agents(self, org_id: str) -> list[AgentInfo]:
        docs = self._col(org_id, "agents").stream()
        return [AgentInfo.model_validate(d.to_dict()) for d in docs if d.to_dict()]

    def upsert_agent(self, org_id: str, agent: AgentInfo) -> AgentInfo:
        payload = agent.model_dump(mode="json")
        payload["server_ts"] = firestore.SERVER_TIMESTAMP
        self._col(org_id, "agents").document(agent.agent_key.value).set(payload, merge=True)
        return agent

    # --- Incidents ---
    def create_incident(self, incident: IncidentRecord) -> tuple[IncidentRecord, bool]:
        col = self._col(incident.org_id, "incidents")
        doc_ref = col.document(incident.incident_id)
        idem_col = self._col(incident.org_id, "idempotency_keys")

        @firestore.transactional
        def _txn(transaction: firestore.Transaction) -> tuple[IncidentRecord, bool]:
            if incident.idempotency_key:
                idem_ref = idem_col.document(f"inc_{incident.scope.value}_{incident.idempotency_key}")
                idem_snap = idem_ref.get(transaction=transaction)
                if idem_snap.exists:
                    existing_id = idem_snap.to_dict().get("target_id")
                    existing_snap = col.document(existing_id).get(transaction=transaction)
                    if existing_snap.exists:
                        return IncidentRecord.model_validate(existing_snap.to_dict()), False
                transaction.set(
                    idem_ref,
                    {
                        "target_id": incident.incident_id,
                        "scope": incident.scope.value,
                        "server_ts": firestore.SERVER_TIMESTAMP,
                    },
                )
            payload = incident.model_dump(mode="json")
            payload["server_ts"] = firestore.SERVER_TIMESTAMP
            transaction.set(doc_ref, payload)
            return incident, True

        try:
            transaction = self._client.transaction()
            return _txn(transaction)
        except Exception as exc:
            raise RepositoryError(f"Firestore create_incident failed: {exc}") from exc

    def get_incident(
        self, org_id: str, scope: WorkspaceScope, incident_id: str
    ) -> IncidentRecord | None:
        snap = self._col(org_id, "incidents").document(incident_id).get()
        if not snap.exists:
            return None
        rec = IncidentRecord.model_validate(snap.to_dict())
        return rec if rec.scope == scope else None

    def update_incident(
        self, org_id: str, scope: WorkspaceScope, incident_id: str, patch: dict[str, Any]
    ) -> IncidentRecord | None:
        doc_ref = self._col(org_id, "incidents").document(incident_id)

        @firestore.transactional
        def _txn(transaction: firestore.Transaction) -> IncidentRecord | None:
            snap = doc_ref.get(transaction=transaction)
            if not snap.exists:
                return None
            current = IncidentRecord.model_validate(snap.to_dict())
            if current.scope != scope:
                return None
            updated_data = current.model_dump()
            for k, v in patch.items():
                if v is not None and k in updated_data:
                    updated_data[k] = v.value if hasattr(v, "value") else v
            updated_data["updated_at"] = utc_now_iso()
            updated = IncidentRecord.model_validate(updated_data)
            payload = updated.model_dump(mode="json")
            payload["server_ts"] = firestore.SERVER_TIMESTAMP
            transaction.set(doc_ref, payload, merge=True)
            return updated

        return _txn(self._client.transaction())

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
        docs = self._col(org_id, "incidents").where("scope", "==", scope.value).stream()
        items = [IncidentRecord.model_validate(d.to_dict()) for d in docs if d.to_dict()]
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
        col = self._col(task.org_id, "tasks")
        doc_ref = col.document(task.task_id)
        idem_col = self._col(task.org_id, "idempotency_keys")

        @firestore.transactional
        def _txn(transaction: firestore.Transaction) -> tuple[TaskRecord, bool]:
            if task.idempotency_key:
                idem_ref = idem_col.document(f"tsk_{task.scope.value}_{task.idempotency_key}")
                idem_snap = idem_ref.get(transaction=transaction)
                if idem_snap.exists:
                    existing_id = idem_snap.to_dict().get("target_id")
                    existing_snap = col.document(existing_id).get(transaction=transaction)
                    if existing_snap.exists:
                        return TaskRecord.model_validate(existing_snap.to_dict()), False
                transaction.set(
                    idem_ref,
                    {
                        "target_id": task.task_id,
                        "scope": task.scope.value,
                        "server_ts": firestore.SERVER_TIMESTAMP,
                    },
                )
            payload = task.model_dump(mode="json")
            payload["server_ts"] = firestore.SERVER_TIMESTAMP
            transaction.set(doc_ref, payload)
            return task, True

        return _txn(self._client.transaction())

    def get_task(self, org_id: str, scope: WorkspaceScope, task_id: str) -> TaskRecord | None:
        snap = self._col(org_id, "tasks").document(task_id).get()
        if not snap.exists:
            return None
        rec = TaskRecord.model_validate(snap.to_dict())
        return rec if rec.scope == scope else None

    def update_task(
        self, org_id: str, scope: WorkspaceScope, task_id: str, patch: dict[str, Any]
    ) -> TaskRecord | None:
        doc_ref = self._col(org_id, "tasks").document(task_id)

        @firestore.transactional
        def _txn(transaction: firestore.Transaction) -> TaskRecord | None:
            snap = doc_ref.get(transaction=transaction)
            if not snap.exists:
                return None
            current = TaskRecord.model_validate(snap.to_dict())
            if current.scope != scope:
                return None
            updated_data = current.model_dump()
            for k, v in patch.items():
                if v is not None and k in updated_data:
                    updated_data[k] = v.value if hasattr(v, "value") else v
            updated_data["updated_at"] = utc_now_iso()
            updated = TaskRecord.model_validate(updated_data)
            payload = updated.model_dump(mode="json")
            payload["server_ts"] = firestore.SERVER_TIMESTAMP
            transaction.set(doc_ref, payload, merge=True)
            return updated

        return _txn(self._client.transaction())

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
        docs = self._col(org_id, "tasks").where("scope", "==", scope.value).stream()
        items = [TaskRecord.model_validate(d.to_dict()) for d in docs if d.to_dict()]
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
        payload = execution.model_dump(mode="json")
        payload["server_ts"] = firestore.SERVER_TIMESTAMP
        self._col(execution.org_id, "executions").document(execution.execution_id).set(payload)
        return execution

    def get_execution(
        self, org_id: str, scope: WorkspaceScope, execution_id: str
    ) -> ExecutionRecord | None:
        snap = self._col(org_id, "executions").document(execution_id).get()
        if not snap.exists:
            return None
        rec = ExecutionRecord.model_validate(snap.to_dict())
        return rec if rec.scope == scope else None

    def get_execution_by_idempotency(
        self, org_id: str, scope: WorkspaceScope, idempotency_key: str
    ) -> ExecutionRecord | None:
        docs = (
            self._col(org_id, "executions")
            .where("scope", "==", scope.value)
            .where("idempotency_key", "==", idempotency_key)
            .limit(1)
            .stream()
        )
        for d in docs:
            return ExecutionRecord.model_validate(d.to_dict())
        return None

    def list_executions(
        self, org_id: str, scope: WorkspaceScope, *, limit: int = 50
    ) -> list[ExecutionRecord]:
        docs = self._col(org_id, "executions").where("scope", "==", scope.value).stream()
        items = [ExecutionRecord.model_validate(d.to_dict()) for d in docs if d.to_dict()]
        items.sort(key=lambda x: x.created_at, reverse=True)
        return items[:limit]

    # --- Notifications ---
    def create_notification(self, notification: NotificationRecord) -> NotificationRecord:
        payload = notification.model_dump(mode="json")
        payload["server_ts"] = firestore.SERVER_TIMESTAMP
        self._col(notification.org_id, "notifications").document(notification.notification_id).set(
            payload
        )
        return notification

    def get_notification(
        self, org_id: str, scope: WorkspaceScope, notification_id: str
    ) -> NotificationRecord | None:
        snap = self._col(org_id, "notifications").document(notification_id).get()
        if not snap.exists:
            return None
        rec = NotificationRecord.model_validate(snap.to_dict())
        return rec if rec.scope == scope else None

    def list_notifications(
        self, org_id: str, scope: WorkspaceScope, *, limit: int = 50
    ) -> list[NotificationRecord]:
        docs = self._col(org_id, "notifications").where("scope", "==", scope.value).stream()
        items = [NotificationRecord.model_validate(d.to_dict()) for d in docs if d.to_dict()]
        items.sort(key=lambda x: x.created_at, reverse=True)
        return items[:limit]

    # --- Activity Logs ---
    def append_activity_log(self, log: ActivityLogRecord) -> ActivityLogRecord:
        payload = log.model_dump(mode="json")
        payload["server_ts"] = firestore.SERVER_TIMESTAMP
        self._col(log.org_id, "activity_logs").document(log.event_id).set(payload)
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
        docs = self._col(org_id, "activity_logs").where("scope", "==", scope.value).stream()
        items = [ActivityLogRecord.model_validate(d.to_dict()) for d in docs if d.to_dict()]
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
        items.sort(key=lambda x: x.timestamp, reverse=True)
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
        snap = self._org_ref(org_id).get()
        if not snap.exists:
            return {}
        return snap.to_dict().get("policy", {})

    def update_org_policy(self, org_id: str, patch: dict[str, Any]) -> dict[str, Any]:
        current = self.get_org_policy(org_id)
        for k, v in patch.items():
            if v is not None:
                current[k] = v
        self._org_ref(org_id).set(
            {"policy": current, "server_ts": firestore.SERVER_TIMESTAMP}, merge=True
        )
        return current

    # --- Clear Scope ---
    def clear_scope(self, org_id: str, scope: WorkspaceScope) -> dict[str, int]:
        counts: dict[str, int] = {}
        for col_name in ("incidents", "tasks", "executions", "notifications", "activity_logs"):
            batch = self._client.batch()
            n = 0
            for doc in self._col(org_id, col_name).where("scope", "==", scope.value).stream():
                batch.delete(doc.reference)
                n += 1
                if n % 400 == 0:
                    batch.commit()
                    batch = self._client.batch()
            if n % 400 != 0:
                batch.commit()
            counts[col_name] = n
        return counts
