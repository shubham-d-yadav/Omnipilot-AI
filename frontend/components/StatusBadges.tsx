"use client";

import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { AgentStatus, IncidentStatus, Severity, TaskStatus } from "@/lib/types";

export function SeverityBadge({ severity }: { severity: Severity }) {
  const styles: Record<Severity, string> = {
    Critical: "bg-red-50 text-red-700 border-red-200",
    High: "bg-orange-50 text-orange-700 border-orange-200",
    Medium: "bg-amber-50 text-amber-700 border-amber-200",
    Low: "bg-slate-100 text-slate-600 border-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium rounded-full border ${styles[severity]}`}
    >
      {severity === "Critical" && <AlertOctagon className="w-3 h-3" />}
      {severity === "High" && <AlertTriangle className="w-3 h-3" />}
      {severity}
    </span>
  );
}

export function StatusBadge({
  status,
}: {
  status: IncidentStatus | TaskStatus | string;
}) {
  const map: Record<string, string> = {
    Verified: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Succeeded: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Assigned: "bg-blue-50 text-blue-700 border-blue-200",
    "In Progress": "bg-indigo-50 text-indigo-700 border-indigo-200",
    Running: "bg-blue-50 text-blue-700 border-blue-200",
    "Awaiting Approval": "bg-amber-50 text-amber-800 border-amber-200",
    Pending: "bg-slate-100 text-slate-600 border-slate-200",
    Reported: "bg-slate-100 text-slate-600 border-slate-200",
    Rejected: "bg-red-50 text-red-700 border-red-200",
    Undone: "bg-slate-100 text-slate-700 border-slate-300",
    Failed: "bg-red-50 text-red-700 border-red-200",
    Cancelled: "bg-slate-100 text-slate-500 border-slate-200",
  };
  const cls =
    map[status] ||
    "bg-slate-100 text-slate-600 border-slate-200";
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-full border ${cls}`}
    >
      {status}
    </span>
  );
}

export function VerificationBadge({
  status,
}: {
  status: "Verified" | "Unverified" | "Failed" | string;
}) {
  if (status === "Verified") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--status-success)]">
        <ShieldCheck className="w-3.5 h-3.5" />
        Verified
      </span>
    );
  }
  if (status === "Failed") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--status-critical)]">
        <XCircle className="w-3.5 h-3.5" />
        Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-secondary)]">
      <Clock className="w-3.5 h-3.5" />
      Unverified
    </span>
  );
}

export function AgentStatusBadge({ status }: { status: AgentStatus }) {
  const styles: Record<AgentStatus, { dot: string; text: string }> = {
    Active: {
      dot: "bg-[var(--status-success)]",
      text: "text-[var(--status-success)] bg-emerald-500/10 border-emerald-500/25",
    },
    Idle: {
      dot: "bg-slate-400",
      text: "text-[var(--ink-secondary)] bg-slate-500/10 border-[var(--border-hairline)]",
    },
    Processing: {
      dot: "bg-[var(--accent-action)] animate-pulse",
      text: "text-[var(--accent-action)] bg-[#F97343]/12 border-[#F97343]/25",
    },
    Failed: {
      dot: "bg-[var(--status-critical)]",
      text: "text-[var(--status-critical)] bg-red-500/10 border-red-500/25",
    },
    Offline: {
      dot: "bg-slate-500",
      text: "text-[var(--ink-muted)] bg-[var(--surface-subtle)] border-[var(--border-hairline)]",
    },
    Planned: {
      dot: "bg-slate-400/50",
      text: "text-[var(--ink-muted)] bg-[var(--surface-subtle)] border-[var(--border-hairline)]",
    },
  };
  const cfg = styles[status] || styles.Idle;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium rounded-full border ${cfg.text}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      {status}
    </span>
  );
}

export function DeliveryBadge({ status }: { status: string }) {
  if (status === "delivered") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--status-success)]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Delivered
      </span>
    );
  }
  if (status === "simulated_no_provider") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--status-warning)]">
        <ShieldAlert className="w-3.5 h-3.5" />
        Simulated (No Webhook)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--status-critical)]">
      <XCircle className="w-3.5 h-3.5" />
      {status}
    </span>
  );
}
