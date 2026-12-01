"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  ShieldX,
  UserCheck,
  XCircle,
} from "lucide-react";
import { approveExecution, rejectExecution } from "@/lib/api";
import type { ExecutionRecord } from "@/lib/types";
import { useApp } from "@/context/AppContext";
import { StatusBadge } from "./StatusBadges";

export function ExecutionTimeline({
  execution,
  onUpdated,
}: {
  execution: ExecutionRecord;
  onUpdated?: (updated: ExecutionRecord) => void;
}) {
  const { identity, addToast, refreshSystemState } = useApp();
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const canApprove =
    identity.userRole === "supervisor" || identity.userRole === "admin";

  async function handleApprove() {
    setSubmitting(true);
    try {
      const updated = await approveExecution(
        identity,
        execution.execution_id,
        reason || "Approved from operations console"
      );
      addToast({
        title: "Execution Approved & Verified",
        description: updated.assistant_response,
        variant: "success",
      });
      onUpdated?.(updated);
      await refreshSystemState();
    } catch (err) {
      addToast({
        title: "Approval Failed",
        description: err instanceof Error ? err.message : "Authorization error",
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReject() {
    setSubmitting(true);
    try {
      const updated = await rejectExecution(
        identity,
        execution.execution_id,
        reason || "Rejected by reviewer"
      );
      addToast({
        title: "Execution Rejected",
        description: `Execution ${execution.execution_id} halted cleanly.`,
        variant: "info",
      });
      onUpdated?.(updated);
      await refreshSystemState();
    } catch (err) {
      addToast({
        title: "Rejection Failed",
        description: err instanceof Error ? err.message : "Error rejecting execution",
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg p-5 space-y-5 shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tech text-xs font-medium text-[var(--brand-primary)] bg-sky-500/10 border border-sky-500/20 px-2 py-0.5 rounded">
              {execution.execution_id}
            </span>
            <StatusBadge status={execution.status} />
            <span className="font-mono-tech text-[11px] text-[var(--ink-secondary)] border border-[var(--border-hairline)] px-2 py-0.5 rounded">
              {execution.ai_mode}
            </span>
          </div>
          <p className="text-sm font-medium text-[var(--ink-primary)] mt-2.5">
            &ldquo;{execution.transcript}&rdquo;
          </p>
        </div>
        <div className="text-right text-xs text-[var(--ink-secondary)]">
          <p>
            Agent:{" "}
            <span className="font-semibold text-[var(--brand-primary)] uppercase">
              {execution.selected_agent}
            </span>
          </p>
          <p className="font-mono-tech mt-0.5">
            {new Date(execution.created_at).toLocaleTimeString()}
          </p>
        </div>
      </div>

      {/* Human Approval Gate */}
      {execution.status === "Awaiting Approval" && (
        <div className="border border-amber-500/35 bg-amber-500/10 rounded-lg p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <UserCheck className="w-5 h-5 text-[var(--status-warning)] shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                Human-in-the-Loop Approval Required
              </h4>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                Policy requires Supervisor or Admin authorization before committing
                records or sending alerts.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            {execution.plan.map((action, idx) => (
              <div
                key={`${action.action_type}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-mono-tech uppercase text-[10px] text-[var(--brand-primary)] mr-2">
                    {action.action_type}
                  </span>
                  <span className="font-medium text-[var(--ink-primary)]">
                    {action.summary}
                  </span>
                </div>
                {action.target_person_name && (
                  <span className="text-[var(--ink-secondary)] shrink-0">
                    Owner:{" "}
                    <strong className="text-[var(--ink-primary)]">
                      {action.target_person_name}
                    </strong>
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional approval or rejection note..."
              className="flex-1 min-w-[200px] bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded px-3 py-1.5 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none focus:border-[var(--brand-primary)]"
            />
            <button
              type="button"
              disabled={!canApprove || submitting}
              onClick={handleApprove}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-medium bg-[var(--status-success)] text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {submitting ? "Executing..." : "Approve & Execute"}
            </button>
            <button
              type="button"
              disabled={!canApprove || submitting}
              onClick={handleReject}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-medium bg-[var(--surface-card)] border border-red-500/40 text-[var(--status-critical)] hover:bg-red-500/10 disabled:opacity-50 cursor-pointer"
            >
              <ShieldX className="w-3.5 h-3.5" />
              Reject
            </button>
          </div>
          {!canApprove && (
            <p className="text-[11px] text-[var(--status-critical)]">
              Current role ({identity.userRole}) cannot approve actions. Switch to Supervisor or Admin in the top bar.
            </p>
          )}
        </div>
      )}

      {/* Actual Execution Steps */}
      <div>
        <h4 className="text-[11px] font-mono-tech font-semibold uppercase tracking-wider text-[var(--ink-secondary)] mb-3">
          Verified Execution Timeline
        </h4>
        <div className="space-y-3">
          {execution.timeline.map((step, i) => {
            const isFailed = step.status === "failed";
            const isWaiting = step.status === "awaiting_approval";
            const isDone = step.status === "completed";
            return (
              <div key={`${step.stage}-${i}`} className="flex items-start gap-3">
                <div className="flex flex-col items-center">
                  {isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-[var(--status-success)] mt-0.5" />
                  ) : isFailed ? (
                    <XCircle className="w-4 h-4 text-[var(--status-critical)] mt-0.5" />
                  ) : isWaiting ? (
                    <AlertCircle className="w-4 h-4 text-[var(--status-warning)] mt-0.5" />
                  ) : (
                    <Clock className="w-4 h-4 text-[var(--brand-primary)] mt-0.5" />
                  )}
                  {i < execution.timeline.length - 1 && (
                    <div className="w-px h-5 bg-[var(--border-hairline)] mt-1" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--ink-primary)]">
                      {step.label}
                    </span>
                    <span className="font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                      {step.agent} · {new Date(step.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  {step.detail && (
                    <p className="text-xs text-[var(--ink-secondary)] mt-0.5 break-words">
                      {step.detail}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Verification & Outcome Summary */}
      {(execution.verification_summary || execution.error_message) && (
        <div
          className={`rounded-md border px-3.5 py-2.5 text-xs ${
            execution.error_message
              ? "bg-red-500/10 border-red-500/30 text-[var(--status-critical)]"
              : "bg-emerald-500/10 border-emerald-500/25 text-[var(--ink-primary)]"
          }`}
        >
          <p className="font-semibold">
            {execution.error_message
              ? `Failure at ${execution.error_stage || "execution"}`
              : "Backend Verification Result"}
          </p>
          <p className="mt-0.5 font-mono-tech text-[11px] text-[var(--ink-secondary)]">
            {execution.error_message || execution.verification_summary}
          </p>
        </div>
      )}
    </div>
  );
}
