export type WorkspaceScope = "live" | "demo";
export type UserRole = "operator" | "supervisor" | "admin" | "auditor";
export type Severity = "Low" | "Medium" | "High" | "Critical";
export type IncidentStatus =
  | "Reported"
  | "Awaiting Approval"
  | "Assigned"
  | "In Progress"
  | "Resolved"
  | "Verified"
  | "Rejected";
export type TaskStatus =
  | "Pending"
  | "Awaiting Approval"
  | "Assigned"
  | "In Progress"
  | "Completed"
  | "Verified"
  | "Cancelled";
export type ExecutionStatus =
  | "Pending"
  | "Awaiting Approval"
  | "Running"
  | "Succeeded"
  | "Failed"
  | "Partially Completed"
  | "Rejected";
export type AgentStatus = "Active" | "Idle" | "Processing" | "Failed" | "Offline" | "Planned";

export interface IncidentRecord {
  incident_id: string;
  org_id: string;
  scope: WorkspaceScope;
  title: string;
  description: string;
  location: string;
  building_block: string;
  floor: string;
  hazard_category: string;
  severity: Severity;
  reported_by: string;
  assigned_person_id: string | null;
  assigned_person: string | null;
  assigned_department: string;
  assigned_agent: string;
  created_at: string;
  updated_at: string;
  status: IncidentStatus;
  corrective_action: string;
  verification_status: "Unverified" | "Verified" | "Failed";
  verification_notes: string;
  shipment_id: string | null;
  execution_id: string | null;
}

export interface TaskRecord {
  task_id: string;
  org_id: string;
  scope: WorkspaceScope;
  incident_id: string | null;
  title: string;
  description: string;
  priority: Severity;
  assigned_person_id: string | null;
  assigned_person: string | null;
  assigned_department: string;
  assigned_agent: string;
  due_by: string | null;
  status: TaskStatus;
  verification_status: "Unverified" | "Verified" | "Failed";
  execution_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExecutionTimelineEvent {
  stage: string;
  label: string;
  status: "completed" | "active" | "awaiting_approval" | "failed" | "skipped";
  timestamp: string;
  detail: string;
  agent: string;
}

export interface PlannedAction {
  action_type: string;
  summary: string;
  target_agent: string;
  target_person_id: string | null;
  target_person_name: string | null;
  target_department: string | null;
  requires_approval: boolean;
  payload: Record<string, unknown>;
}

export interface ExecutionRecord {
  execution_id: string;
  org_id: string;
  scope: WorkspaceScope;
  voice_session_id: string | null;
  user_id: string;
  user_name: string;
  transcript: string;
  detected_language: string;
  asr_confidence: number;
  noise_level_db: number | null;
  latency_ms: number;
  intent: string;
  category: string;
  urgency: Severity;
  selected_agent: string;
  missing_fields: string[];
  clarification_question: string | null;
  plan: PlannedAction[];
  requires_approval: boolean;
  approval_status: string;
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  undone: boolean;
  undone_by: string | null;
  undone_at: string | null;
  correction_of_execution_id: string | null;
  status: ExecutionStatus;
  timeline: ExecutionTimelineEvent[];
  created_incident_id: string | null;
  created_task_ids: string[];
  notification_ids: string[];
  verified: boolean;
  verification_summary: string;
  assistant_response: string;
  ai_mode: string;
  error_stage: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface MultiChannelBrief {
  execution_id: string;
  executive_brief_en: string;
  field_dispatch_hinglish: string;
  radio_alert: string;
  generated_at: string;
}

export interface VoiceProcessResponse {
  execution: ExecutionRecord;
  needs_clarification: boolean;
  clarification_question: string | null;
  needs_approval: boolean;
  spoken_response: string;
  ai_mode: string;
}

export interface AgentInfo {
  agent_key: string;
  name: string;
  domain: string;
  description: string;
  status: AgentStatus;
  implemented: boolean;
  capabilities: string[];
  executions_total: number;
  executions_succeeded: number;
  executions_failed: number;
  last_active_at: string | null;
}

export interface PersonnelRecord {
  person_id: string;
  org_id: string;
  name: string;
  role: string;
  specialty: string;
  department: string;
  shift: string;
  available: boolean;
  contact_channel: string;
}

export interface ActivityLogRecord {
  event_id: string;
  org_id: string;
  scope: WorkspaceScope;
  timestamp: string;
  user_id: string;
  user_name: string;
  agent: string;
  action: string;
  incident_id: string | null;
  task_id: string | null;
  execution_id: string | null;
  voice_session_id: string | null;
  status: string;
  result: string;
  error_details: string | null;
  metadata: Record<string, unknown>;
}

export interface NotificationRecord {
  notification_id: string;
  incident_id: string | null;
  execution_id: string | null;
  recipient_name: string;
  recipient_role: string;
  channel: string;
  message: string;
  delivery_status: "delivered" | "pending" | "simulated_no_provider" | "failed";
  provider_note: string;
  created_at: string;
}

export interface AnalyticsOverview {
  total_incidents: number;
  open_incidents: number;
  critical_incidents: number;
  active_tasks: number;
  completed_tasks: number;
  agent_execution_success_rate: number;
  total_executions: number;
  pending_approvals: number;
  transactions_completed: number;
  avg_latency_ms: number;
  automation_rate_pct: number;
  estimated_minutes_saved: number;
  exceptions_caught: number;
  languages_detected: string[];
  incidents_by_severity: Record<string, number>;
  incidents_by_status: Record<string, number>;
  incident_trends: Array<{ date: string; total: number; critical: number }>;
  agent_execution_stats: Array<{
    agent: string;
    total: number;
    succeeded: number;
    failed: number;
    awaiting: number;
  }>;
  task_completion_trends: Array<{ date: string; completed: number; active: number }>;
}

export interface SystemSettingsResponse {
  organisation_id: string;
  organisation_name: string;
  user_id: string;
  user_name: string;
  user_role: string;
  auth_mode: string;
  workspace_scope: WorkspaceScope;
  ai_provider: string;
  gemini_connected: boolean;
  gemini_model: string;
  gemini_live_model: string;
  gemini_live_supported: boolean;
  database_mode: string;
  firestore_connected: boolean;
  backend_health: string;
  notification_provider: string;
  require_approval_for_critical: boolean;
  require_approval_for_notifications: boolean;
  require_approval_for_assignments: boolean;
  agents: AgentInfo[];
}

export interface HealthResponse {
  status: string;
  service: string;
  timestamp: string;
  database: {
    connected: boolean;
    mode: string;
    detail: string;
  };
  ai: {
    gemini_configured: boolean;
    model: string;
    live_model: string;
    live_api_available: boolean;
    adk_enabled: boolean;
    mode: string;
  };
  notifications: {
    provider: string;
  };
  auth_mode: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}
