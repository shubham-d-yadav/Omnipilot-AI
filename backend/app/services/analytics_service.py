from __future__ import annotations

from collections import defaultdict
from typing import Any

from app.models import (
    AnalyticsOverview,
    ExecutionStatus,
    IncidentStatus,
    Severity,
    TaskStatus,
    WorkspaceScope,
)
from app.repositories.base import BaseRepository


class AnalyticsService:
    """Computes real operational metrics and chart series from persisted records."""

    def __init__(self, repo: BaseRepository) -> None:
        self._repo = repo

    def get_overview(self, org_id: str, scope: WorkspaceScope) -> AnalyticsOverview:
        incidents = self._repo.list_incidents(org_id, scope, page=1, page_size=500).items
        tasks = self._repo.list_tasks(org_id, scope, page=1, page_size=500).items
        executions = self._repo.list_executions(org_id, scope, limit=500)

        open_statuses = {
            IncidentStatus.REPORTED,
            IncidentStatus.AWAITING_APPROVAL,
            IncidentStatus.ASSIGNED,
            IncidentStatus.IN_PROGRESS,
        }
        active_task_statuses = {
            TaskStatus.PENDING,
            TaskStatus.AWAITING_APPROVAL,
            TaskStatus.ASSIGNED,
            TaskStatus.IN_PROGRESS,
        }
        completed_task_statuses = {TaskStatus.COMPLETED, TaskStatus.VERIFIED}

        open_incidents = sum(1 for i in incidents if i.status in open_statuses)
        critical_incidents = sum(
            1
            for i in incidents
            if i.severity == Severity.CRITICAL and i.status != IncidentStatus.REJECTED
        )
        active_tasks = sum(1 for t in tasks if t.status in active_task_statuses)
        completed_tasks = sum(1 for t in tasks if t.status in completed_task_statuses)

        finished_execs = [
            e
            for e in executions
            if e.status
            in {
                ExecutionStatus.SUCCEEDED,
                ExecutionStatus.FAILED,
                ExecutionStatus.PARTIALLY_COMPLETED,
            }
        ]
        succeeded_execs = sum(1 for e in finished_execs if e.status == ExecutionStatus.SUCCEEDED)
        success_rate = (
            round((succeeded_execs / len(finished_execs)) * 100.0, 1) if finished_execs else 0.0
        )
        pending_approvals = sum(
            1 for e in executions if e.status == ExecutionStatus.AWAITING_APPROVAL
        )

        by_severity = {s.value: 0 for s in Severity}
        for i in incidents:
            by_severity[i.severity.value] = by_severity.get(i.severity.value, 0) + 1

        by_status = {s.value: 0 for s in IncidentStatus}
        for i in incidents:
            by_status[i.status.value] = by_status.get(i.status.value, 0) + 1

        # Group incidents by date (YYYY-MM-DD)
        inc_day_counts: dict[str, dict[str, Any]] = defaultdict(
            lambda: {"date": "", "total": 0, "critical": 0}
        )
        for i in incidents:
            day = i.created_at[:10]
            inc_day_counts[day]["date"] = day
            inc_day_counts[day]["total"] += 1
            if i.severity == Severity.CRITICAL:
                inc_day_counts[day]["critical"] += 1
        incident_trends = sorted(inc_day_counts.values(), key=lambda d: d["date"])[-14:]

        # Group task completion by date
        task_day_counts: dict[str, dict[str, Any]] = defaultdict(
            lambda: {"date": "", "completed": 0, "active": 0}
        )
        for t in tasks:
            day = t.created_at[:10]
            task_day_counts[day]["date"] = day
            if t.status in completed_task_statuses:
                task_day_counts[day]["completed"] += 1
            elif t.status in active_task_statuses:
                task_day_counts[day]["active"] += 1
        task_completion_trends = sorted(task_day_counts.values(), key=lambda d: d["date"])[-14:]

        # Commercial value, latency, and exception metrics from persisted executions
        transactions_completed = sum(
            1
            for e in executions
            if e.status == ExecutionStatus.SUCCEEDED
            and (e.created_incident_id or e.created_task_ids)
            and not e.undone
        )
        latencies = [e.latency_ms for e in executions if e.latency_ms > 0]
        avg_latency_ms = round(sum(latencies) / len(latencies)) if latencies else 0
        # 12 manual minutes saved per verified multi-step workflow (intake + ticket + dispatch + audit)
        estimated_minutes_saved = transactions_completed * 12
        exceptions_caught = sum(
            1
            for e in executions
            if e.clarification_question
            or e.asr_confidence < 0.65
            or e.status == ExecutionStatus.REJECTED
            or e.undone
        )
        automation_rate_pct = (
            round((transactions_completed / len(executions)) * 100.0, 1)
            if executions
            else 0.0
        )
        languages_detected = sorted({e.detected_language for e in executions if e.detected_language})

        # Agent execution stats
        agent_stats_map: dict[str, dict[str, Any]] = defaultdict(
            lambda: {"agent": "", "total": 0, "succeeded": 0, "failed": 0, "awaiting": 0}
        )
        for e in executions:
            key = e.selected_agent
            agent_stats_map[key]["agent"] = key
            agent_stats_map[key]["total"] += 1
            if e.status == ExecutionStatus.SUCCEEDED:
                agent_stats_map[key]["succeeded"] += 1
            elif e.status == ExecutionStatus.FAILED:
                agent_stats_map[key]["failed"] += 1
            elif e.status == ExecutionStatus.AWAITING_APPROVAL:
                agent_stats_map[key]["awaiting"] += 1

        return AnalyticsOverview(
            total_incidents=len(incidents),
            open_incidents=open_incidents,
            critical_incidents=critical_incidents,
            active_tasks=active_tasks,
            completed_tasks=completed_tasks,
            agent_execution_success_rate=success_rate,
            total_executions=len(executions),
            pending_approvals=pending_approvals,
            transactions_completed=transactions_completed,
            avg_latency_ms=avg_latency_ms,
            automation_rate_pct=automation_rate_pct,
            estimated_minutes_saved=estimated_minutes_saved,
            exceptions_caught=exceptions_caught,
            languages_detected=languages_detected,
            incidents_by_severity=by_severity,
            incidents_by_status=by_status,
            incident_trends=incident_trends,
            agent_execution_stats=list(agent_stats_map.values()),
            task_completion_trends=task_completion_trends,
        )
