import type {
  ActivityLogRecord,
  AgentInfo,
  AnalyticsOverview,
  ExecutionRecord,
  HealthResponse,
  IncidentRecord,
  MultiChannelBrief,
  NotificationRecord,
  PaginatedResponse,
  PersonnelRecord,
  SystemSettingsResponse,
  TaskRecord,
  UserRole,
  VoiceProcessResponse,
  WorkspaceScope,
} from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export const WS_BASE_URL =
  process.env.NEXT_PUBLIC_WS_BASE_URL ||
  API_BASE_URL.replace(/^http/, "ws");

export interface RequestIdentity {
  orgId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  scope: WorkspaceScope;
}

export const DEFAULT_IDENTITY: RequestIdentity = {
  orgId: "org_apex_build",
  userId: "usr_supervisor_01",
  userName: "Arjun Mehta",
  userRole: "supervisor",
  scope: "live",
};

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

async function apiFetch<T>(
  path: string,
  identity: RequestIdentity,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-Org-Id": identity.orgId,
      "X-User-Id": identity.userId,
      "X-User-Name": identity.userName,
      "X-User-Role": identity.userRole,
      "X-Workspace-Scope": identity.scope,
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      detail = body.detail || body.error || detail;
    } catch {
      // ignore parse failure
    }
    throw new ApiError(res.status, detail);
  }

  return res.json() as Promise<T>;
}

export function fetchHealth(identity: RequestIdentity) {
  return apiFetch<HealthResponse>("/api/health", identity);
}

export function fetchAnalytics(identity: RequestIdentity) {
  return apiFetch<AnalyticsOverview>("/api/analytics/overview", identity);
}

export function fetchIncidents(
  identity: RequestIdentity,
  params: Record<string, string | number | undefined> = {}
) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== "") qs.set(k, String(v));
  });
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<PaginatedResponse<IncidentRecord>>(`/api/incidents${suffix}`, identity);
}

export function createIncident(
  identity: RequestIdentity,
  payload: Record<string, unknown>
) {
  return apiFetch<{
    incident: IncidentRecord;
    verified: boolean;
    verification_summary: string;
    created_new: boolean;
  }>("/api/incidents", identity, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateIncident(
  identity: RequestIdentity,
  incidentId: string,
  payload: Record<string, unknown>
) {
  return apiFetch<IncidentRecord>(`/api/incidents/${incidentId}`, identity, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function fetchTasks(
  identity: RequestIdentity,
  params: Record<string, string | number | undefined> = {}
) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== "") qs.set(k, String(v));
  });
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<PaginatedResponse<TaskRecord>>(`/api/tasks${suffix}`, identity);
}

export function createTask(
  identity: RequestIdentity,
  payload: Record<string, unknown>
) {
  return apiFetch<{
    task: TaskRecord;
    verified: boolean;
    verification_summary: string;
  }>("/api/tasks", identity, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateTask(
  identity: RequestIdentity,
  taskId: string,
  payload: Record<string, unknown>
) {
  return apiFetch<TaskRecord>(`/api/tasks/${taskId}`, identity, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function fetchAgents(identity: RequestIdentity) {
  return apiFetch<AgentInfo[]>("/api/agents", identity);
}

export function fetchPersonnel(identity: RequestIdentity, specialty?: string) {
  const suffix = specialty ? `?specialty=${encodeURIComponent(specialty)}` : "";
  return apiFetch<PersonnelRecord[]>(`/api/personnel${suffix}`, identity);
}

export function fetchActivity(
  identity: RequestIdentity,
  params: Record<string, string | number | undefined> = {}
) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== "") qs.set(k, String(v));
  });
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<PaginatedResponse<ActivityLogRecord>>(`/api/activity${suffix}`, identity);
}

export function fetchNotifications(identity: RequestIdentity) {
  return apiFetch<NotificationRecord[]>("/api/notifications", identity);
}

export function fetchExecutions(identity: RequestIdentity, limit = 30) {
  return apiFetch<ExecutionRecord[]>(`/api/executions?limit=${limit}`, identity);
}

export function approveExecution(
  identity: RequestIdentity,
  executionId: string,
  reason = ""
) {
  return apiFetch<ExecutionRecord>(`/api/executions/${executionId}/approve`, identity, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function rejectExecution(
  identity: RequestIdentity,
  executionId: string,
  reason = ""
) {
  return apiFetch<ExecutionRecord>(`/api/executions/${executionId}/reject`, identity, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function undoExecution(
  identity: RequestIdentity,
  executionId: string,
  reason = ""
) {
  return apiFetch<ExecutionRecord>(`/api/executions/${executionId}/undo`, identity, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function generateExecutionBrief(
  identity: RequestIdentity,
  executionId: string
) {
  return apiFetch<MultiChannelBrief>(`/api/executions/${executionId}/brief`, identity, {
    method: "POST",
  });
}

export function processVoiceInstruction(
  identity: RequestIdentity,
  payload: {
    transcript: string;
    voice_session_id?: string;
    idempotency_key?: string;
    auto_approve?: boolean;
    language_hint?: string;
    asr_confidence?: number;
    noise_level_db?: number;
    previous_execution_id?: string;
  }
) {
  return apiFetch<VoiceProcessResponse>("/api/voice/process", identity, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchSettings(identity: RequestIdentity) {
  return apiFetch<SystemSettingsResponse>("/api/settings", identity);
}

export function updateSettings(
  identity: RequestIdentity,
  payload: {
    require_approval_for_critical?: boolean;
    require_approval_for_notifications?: boolean;
    require_approval_for_assignments?: boolean;
  }
) {
  return apiFetch<SystemSettingsResponse>("/api/settings", identity, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function resetDemoData(identity: RequestIdentity) {
  return apiFetch<{ status: string; scope: string; seeded: Record<string, number> }>(
    "/api/demo/reset",
    { ...identity, scope: "demo" },
    { method: "POST" }
  );
}
