"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Globe,
  RotateCcw,
  Share2,
  ShieldCheck,
  ShieldX,
  UserCheck,
  XCircle,
  Zap,
} from "lucide-react";
import {
  approveExecution,
  generateExecutionBrief,
  rejectExecution,
  undoExecution,
} from "@/lib/api";
import type { ExecutionRecord, MultiChannelBrief } from "@/lib/types";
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
  const [brief, setBrief] = useState<MultiChannelBrief | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);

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

  async function handleUndo() {
    setSubmitting(true);
    try {
      const updated = await undoExecution(
        identity,
        execution.execution_id,
        "Reverted via transaction safety undo control"
      );
      addToast({
        title: "Transaction Undone",
        description: updated.assistant_response,
        variant: "info",
      });
      onUpdated?.(updated);
      await refreshSystemState();
    } catch (err) {
      addToast({
        title: "Undo Failed",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBrief() {
    setLoadingBrief(true);
    try {
      const res = await generateExecutionBrief(identity, execution.execution_id);
      setBrief(res);
    } catch (err) {
      addToast({
        title: "Brief Generation Failed",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    } finally {
      setLoadingBrief(false);
    }
  }

  return (
    <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg p-5 space-y-5 shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tech text-xs font-medium text-[var(--brand-primary)] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
              {execution.execution_id}
            </span>
            <StatusBadge status={execution.undone ? "Undone" : execution.status} />
            <span className="inline-flex items-center gap-1 font-mono-tech text-[11px] text-[var(--ink-secondary)] border border-[var(--border-hairline)] px-2 py-0.5 rounded">
              <Globe className="w-3 h-3 text-[var(--brand-primary)]" />
              {execution.detected_language || "en-IN"}
            </span>
            {execution.latency_ms > 0 && (
              <span className="inline-flex items-center gap-1 font-mono-tech text-[11px] text-[#059669] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                <Zap className="w-3 h-3" />
                {execution.latency_ms} ms
              </span>
            )}
            <span className="font-mono-tech text-[11px] text-[var(--ink-secondary)] border border-[var(--border-hairline)] px-2 py-0.5 rounded">
              {execution.ai_mode}
            </span>
          </div>
          <p className="text-sm font-medium text-[var(--ink-primary)]">
            &ldquo;{execution.transcript}&rdquo;
          </p>
        </div>
        <div className="text-right text-xs text-[var(--ink-secondary)] space-y-1">
          <p>
            Agent:{" "}
            <span className="font-semibold text-[var(--brand-primary)] uppercase">
              {execution.selected_agent}
            </span>
          </p>
          <p className="font-mono-tech">
            Conf: {Math.round((execution.asr_confidence ?? 1) * 100)}%
          </p>
          <p className="font-mono-tech text-[11px]">
            {new Date(execution.created_at).toLocaleTimeString()}
          </p>
        </div>
      </div>

      {/* Transaction Safety Actions: Undo & Multi-Channel Brief */}
      {(execution.status === "Succeeded" || execution.created_incident_id) && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--surface-subtle)]/70 border border-[var(--border-hairline)] rounded-md px-3.5 py-2">
          <span className="text-[11px] font-mono-tech text-[var(--ink-secondary)]">
            TRANSACTION CONTROLS · READ-BACK &amp; MULTI-CHANNEL DISPATCH
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loadingBrief}
              onClick={handleBrief}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[var(--border-hairline)] bg-white text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
              {loadingBrief ? "Generating..." : "Multi-Language Brief"}
            </button>
            {!execution.undone && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleUndo}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-red-200 bg-red-50 text-xs font-medium text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Undo Transaction
              </button>
            )}
          </div>
        </div>
      )}

      {/* Multi-Channel Brief Cards (Bonus Extension) */}
      {brief && brief.execution_id === execution.execution_id && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 bg-gradient-hero border border-[var(--border-hairline)] rounded-lg p-3 text-xs">
          <div className="bg-white/90 border border-[var(--border-hairline)] rounded p-2.5 space-y-1">
            <span className="font-mono-tech text-[10px] uppercase text-blue-700 font-semibold">
              Executive HSE (English)
            </span>
            <p className="text-[var(--ink-primary)] leading-relaxed">
              {brief.executive_brief_en}
            </p>
          </div>
          <div className="bg-white/90 border border-[var(--border-hairline)] rounded p-2.5 space-y-1">
            <span className="font-mono-tech text-[10px] uppercase text-[#F06838] font-semibold">
              Field Technician (Hinglish)
            </span>
            <p className="text-[var(--ink-primary)] leading-relaxed">
              {brief.field_dispatch_hinglish}
            </p>
          </div>
          <div className="bg-white/90 border border-[var(--border-hairline)] rounded p-2.5 space-y-1">
            <span className="font-mono-tech text-[10px] uppercase text-emerald-700 font-semibold">
              Radio / WhatsApp Alert
            </span>
            <p className="font-mono-tech text-[11px] text-[var(--ink-primary)] leading-relaxed">
              {brief.radio_alert}
            </p>
          </div>
        </div>
      )}

      {/* Human Approval Gate */}
      {execution.status === "Awaiting Approval" && (
        <div className="border border-amber-300 bg-amber-50/70 rounded-lg p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <UserCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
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
                className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[var(--border-hairline)] rounded px-3 py-2 text-xs"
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
              className="flex-1 min-w-[200px] bg-white border border-[var(--border-hairline)] rounded px-3 py-1.5 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none focus:border-[var(--brand-primary)]"
            />
            <button
              type="button"
              disabled={!canApprove || submitting}
              onClick={handleApprove}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-medium bg-[#059669] text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {submitting ? "Executing..." : "Approve & Execute"}
            </button>
            <button
              type="button"
              disabled={!canApprove || submitting}
              onClick={handleReject}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-medium bg-white border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
            >
              <ShieldX className="w-3.5 h-3.5" />
              Reject
            </button>
          </div>
          {!canApprove && (
            <p className="text-[11px] text-red-700">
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
              ? "bg-red-50 border-red-200 text-red-700"
              : "bg-emerald-50 border-emerald-200 text-[var(--ink-primary)]"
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
