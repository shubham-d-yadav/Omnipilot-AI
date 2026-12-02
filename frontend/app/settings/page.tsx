"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Database,
  Mic,
  RotateCcw,
  Shield,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  fetchSettings,
  resetDemoData,
  updateSettings,
} from "@/lib/api";
import type { SystemSettingsResponse, UserRole } from "@/lib/types";

export default function SettingsPage() {
  const { identity, setRole, setScope, addToast, refreshSystemState } = useApp();
  const [cfg, setCfg] = useState<SystemSettingsResponse | null>(null);
  const [micPermission, setMicPermission] = useState<string>("unknown");
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetchSettings(identity);
        if (active) setCfg(res);
      } catch (err) {
        if (active) {
          addToast({
            title: "Failed to load settings",
            description: err instanceof Error ? err.message : "Error",
            variant: "error",
          });
        }
      }
    })();
    if (typeof navigator !== "undefined" && navigator.permissions) {
      navigator.permissions
        .query({ name: "microphone" as PermissionName })
        .then((res) => {
          if (active) setMicPermission(res.state);
        })
        .catch(() => {
          if (active) setMicPermission("prompt");
        });
    }
    return () => {
      active = false;
    };
  }, [identity, addToast]);

  const togglePolicy = async (
    field:
      | "require_approval_for_critical"
      | "require_approval_for_notifications"
      | "require_approval_for_assignments",
    nextVal: boolean
  ) => {
    setSavingPolicy(true);
    try {
      const updated = await updateSettings(identity, { [field]: nextVal });
      setCfg(updated);
      addToast({
        title: "Approval Policy Updated",
        variant: "success",
      });
    } catch (err) {
      addToast({
        title: "Policy Update Denied",
        description: err instanceof Error ? err.message : "Requires supervisor/admin role",
        variant: "error",
      });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleResetDemo = async () => {
    setResetting(true);
    try {
      const res = await resetDemoData(identity);
      setScope("demo");
      setConfirmResetOpen(false);
      addToast({
        title: "Demo Dataset Reset",
        description: `Seeded ${res.seeded.incidents} incidents and ${res.seeded.tasks} tasks in isolated demo workspace.`,
        variant: "success",
      });
      await refreshSystemState();
    } catch (err) {
      addToast({
        title: "Reset Failed",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Organisation & Auth Profile */}
        <div className="card-gradient border border-slate-200/90 rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-3 border-b border-slate-200/80 pb-4">
            <Shield className="w-5 h-5 text-[#2563EB]" />
            <h2 className="type-card-title text-[#0F172A]">
              Organisation &amp; Demo RBAC Profile
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-4 text-[16px]">
            <div>
              <span className="text-[14px] text-[#64748B] block">Organisation</span>
              <span className="font-medium text-[#0F172A]">
                {cfg?.organisation_name || "Apex Infrastructure & Logistics"}
              </span>
            </div>
            <div>
              <span className="text-[14px] text-[#64748B] block">Org ID</span>
              <span className="text-[#2563EB] font-medium">
                {identity.orgId}
              </span>
            </div>
            <div>
              <span className="text-[14px] text-[#64748B] block">Active User</span>
              <span className="font-medium text-[#0F172A]">{identity.userName}</span>
            </div>
            <div>
              <span className="text-[14px] text-[#64748B] block">Auth Mode</span>
              <span className="text-[#D97706] font-medium">
                {cfg?.auth_mode || "demo"} (demo RBAC)
              </span>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200/80">
            <label className="block text-[16px] font-medium text-[#0F172A] mb-2">
              Active Role &amp; Permissions
            </label>
            <select
              value={identity.userRole}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full max-w-md bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-[16px] text-[#0F172A] cursor-pointer shadow-2xs"
            >
              <option value="supervisor">supervisor (can approve &amp; edit)</option>
              <option value="admin">admin (full governance control)</option>
              <option value="operator">operator (can report, cannot approve)</option>
              <option value="auditor">auditor (read-only verification)</option>
            </select>
          </div>
        </div>

        {/* AI, Database & Service Connection Status */}
        <div className="card-gradient border border-slate-200/90 rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-3 border-b border-slate-200/80 pb-4">
            <Database className="w-5 h-5 text-[#2563EB]" />
            <h2 className="type-card-title text-[#0F172A]">
              Provider &amp; Infrastructure Status
            </h2>
          </div>

          <div className="space-y-3 text-[15px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-200/80 bg-white/90 rounded-xl px-4 py-3">
              <span className="flex items-center gap-2 font-medium text-[#0F172A]">
                <Sparkles className="w-4 h-4 text-[#2563EB]" />
                Gemini API &amp; ADK
              </span>
              {cfg?.gemini_connected ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                  <CheckCircle2 className="w-4 h-4" /> Connected ({cfg.gemini_model})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                  <XCircle className="w-4 h-4" /> Key Unset (Offline Rule Fallback)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-200/80 bg-white/90 rounded-xl px-4 py-3">
              <span className="flex items-center gap-2 font-medium text-[#0F172A]">
                <Mic className="w-4 h-4 text-[#2563EB]" />
                Gemini Live Bidirectional Voice
              </span>
              <span className="text-[#475569]">
                {cfg?.gemini_live_supported
                  ? `Ready (${cfg.gemini_live_model})`
                  : "Fallback Mode Active"}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-200/80 bg-white/90 rounded-xl px-4 py-3">
              <span className="font-medium text-[#0F172A]">Database Persistence</span>
              <span className="text-[#2563EB] font-medium">
                {cfg?.database_mode || "loading..."}{" "}
                {cfg?.firestore_connected ? "(Cloud Firestore)" : "(Local SQLite)"}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-200/80 bg-white/90 rounded-xl px-4 py-3">
              <span className="font-medium text-[#0F172A]">Notification Provider</span>
              <span className="text-[#475569]">
                {cfg?.notification_provider || "simulated_no_provider"}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-200/80 bg-white/90 rounded-xl px-4 py-3">
              <span className="font-medium text-[#0F172A]">Browser Microphone Permission</span>
              <span className="text-[#2563EB] font-medium capitalize">{micPermission}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Human-in-the-Loop Approval Policy */}
      <div className="card-gradient border border-slate-200/90 rounded-2xl p-6 space-y-5">
        <div className="border-b border-slate-200/80 pb-4">
          <h2 className="type-card-title text-[#0F172A]">
            Human Approval &amp; Execution Policy
          </h2>
          <p className="type-body mt-1">
            Controls when AI agent plans pause for Supervisor/Admin confirmation before writing records.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              key: "require_approval_for_critical" as const,
              title: "Critical Incident Approval",
              desc: "Require confirmation before creating Critical safety incidents.",
              val: cfg?.require_approval_for_critical ?? true,
            },
            {
              key: "require_approval_for_assignments" as const,
              title: "Personnel Assignment Approval",
              desc: "Require confirmation before assigning corrective tasks to field staff.",
              val: cfg?.require_approval_for_assignments ?? true,
            },
            {
              key: "require_approval_for_notifications" as const,
              title: "Manager Escalation Approval",
              desc: "Require confirmation before dispatching escalations or alerts.",
              val: cfg?.require_approval_for_notifications ?? true,
            },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-start justify-between gap-3 border border-slate-200/90 bg-gradient-to-br from-white to-[#F4F7FF] rounded-xl p-4 cursor-pointer hover:border-indigo-300 transition-colors"
            >
              <div>
                <p className="text-[18px] font-medium text-[#0F172A]">{item.title}</p>
                <p className="text-[15px] text-[#475569] mt-1 leading-relaxed">{item.desc}</p>
              </div>
              <input
                type="checkbox"
                disabled={savingPolicy}
                checked={item.val}
                onChange={(e) => togglePolicy(item.key, e.target.checked)}
                className="mt-1 accent-[#EA580C] w-5 h-5 cursor-pointer shrink-0"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Demo Mode Dataset Controls */}
      <div className="bg-gradient-hero border border-indigo-200/70 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="type-card-title text-[#0F172A]">
            Demo Sandbox Dataset
          </h2>
          <p className="type-body mt-1">
            Seeds realistic construction-site and RouteSync records strictly inside the isolated{" "}
            <strong className="text-[#0F172A] font-medium">demo</strong> workspace without touching{" "}
            <strong className="text-[#0F172A] font-medium">live</strong> records.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmResetOpen(true)}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50 text-amber-900 text-[16px] font-medium hover:from-amber-100 hover:to-orange-100 cursor-pointer shadow-2xs"
        >
          <RotateCcw className="w-4 h-4 text-amber-700" />
          Reset &amp; Seed Demo Data
        </button>
      </div>

      {confirmResetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="card-gradient border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="type-card-title text-[#0F172A]">
              Confirm Demo Dataset Reset
            </h3>
            <p className="type-body">
              This will clear existing records in the demo scope and re-seed 4 sample incidents, 3 tasks, and baseline audit logs. Your live records will not be touched.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-[16px] font-medium text-[#0F172A] hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetDemo}
                className="px-5 py-2.5 rounded-xl bg-gradient-action text-white text-[16px] font-medium shadow-xs cursor-pointer"
              >
                {resetting ? "Resetting..." : "Confirm Reset"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
