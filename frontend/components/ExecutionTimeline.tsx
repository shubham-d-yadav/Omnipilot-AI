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
    <div className="card-gradient border border-slate-200/90 rounded-2xl p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 pb-4">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[14px] font-medium text-[#1D4ED8] bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-full">
              {execution.execution_id}
            </span>
            <StatusBadge status={execution.undone ? "Undone" : execution.status} />
            <span className="inline-flex items-center gap-1 text-[13px] text-[#475569] bg-white border border-slate-200 px-2.5 py-0.5 rounded-full">
              <Globe className="w-3.5 h-3.5 text-[#2563EB]" />
              {execution.detected_language || "en-IN"}
            </span>
            {execution.latency_ms > 0 && (
              <span className="inline-flex items-center gap-1 text-[13px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                <Zap className="w-3.5 h-3.5" />
                {execution.latency_ms} ms
              </span>
            )}
            <span className="text-[13px] text-[#475569] bg-white border border-slate-200 px-2.5 py-0.5 rounded-full">
              {execution.ai_mode}
            </span>
          </div>
          <p className="text-[18px] leading-[1.6] font-normal text-[#0F172A]">
            &ldquo;{execution.transcript}&rdquo;
          </p>
        </div>
        <div className="text-right text-[14px] text-[#475569] space-y-1">
          <p>
            Agent:{" "}
            <span className="font-medium text-[#2563EB] capitalize">
              {execution.selected_agent}
            </span>
          </p>
          <p>Conf: {Math.round((execution.asr_confidence ?? 1) * 100)}%</p>
          <p>{new Date(execution.created_at).toLocaleTimeString()}</p>
        </div>
      </div>

      {(execution.status === "Succeeded" || execution.created_incident_id) && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-[#F4F7FF] to-[#FFF6F1] border border-slate-200/80 rounded-xl px-4 py-3">
          <span className="text-[15px] text-[#475569]">
            Transaction safety &amp; multi-channel dispatch
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingBrief}
              onClick={handleBrief}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-slate-200 bg-white text-[16px] font-medium text-[#0F172A] hover:bg-slate-50 cursor-pointer shadow-2xs"
            >
              <Share2 className="w-4 h-4 text-[#2563EB]" />
              {loadingBrief ? "Generating..." : "Multi-Language Brief"}
            </button>
            {!execution.undone && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleUndo}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-red-200 bg-red-50 text-[16px] font-medium text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Undo Transaction
              </button>
            )}
          </div>
        </div>
      )}

      {brief && brief.execution_id === execution.execution_id && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-gradient-hero border border-indigo-200/70 rounded-xl p-4">
          <div className="bg-white/95 border border-slate-200/90 rounded-xl p-3.5 space-y-1.5">
            <span className="text-[13px] font-medium text-[#2563EB] block">
              Executive HSE (English)
            </span>
            <p className="text-[15px] text-[#475569] leading-relaxed">
              {brief.executive_brief_en}
            </p>
          </div>
          <div className="bg-white/95 border border-slate-200/90 rounded-xl p-3.5 space-y-1.5">
            <span className="text-[13px] font-medium text-[#EA580C] block">
              Field Technician (Hinglish)
            </span>
            <p className="text-[15px] text-[#475569] leading-relaxed">
              {brief.field_dispatch_hinglish}
            </p>
          </div>
          <div className="bg-white/95 border border-slate-200/90 rounded-xl p-3.5 space-y-1.5">
            <span className="text-[13px] font-medium text-emerald-700 block">
              Radio / WhatsApp Alert
            </span>
            <p className="text-[15px] text-[#475569] leading-relaxed">
              {brief.radio_alert}
            </p>
          </div>
        </div>
      )}

      {execution.status === "Awaiting Approval" && (
        <div className="border border-amber-200 bg-gradient-to-br from-amber-50/90 to-orange-50/80 rounded-xl p-5 space-y-3">
          <div className="flex items-start gap-3">
            <UserCheck className="w-5 h-5 text-amber-700 shrink-0 mt-1" />
            <div>
              <h4 className="text-[20px] font-medium text-[#0F172A]">
                Human-in-the-Loop Approval Required
              </h4>
              <p className="text-[16px] text-[#475569] mt-0.5">
                Policy requires Supervisor or Admin authorization before committing
                records or sending alerts.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {execution.plan.map((action, idx) => (
              <div
                key={`${action.action_type}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 bg-white border border-amber-200/70 rounded-xl px-3.5 py-2.5 text-[15px]"
              >
                <div>
                  <span className="text-[13px] text-[#2563EB] mr-2 font-medium">
                    {action.action_type}
                  </span>
                  <span className="font-medium text-[#0F172A]">{action.summary}</span>
                </div>
                {action.target_person_name && (
                  <span className="text-[#475569] shrink-0">
                    Owner:{" "}
                    <strong className="text-[#0F172A]">{action.target_person_name}</strong>
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional approval or rejection note..."
              className="flex-1 min-w-[200px] bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-[16px] text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
            />
            <button
              type="button"
              disabled={!canApprove || submitting}
              onClick={handleApprove}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[16px] font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              {submitting ? "Executing..." : "Approve & Execute"}
            </button>
            <button
              type="button"
              disabled={!canApprove || submitting}
              onClick={handleReject}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[16px] font-medium bg-white border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
            >
              <ShieldX className="w-4 h-4" />
              Reject
            </button>
          </div>
          {!canApprove && (
            <p className="text-[14px] text-red-700">
              Current role ({identity.userRole}) cannot approve actions. Switch to Supervisor or Admin in the top bar.
            </p>
          )}
        </div>
      )}

      <div>
        <h4 className="type-card-title mb-3">Verified Execution Timeline</h4>
        <div className="space-y-3">
          {execution.timeline.map((step, i) => {
            const isFailed = step.status === "failed";
            const isWaiting = step.status === "awaiting_approval";
            const isDone = step.status === "completed";
            return (
              <div key={`${step.stage}-${i}`} className="flex items-start gap-3">
                <div className="flex flex-col items-center">
                  {isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-1" />
                  ) : isFailed ? (
                    <XCircle className="w-4 h-4 text-red-600 mt-1" />
                  ) : isWaiting ? (
                    <AlertCircle className="w-4 h-4 text-amber-600 mt-1" />
                  ) : (
                    <Clock className="w-4 h-4 text-[#2563EB] mt-1" />
                  )}
                  {i < execution.timeline.length - 1 && (
                    <div className="w-px h-5 bg-slate-200 mt-1" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[16px] font-medium text-[#0F172A]">
                      {step.label}
                    </span>
                    <span className="text-[14px] text-[#64748B]">
                      {step.agent} · {new Date(step.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  {step.detail && (
                    <p className="text-[15px] text-[#475569] mt-0.5 break-words">
                      {step.detail}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {(execution.verification_summary || execution.error_message) && (
        <div
          className={`rounded-xl border px-4 py-3 text-[15px] ${
            execution.error_message
              ? "bg-red-50 border-red-200 text-red-800"
              : "bg-gradient-to-r from-emerald-50 to-teal-50/70 border-emerald-200 text-[#0F172A]"
          }`}
        >
          <p className="font-medium">
            {execution.error_message
              ? `Failure at ${execution.error_stage || "execution"}`
              : "Backend Verification Result"}
          </p>
          <p className="mt-1 text-[14px] text-[#475569]">
            {execution.error_message || execution.verification_summary}
          </p>
        </div>
      )}
    </div>
  );
}
