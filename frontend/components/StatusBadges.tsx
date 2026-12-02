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
    Medium: "bg-amber-50 text-amber-800 border-amber-200",
    Low: "bg-slate-100 text-slate-700 border-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[13px] font-medium rounded-full border ${styles[severity]}`}
    >
      {severity === "Critical" && <AlertOctagon className="w-3.5 h-3.5" />}
      {severity === "High" && <AlertTriangle className="w-3.5 h-3.5" />}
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
    Assigned: "bg-sky-50 text-sky-700 border-sky-200",
    "In Progress": "bg-indigo-50 text-indigo-700 border-indigo-200",
    Running: "bg-sky-50 text-sky-700 border-sky-200",
    "Awaiting Approval": "bg-amber-50 text-amber-800 border-amber-200",
    Pending: "bg-slate-100 text-slate-700 border-slate-200",
    Reported: "bg-slate-100 text-slate-700 border-slate-200",
    Rejected: "bg-red-50 text-red-700 border-red-200",
    Undone: "bg-slate-100 text-slate-600 border-slate-200",
    Failed: "bg-red-50 text-red-700 border-red-200",
    Cancelled: "bg-slate-100 text-slate-500 border-slate-200",
  };
  const cls = map[status] || "bg-slate-100 text-slate-700 border-slate-200";
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-[13px] font-medium rounded-full border ${cls}`}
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
      <span className="inline-flex items-center gap-1 text-[13px] font-medium text-emerald-700">
        <ShieldCheck className="w-3.5 h-3.5" />
        Verified
      </span>
    );
  }
  if (status === "Failed") {
    return (
      <span className="inline-flex items-center gap-1 text-[13px] font-medium text-red-700">
        <XCircle className="w-3.5 h-3.5" />
        Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[13px] font-medium text-slate-600">
      <Clock className="w-3.5 h-3.5" />
      Unverified
    </span>
  );
}

export function AgentStatusBadge({ status }: { status: AgentStatus }) {
  const styles: Record<AgentStatus, { dot: string; text: string }> = {
    Active: {
      dot: "bg-emerald-500",
      text: "text-emerald-700 bg-emerald-50 border-emerald-200",
    },
    Idle: {
      dot: "bg-slate-400",
      text: "text-slate-600 bg-slate-100 border-slate-200",
    },
    Processing: {
      dot: "bg-orange-500 animate-pulse",
      text: "text-orange-700 bg-orange-50 border-orange-200",
    },
    Failed: {
      dot: "bg-red-500",
      text: "text-red-700 bg-red-50 border-red-200",
    },
    Offline: {
      dot: "bg-slate-400",
      text: "text-slate-500 bg-slate-100 border-slate-200",
    },
    Planned: {
      dot: "bg-indigo-300",
      text: "text-indigo-700 bg-indigo-50/80 border-indigo-200/80",
    },
  };
  const cfg = styles[status] || styles.Idle;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[13px] font-medium rounded-full border ${cfg.text}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      {status}
    </span>
  );
}

export function DeliveryBadge({ status }: { status: string }) {
  if (status === "delivered") {
    return (
      <span className="inline-flex items-center gap-1 text-[14px] font-medium text-emerald-700">
        <CheckCircle2 className="w-4 h-4" />
        Delivered
      </span>
    );
  }
  if (status === "simulated_no_provider") {
    return (
      <span className="inline-flex items-center gap-1 text-[14px] font-medium text-amber-700">
        <ShieldAlert className="w-4 h-4" />
        Simulated (No Webhook)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[14px] font-medium text-red-700">
      <XCircle className="w-4 h-4" />
      {status}
    </span>
  );
}
