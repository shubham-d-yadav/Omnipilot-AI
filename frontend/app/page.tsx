"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Mic,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  fetchActivity,
  fetchAgents,
  fetchAnalytics,
  fetchIncidents,
  processVoiceInstruction,
} from "@/lib/api";
import type {
  ActivityLogRecord,
  AgentInfo,
  AnalyticsOverview,
  IncidentRecord,
} from "@/lib/types";
import {
  AgentStatsChart,
  SeverityBreakdownChart,
  StatusBreakdownChart,
  TrendBarChart,
} from "@/components/Charts";
import {
  AgentStatusBadge,
  SeverityBadge,
  StatusBadge,
  VerificationBadge,
} from "@/components/StatusBadges";
import { SiteTopology3D } from "@/components/three/SiteTopology3D";

export default function OperationsOverviewPage() {
  const router = useRouter();
  const {
    identity,
    liveRevision,
    pendingApprovals,
    globalSearch,
    addToast,
    refreshSystemState,
  } = useApp();
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [activity, setActivity] = useState<ActivityLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quickPrompt, setQuickPrompt] = useState("");
  const [dispatching, setDispatching] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [an, inc, ag, act] = await Promise.all([
        fetchAnalytics(identity),
        fetchIncidents(identity, {
          page: 1,
          page_size: 7,
          search: globalSearch || undefined,
        }),
        fetchAgents(identity),
        fetchActivity(identity, { page: 1, page_size: 8 }),
      ]);
      setAnalytics(an);
      setIncidents(inc.items);
      setAgents(ag);
      setActivity(act.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, [identity, globalSearch]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [an, inc, ag, act] = await Promise.all([
          fetchAnalytics(identity),
          fetchIncidents(identity, {
            page: 1,
            page_size: 7,
            search: globalSearch || undefined,
          }),
          fetchAgents(identity),
          fetchActivity(identity, { page: 1, page_size: 8 }),
        ]);
        if (!active) return;
        setAnalytics(an);
        setIncidents(inc.items);
        setAgents(ag);
        setActivity(act.items);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load dashboard");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [identity, globalSearch, liveRevision]);

  const handleQuickDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickPrompt.trim();
    if (!cleaned) return;
    setDispatching(true);
    try {
      const res = await processVoiceInstruction(identity, { transcript: cleaned });
      setQuickPrompt("");
      addToast({
        title: res.needs_approval
          ? "Plan Staged — Approval Required"
          : "Command Processed",
        description: res.spoken_response,
        variant: res.needs_approval ? "warning" : "success",
      });
      await refreshSystemState();
      await loadData();
      if (res.needs_approval || res.needs_clarification) {
        router.push("/voice");
      }
    } catch (err) {
      addToast({
        title: "Dispatch Failed",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    } finally {
      setDispatching(false);
    }
  };

  const kpis = [
    {
      index: "01",
      label: "Total Incidents",
      value: analytics?.total_incidents ?? 0,
      icon: ShieldAlert,
      accent: "text-[var(--brand-primary)]",
    },
    {
      index: "02",
      label: "Open Incidents",
      value: analytics?.open_incidents ?? 0,
      icon: Activity,
      accent: "text-[var(--status-warning)]",
    },
    {
      index: "03",
      label: "Critical Alerts",
      value: analytics?.critical_incidents ?? 0,
      icon: AlertOctagon,
      accent: "text-[var(--status-critical)]",
    },
    {
      index: "04",
      label: "Active Tasks",
      value: analytics?.active_tasks ?? 0,
      icon: ClipboardCheck,
      accent: "text-[var(--accent-action)]",
    },
    {
      index: "05",
      label: "Completed Tasks",
      value: analytics?.completed_tasks ?? 0,
      icon: CheckCircle2,
      accent: "text-[var(--status-success)]",
    },
    {
      index: "06",
      label: "Success Rate",
      value: `${analytics?.agent_execution_success_rate ?? 0}%`,
      icon: TrendingUp,
      accent: "text-[var(--brand-primary)]",
    },
  ];

  const activeAgentCount = agents.filter((a) => a.implemented).length;

  return (
    <div className="space-y-5">
      {/* Modern Light-Gradient Hero Command Banner */}
      <section className="relative overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-gradient-hero p-5 lg:p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80">
                <Sparkles className="w-3 h-3" />
                SYS.01 // COMMAND PLATFORM
              </span>
              <span className="font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                Scope:{" "}
                <strong className="text-[var(--ink-primary)] uppercase">
                  {identity.scope}
                </strong>
              </span>
            </div>

            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
              One voice. Multiple specialist agents.{" "}
              <span className="bg-gradient-to-r from-[#F06838] to-[#D97706] bg-clip-text text-transparent">
                Verified enterprise actions.
              </span>
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
              Report operational hazards or shipment exceptions naturally. The
              Supervisor Agent classifies intent, delegates to SiteGuard or
              RouteSync, gates high-risk writes for approval, and verifies every
              persisted database outcome.
            </p>

            {/* Quick Inline Command Bar */}
            <form
              onSubmit={handleQuickDispatch}
              className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-1"
            >
              <div className="flex-1 min-w-[240px] flex items-center bg-white/95 border border-slate-200 focus-within:border-blue-500 rounded-md px-3 py-2 transition-colors shadow-2xs">
                <Bot className="w-4 h-4 text-[var(--brand-primary)] mr-2.5 shrink-0" />
                <input
                  type="text"
                  value={quickPrompt}
                  onChange={(e) => setQuickPrompt(e.target.value)}
                  placeholder='Try: "Block C, 2nd floor. Exposed electrical cables near staircase..."'
                  className="bg-transparent text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none w-full"
                />
              </div>
              <button
                type="submit"
                disabled={!quickPrompt.trim() || dispatching}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-gradient-brand text-white text-xs font-medium hover:opacity-95 disabled:opacity-50 cursor-pointer shadow-xs"
              >
                <Send className="w-3.5 h-3.5" />
                {dispatching ? "Routing..." : "Dispatch"}
              </button>
              <Link
                href="/voice"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-gradient-action text-white text-xs font-medium shadow-xs"
              >
                <Mic className="w-3.5 h-3.5" />
                Voice Console
              </Link>
              <button
                type="button"
                onClick={() => loadData()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[var(--border-hairline)] bg-white text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                title="Refresh metrics"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      </section>

      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-4 py-3 text-xs text-[var(--status-critical)]">
          Failed to load dashboard metrics: {error}
        </div>
      )}

      {/* Pending Approvals Callout */}
      {pendingApprovals.length > 0 && (
        <div className="bg-[var(--surface-card)] border border-amber-500/45 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-md bg-amber-500/15 flex items-center justify-center text-[var(--status-warning)]">
              <AlertOctagon className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--ink-primary)]">
                {pendingApprovals.length} execution
                {pendingApprovals.length > 1 ? "s" : ""} awaiting supervisor approval
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">
                Human authorization required before database writes and escalation alerts proceed.
              </p>
            </div>
          </div>
          <Link
            href="/voice"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent-action)] text-white text-xs font-medium hover:bg-[var(--accent-action-hover)]"
          >
            Review Now
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Unified Architectural Telemetry Strip */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-hairline)] shadow-sm">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="p-4 flex flex-col justify-between gap-2 hover:bg-[var(--surface-subtle)]/40 transition-colors"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--ink-secondary)] truncate">
                  {kpi.index} · {kpi.label}
                </span>
                <Icon className={`w-3.5 h-3.5 shrink-0 ${kpi.accent}`} />
              </div>
              {loading && !analytics ? (
                <div className="h-8 w-16 bg-[var(--surface-subtle)] animate-pulse rounded" />
              ) : (
                <p className="text-2xl font-semibold font-mono-tech tracking-tight text-[var(--ink-primary)]">
                  {kpi.value}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Commercial ROI, Latency & Vernacular Coverage Strip */}
      <div className="bg-gradient-hero border border-[var(--border-hairline)] rounded-lg px-4 py-3 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs shadow-xs">
        <div>
          <span className="font-mono-tech text-[10px] uppercase text-[var(--ink-muted)] block">
            Workflows Automated
          </span>
          <span className="font-mono-tech text-sm font-semibold text-[var(--ink-primary)]">
            {analytics?.transactions_completed ?? 0} ({analytics?.automation_rate_pct ?? 0}%)
          </span>
        </div>
        <div>
          <span className="font-mono-tech text-[10px] uppercase text-[var(--ink-muted)] block">
            Manual Effort Saved
          </span>
          <span className="font-mono-tech text-sm font-semibold text-[#059669]">
            {analytics?.estimated_minutes_saved ?? 0} mins
          </span>
        </div>
        <div>
          <span className="font-mono-tech text-[10px] uppercase text-[var(--ink-muted)] block">
            Avg Response Latency
          </span>
          <span className="font-mono-tech text-sm font-semibold text-[var(--brand-primary)]">
            {analytics?.avg_latency_ms ?? 0} ms
          </span>
        </div>
        <div>
          <span className="font-mono-tech text-[10px] uppercase text-[var(--ink-muted)] block">
            Exceptions Guarded
          </span>
          <span className="font-mono-tech text-sm font-semibold text-[#D97706]">
            {analytics?.exceptions_caught ?? 0} caught
          </span>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <span className="font-mono-tech text-[10px] uppercase text-[var(--ink-muted)] block">
            Vernacular Coverage
          </span>
          <span className="font-mono-tech text-xs font-medium text-[var(--ink-primary)] truncate block">
            {analytics?.languages_detected?.length
              ? analytics.languages_detected.join(", ")
              : "en-IN, Hinglish, Tanglish"}
          </span>
        </div>
      </div>

      {/* Primary Asymmetric Grid: Incident Matrix (Left 8) + 3D Agent Mesh (Right 4) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Incident Matrix */}
        <div className="xl:col-span-8 bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg overflow-hidden flex flex-col shadow-sm">
          <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <div>
              <span className="font-mono-tech text-[10px] uppercase tracking-widest text-[var(--ink-muted)] block">
                02 // INCIDENT MATRIX
              </span>
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                Recent Operational Incidents
              </h2>
            </div>
            <Link
              href="/incidents"
              className="text-xs font-medium text-[var(--brand-primary)] hover:underline inline-flex items-center gap-1"
            >
              Manage all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {loading && incidents.length === 0 ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-10 bg-[var(--surface-subtle)] animate-pulse rounded"
                />
              ))}
            </div>
          ) : incidents.length === 0 ? (
            <div className="p-12 text-center space-y-2 flex-1 flex flex-col items-center justify-center">
              <ShieldAlert className="w-6 h-6 text-[var(--ink-muted)]" />
              <p className="text-sm font-medium text-[var(--ink-primary)]">
                No incidents in {identity.scope} workspace
              </p>
              <p className="text-xs text-[var(--ink-secondary)] max-w-md">
                Use the quick command bar above, open the Voice Console, or switch to Demo mode in the header.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 text-[10px] font-mono-tech uppercase tracking-wider text-[var(--ink-secondary)]">
                    <th className="py-2.5 px-3">ID</th>
                    <th className="py-2.5 px-3">Incident &amp; Location</th>
                    <th className="py-2.5 px-3">Severity</th>
                    <th className="py-2.5 px-3">Owner / Agent</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)] text-xs">
                  {incidents.map((inc) => (
                    <tr
                      key={inc.incident_id}
                      className={`hover:bg-[var(--surface-subtle)]/50 transition-colors ${
                        inc.severity === "Critical"
                          ? "border-l-2 border-l-[var(--status-critical)]"
                          : ""
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono-tech font-medium text-[var(--brand-primary)] whitespace-nowrap">
                        <Link
                          href={`/incidents?id=${encodeURIComponent(inc.incident_id)}`}
                          className="hover:underline"
                        >
                          {inc.incident_id}
                        </Link>
                      </td>
                      <td className="py-2.5 px-3 max-w-[220px]">
                        <p className="font-medium text-[var(--ink-primary)] truncate">
                          {inc.title}
                        </p>
                        <p className="text-[11px] text-[var(--ink-secondary)] truncate">
                          {inc.location}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <SeverityBadge severity={inc.severity} />
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <p className="font-medium text-[var(--ink-primary)]">
                          {inc.assigned_person || "Unassigned"}
                        </p>
                        <p className="text-[10px] font-mono-tech text-[var(--ink-muted)] uppercase">
                          {inc.assigned_agent}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex flex-col gap-0.5 items-start">
                          <StatusBadge status={inc.status} />
                          <VerificationBadge status={inc.verification_status} />
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech text-[11px] text-[var(--ink-secondary)] whitespace-nowrap text-right">
                        {new Date(inc.created_at).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Three.js Live Topology Sphere */}
        <div className="xl:col-span-4">
          <SiteTopology3D
            criticalCount={analytics?.critical_incidents ?? 0}
            activeAgents={activeAgentCount}
            totalIncidents={analytics?.total_incidents ?? 0}
          />
        </div>
      </div>

      {/* Bottom Grid: Operational Analytics + Agent Registry + System Event Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Analytics 2x2 */}
        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg p-4 shadow-sm">
            <h3 className="font-mono-tech text-[10px] font-semibold uppercase tracking-widest text-[var(--ink-muted)] mb-3">
              04A // Severity Distribution
            </h3>
            <SeverityBreakdownChart data={analytics?.incidents_by_severity || {}} />
          </div>

          <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg p-4 shadow-sm">
            <h3 className="font-mono-tech text-[10px] font-semibold uppercase tracking-widest text-[var(--ink-muted)] mb-3">
              04B // Status Breakdown
            </h3>
            <StatusBreakdownChart data={analytics?.incidents_by_status || {}} />
          </div>

          <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg p-4 shadow-sm">
            <h3 className="font-mono-tech text-[10px] font-semibold uppercase tracking-widest text-[var(--ink-muted)] mb-3">
              04C // Incident &amp; Task Trends
            </h3>
            <TrendBarChart
              incidentTrends={analytics?.incident_trends || []}
              taskTrends={analytics?.task_completion_trends || []}
            />
          </div>

          <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg p-4 shadow-sm">
            <h3 className="font-mono-tech text-[10px] font-semibold uppercase tracking-widest text-[var(--ink-muted)] mb-3">
              04D // Agent Execution Stats
            </h3>
            <AgentStatsChart stats={analytics?.agent_execution_stats || []} />
          </div>
        </div>

        {/* Agent Activity */}
        <div className="lg:col-span-3 bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg overflow-hidden flex flex-col shadow-sm">
          <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <div>
              <span className="font-mono-tech text-[10px] uppercase tracking-widest text-[var(--ink-muted)] block">
                05 // AGENTS
              </span>
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                Specialist Status
              </h2>
            </div>
            <Link
              href="/agents"
              className="text-xs font-medium text-[var(--brand-primary)] hover:underline"
            >
              Registry
            </Link>
          </div>
          <div className="p-3 space-y-2 flex-1">
            {agents.map((ag) => (
              <div
                key={ag.agent_key}
                className="flex items-center justify-between gap-2 border border-[var(--border-hairline)] rounded-md px-2.5 py-2 bg-[var(--surface-subtle)]/40"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <Bot
                    className={`w-3.5 h-3.5 shrink-0 ${
                      ag.implemented
                        ? "text-[var(--brand-primary)]"
                        : "text-[var(--ink-muted)]"
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                      {ag.name}
                    </p>
                    <p className="text-[10px] text-[var(--ink-secondary)] truncate">
                      {ag.domain}
                    </p>
                  </div>
                </div>
                <AgentStatusBadge status={ag.status} />
              </div>
            ))}
          </div>
        </div>

        {/* Recent System Events */}
        <div className="lg:col-span-3 bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg overflow-hidden flex flex-col shadow-sm">
          <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <div>
              <span className="font-mono-tech text-[10px] uppercase tracking-widest text-[var(--ink-muted)] block">
                06 // AUDIT FEED
              </span>
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                System Events
              </h2>
            </div>
            <Link
              href="/activity"
              className="text-xs font-medium text-[var(--brand-primary)] hover:underline"
            >
              Full Log
            </Link>
          </div>
          <div className="p-3.5 pr-3 space-y-3 flex-1 overflow-y-auto max-h-[380px]">
            {activity.length === 0 ? (
              <p className="text-xs text-[var(--ink-secondary)] text-center py-8">
                No audit events logged yet in {identity.scope} scope.
              </p>
            ) : (
              activity.map((ev) => (
                <div
                  key={ev.event_id}
                  className="border-l-2 border-[var(--brand-primary)]/40 pl-2.5 py-0.5 space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                      {ev.action}
                    </span>
                    <span className="font-mono-tech text-[10px] text-[var(--ink-muted)] shrink-0">
                      {new Date(ev.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--ink-secondary)] line-clamp-2">
                    {ev.result.replace(
                      "simulated_no_provider",
                      "Simulated Dispatch (No Webhook)"
                    )}
                  </p>
                  <p className="text-[10px] font-mono-tech text-[var(--brand-primary)]">
                    {ev.agent}
                    {ev.incident_id ? ` · ${ev.incident_id}` : ""}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
