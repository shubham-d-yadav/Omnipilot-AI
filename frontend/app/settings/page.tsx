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
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Organisation & Auth Profile */}
        <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] pb-3">
            <Shield className="w-4 h-4 text-[var(--brand-primary)]" />
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
              Organisation &amp; Demo RBAC Profile
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-[var(--ink-secondary)] block">Organisation</span>
              <span className="font-medium text-[var(--ink-primary)]">
                {cfg?.organisation_name || "Apex Infrastructure & Logistics"}
              </span>
            </div>
            <div>
              <span className="text-[var(--ink-secondary)] block">Org ID</span>
              <span className="font-mono-tech text-[var(--brand-primary)]">
                {identity.orgId}
              </span>
            </div>
            <div>
              <span className="text-[var(--ink-secondary)] block">Active User</span>
              <span className="font-medium text-[var(--ink-primary)]">{identity.userName}</span>
            </div>
            <div>
              <span className="text-[var(--ink-secondary)] block">Auth Mode</span>
              <span className="font-mono-tech text-[var(--status-warning)]">
                {cfg?.auth_mode || "demo"} (clearly labeled demo RBAC)
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--border-hairline)]">
            <label className="block text-xs font-medium text-[var(--ink-primary)] mb-1.5">
              Switch Role (Test Server-Side RBAC Enforcement)
            </label>
            <select
              value={identity.userRole}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full sm:w-80 bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-3 py-1.5 text-xs font-mono-tech"
            >
              <option value="supervisor">supervisor (can approve &amp; edit)</option>
              <option value="admin">admin (full governance control)</option>
              <option value="operator">operator (can report, cannot approve)</option>
              <option value="auditor">auditor (read-only verification)</option>
            </select>
          </div>
        </div>

        {/* AI, Database & Service Connection Status */}
        <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] pb-3">
            <Database className="w-4 h-4 text-[var(--brand-primary)]" />
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
              Provider &amp; Infrastructure Status
            </h2>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between border border-[var(--border-hairline)] rounded px-3 py-2">
              <span className="flex items-center gap-2 font-medium">
                <Sparkles className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                Gemini API &amp; ADK
              </span>
              {cfg?.gemini_connected ? (
                <span className="inline-flex items-center gap-1 text-[var(--status-success)] font-mono-tech">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Connected ({cfg.gemini_model})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[var(--status-warning)] font-mono-tech">
                  <XCircle className="w-3.5 h-3.5" /> Key Unset (Offline Rule Fallback)
                </span>
              )}
            </div>

            <div className="flex items-center justify-between border border-[var(--border-hairline)] rounded px-3 py-2">
              <span className="flex items-center gap-2 font-medium">
                <Mic className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                Gemini Live Bidirectional Voice
              </span>
              <span className="font-mono-tech text-[var(--ink-secondary)]">
                {cfg?.gemini_live_supported
                  ? `Ready (${cfg.gemini_live_model})`
                  : "Fallback Mode Active"}
              </span>
            </div>

            <div className="flex items-center justify-between border border-[var(--border-hairline)] rounded px-3 py-2">
              <span className="font-medium">Database Persistence</span>
              <span className="font-mono-tech text-[var(--brand-primary)]">
                {cfg?.database_mode || "loading..."}{" "}
                {cfg?.firestore_connected ? "(Cloud Firestore)" : "(Local SQLite)"}
              </span>
            </div>

            <div className="flex items-center justify-between border border-[var(--border-hairline)] rounded px-3 py-2">
              <span className="font-medium">Notification Provider</span>
              <span className="font-mono-tech text-[var(--ink-secondary)]">
                {cfg?.notification_provider || "simulated_no_provider"}
              </span>
            </div>

            <div className="flex items-center justify-between border border-[var(--border-hairline)] rounded px-3 py-2">
              <span className="font-medium">Browser Microphone Permission</span>
              <span className="font-mono-tech text-[var(--brand-primary)]">{micPermission}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Human-in-the-Loop Approval Policy */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg p-5 space-y-4">
        <div className="border-b border-[var(--border-hairline)] pb-3">
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
            Human Approval &amp; Execution Policy
          </h2>
          <p className="text-xs text-[var(--ink-secondary)]">
            Controls when AI agent plans pause for Supervisor/Admin confirmation before writing records.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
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
              className="flex items-start justify-between gap-3 border border-[var(--border-hairline)] rounded p-3.5 cursor-pointer hover:bg-[var(--surface-subtle)]/40"
            >
              <div>
                <p className="font-semibold text-[var(--ink-primary)]">{item.title}</p>
                <p className="text-[var(--ink-secondary)] mt-0.5">{item.desc}</p>
              </div>
              <input
                type="checkbox"
                disabled={savingPolicy}
                checked={item.val}
                onChange={(e) => togglePolicy(item.key, e.target.checked)}
                className="mt-1 accent-[var(--accent-action)] w-4 h-4 cursor-pointer"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Demo Mode Dataset Controls */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
            Controlled Demonstration Dataset
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Seeds realistic construction-site and RouteSync records strictly inside the isolated{" "}
            <span className="font-mono-tech">demo</span> workspace without touching{" "}
            <span className="font-mono-tech">live</span> records.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmResetOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-amber-500/40 bg-amber-500/12 text-[var(--status-warning)] text-xs font-semibold hover:bg-amber-500/20 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset &amp; Seed Demo Data
        </button>
      </div>

      {confirmResetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg max-w-md w-full p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              Confirm Demo Dataset Reset
            </h3>
            <p className="text-xs text-[var(--ink-secondary)]">
              This will clear existing records in the <span className="font-mono-tech">demo</span>{" "}
              scope and re-seed 4 sample incidents, 3 tasks, and baseline audit logs. Your{" "}
              <span className="font-mono-tech">live</span> records will not be touched.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-3 py-1.5 rounded border border-[var(--border-hairline)] text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetDemo}
                className="px-3.5 py-1.5 rounded bg-[var(--accent-action)] text-white text-xs font-medium cursor-pointer"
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
