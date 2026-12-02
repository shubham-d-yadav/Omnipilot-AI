"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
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
          ? "Plan Staged - Approval Required"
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
    <div className="space-y-6">
      {/* Hero Command Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-indigo-200/70 bg-gradient-hero p-6 lg:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-4 max-w-4xl">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 text-[14px] font-medium px-3.5 py-1.5 rounded-full bg-white/85 text-[#1D4ED8] border border-indigo-200/80 shadow-2xs">
                <Sparkles className="w-4 h-4 text-[#4F46E5]" />
                Voice Operations Platform
              </span>
              <span className="text-[16px] text-[#475569]">
                Workspace:{" "}
                <strong className="text-[#0F172A] font-medium capitalize">
                  {identity.scope}
                </strong>
              </span>
            </div>

            <h2 className="type-hero text-[#0F172A]">
              One voice. Multiple specialist agents.{" "}
              <span className="bg-gradient-to-r from-[#2563EB] via-[#7C3AED] to-[#EA580C] bg-clip-text text-transparent">
                Verified enterprise actions.
              </span>
            </h2>
            <p className="type-body max-w-3xl">
              Report operational hazards or shipment exceptions naturally. The
              Supervisor Agent classifies intent, delegates to SiteGuard or
              RouteSync, gates high-risk writes for approval, and verifies every
              persisted database outcome.
            </p>

            {/* Quick Inline Command Bar */}
            <form
              onSubmit={handleQuickDispatch}
              className="flex flex-col gap-2.5 pt-2 max-w-2xl"
            >
              <div className="w-full flex items-center bg-white/95 border border-slate-200 focus-within:border-[#2563EB] rounded-xl px-4 py-3 transition-colors shadow-xs">
                <Bot className="w-5 h-5 text-[#2563EB] mr-3 shrink-0" />
                <input
                  type="text"
                  value={quickPrompt}
                  onChange={(e) => setQuickPrompt(e.target.value)}
                  placeholder='Try: "Block C, 2nd floor - exposed electrical cables near staircase"'
                  className="bg-transparent text-[16px] text-[#0F172A] placeholder-[#94A3B8] focus:outline-none w-full min-w-0"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  disabled={!quickPrompt.trim() || dispatching}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-brand text-white text-[16px] font-medium shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  {dispatching ? "Routing..." : "Dispatch"}
                </button>
                <Link
                  href="/voice"
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-action text-white text-[16px] font-medium shadow-xs whitespace-nowrap"
                >
                  <Mic className="w-4 h-4" />
                  Voice Console
                </Link>
                <button
                  type="button"
                  onClick={() => loadData()}
                  className="inline-flex items-center justify-center p-3 rounded-xl border border-slate-200 bg-white/95 text-[16px] font-medium text-[#0F172A] hover:bg-slate-50 shadow-2xs cursor-pointer"
                  title="Refresh metrics"
                >
                  <RefreshCw className="w-5 h-5" />
                </button>
              </div>
            </form>
          </div>

          <div className="hidden xl:flex flex-col items-center justify-center shrink-0 rounded-2xl bg-white/85 border border-indigo-200/75 px-7 py-6 shadow-xs backdrop-blur-xs text-center space-y-2.5">
            <div className="w-24 h-24 rounded-2xl bg-gradient-to-br from-[#F4F7FF] to-white border border-slate-200/80 flex items-center justify-center p-2.5 shadow-2xs">
              <Image
                src="/brand-logo.svg"
                alt="OmniPilot AI Emblem"
                width={76}
                height={76}
                className="w-[76px] h-[76px] object-contain"
                priority
                unoptimized
              />
            </div>
            <div>
              <p className="text-[18px] font-bold tracking-tight text-[#0F172A]">
                OmniPilot AI
              </p>
              <p className="text-[13px] font-medium text-[#4F46E5]">
                Voice · Agents · Verified Action
              </p>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl px-5 py-4 text-[16px] text-red-800">
          Failed to load dashboard metrics: {error}
        </div>
      )}

      {/* Pending Approvals Callout */}
      {pendingApprovals.length > 0 && (
        <div className="bg-gradient-to-r from-amber-50 via-orange-50/80 to-amber-50 border border-amber-200 rounded-2xl px-6 py-4 flex flex-wrap items-center justify-between gap-4 shadow-2xs">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center text-amber-700">
              <AlertOctagon className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[20px] font-medium text-[#0F172A]">
                {pendingApprovals.length} execution
                {pendingApprovals.length > 1 ? "s" : ""} awaiting supervisor approval
              </p>
              <p className="text-[16px] text-[#475569]">
                Human authorization required before database writes and escalation alerts proceed.
              </p>
            </div>
          </div>
          <Link
            href="/voice"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-action text-white text-[16px] font-medium shadow-xs"
          >
            Review Now
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}

      {/* Unified Telemetry Strip */}
      <div className="card-gradient border border-slate-200/90 rounded-2xl grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 overflow-hidden">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="p-4 xl:p-5 flex flex-col justify-between gap-2.5 hover:bg-blue-50/40 transition-colors"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[13px] font-medium text-[#475569] leading-tight">
                  {kpi.label}
                </span>
                <Icon className={`w-4 h-4 shrink-0 ${kpi.accent}`} />
              </div>
              {loading && !analytics ? (
                <div className="h-9 w-20 bg-slate-200/70 animate-pulse rounded-lg" />
              ) : (
                <p className="text-[28px] font-medium tracking-tight text-[#0F172A] tabular-nums">
                  {kpi.value}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Commercial ROI, Latency & Vernacular Coverage Strip */}
      <div className="bg-gradient-hero border border-indigo-200/70 rounded-2xl px-6 py-4 grid grid-cols-2 sm:grid-cols-5 gap-4">
        <div>
          <span className="text-[13px] text-[#475569] block">
            Workflows automated
          </span>
          <span className="text-[18px] font-medium text-[#0F172A] tabular-nums">
            {analytics?.transactions_completed ?? 0} ({analytics?.automation_rate_pct ?? 0}%)
          </span>
        </div>
        <div>
          <span className="text-[13px] text-[#475569] block">
            Manual effort saved
          </span>
          <span className="text-[18px] font-medium text-[#059669] tabular-nums">
            {analytics?.estimated_minutes_saved ?? 0} mins
          </span>
        </div>
        <div>
          <span className="text-[13px] text-[#475569] block">
            Avg response latency
          </span>
          <span className="text-[18px] font-medium text-[#2563EB] tabular-nums">
            {analytics?.avg_latency_ms ?? 0} ms
          </span>
        </div>
        <div>
          <span className="text-[13px] text-[#475569] block">
            Exceptions guarded
          </span>
          <span className="text-[18px] font-medium text-[#D97706] tabular-nums">
            {analytics?.exceptions_caught ?? 0} caught
          </span>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <span className="text-[13px] text-[#475569] block">
            Vernacular coverage
          </span>
          <span className="text-[16px] font-medium text-[#0F172A] truncate block">
            {analytics?.languages_detected?.length
              ? analytics.languages_detected.join(", ")
              : "en-IN, Hinglish, Tanglish"}
          </span>
        </div>
      </div>

      {/* Primary Asymmetric Grid: Incident Matrix (Left 7) + 3D Agent Mesh (Right 5) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Incident Matrix */}
        <div className="xl:col-span-7 card-gradient border border-slate-200/90 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="type-card-title text-[#0F172A]">
                Recent Operational Incidents
              </h2>
              <p className="text-[16px] text-[#475569]">
                Persisted field hazards and shipment exceptions
              </p>
            </div>
            <Link
              href="/incidents"
              className="text-[16px] font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1.5"
            >
              Manage all <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {loading && incidents.length === 0 ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-12 bg-slate-100 animate-pulse rounded-lg"
                />
              ))}
            </div>
          ) : incidents.length === 0 ? (
            <div className="p-12 text-center space-y-3 flex-1 flex flex-col items-center justify-center">
              <ShieldAlert className="w-7 h-7 text-[#64748B]" />
              <p className="text-[20px] font-medium text-[#0F172A]">
                No incidents in {identity.scope} workspace
              </p>
              <p className="type-body max-w-md">
                Use the quick command bar above, open the Voice Console, or switch to Demo mode in the header.
              </p>
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-200/70 flex-1">
                {incidents.map((inc) => (
                  <Link
                    key={inc.incident_id}
                    href={`/incidents?id=${encodeURIComponent(inc.incident_id)}`}
                    className={`block p-4 space-y-2 hover:bg-blue-50/40 transition-colors ${
                      inc.severity === "Critical"
                        ? "border-l-4 border-l-[var(--status-critical)]"
                        : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[14px] font-medium text-[#2563EB] tabular-nums">
                        {inc.incident_id}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <SeverityBadge severity={inc.severity} />
                        <StatusBadge status={inc.status} />
                      </div>
                    </div>
                    <div>
                      <p className="text-[15px] font-medium text-[#0F172A] leading-snug">
                        {inc.title}
                      </p>
                      <p className="text-[13px] text-[#475569] mt-0.5">
                        {inc.location}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#475569]">
                      <span>
                        {inc.assigned_person || "Unassigned"} · {inc.assigned_agent}
                      </span>
                      <VerificationBadge status={inc.verification_status} />
                    </div>
                  </Link>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto flex-1">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[12px] uppercase tracking-wider text-[#64748B]">
                      <th className="py-3 px-4 font-medium">ID</th>
                      <th className="py-3 px-4 font-medium">Incident &amp; Location</th>
                      <th className="py-3 px-4 font-medium">Severity</th>
                      <th className="py-3 px-4 font-medium">Owner / Agent</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 text-[14px]">
                    {incidents.map((inc) => (
                      <tr
                        key={inc.incident_id}
                        className={`hover:bg-blue-50/40 transition-colors ${
                          inc.severity === "Critical"
                            ? "border-l-2 border-l-[var(--status-critical)]"
                            : ""
                        }`}
                      >
                        <td className="py-3 px-4 font-medium text-[#2563EB] whitespace-nowrap tabular-nums">
                          <Link
                            href={`/incidents?id=${encodeURIComponent(inc.incident_id)}`}
                            className="hover:underline"
                          >
                            {inc.incident_id}
                          </Link>
                        </td>
                        <td className="py-3 px-4 max-w-[240px]">
                          <p className="font-medium text-[#0F172A] truncate">
                            {inc.title}
                          </p>
                          <p className="text-[13px] text-[#475569] truncate">
                            {inc.location}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <SeverityBadge severity={inc.severity} />
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="font-medium text-[#0F172A]">
                            {inc.assigned_person || "Unassigned"}
                          </p>
                          <p className="text-[12px] text-[#64748B] uppercase">
                            {inc.assigned_agent}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex flex-col gap-1 items-start">
                            <StatusBadge status={inc.status} />
                            <VerificationBadge status={inc.verification_status} />
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[13px] text-[#475569] whitespace-nowrap text-right tabular-nums">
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
            </>
          )}
        </div>

        {/* Three.js Live Topology Sphere */}
        <div className="xl:col-span-5">
          <SiteTopology3D
            criticalCount={analytics?.critical_incidents ?? 0}
            activeAgents={activeAgentCount}
            totalIncidents={analytics?.total_incidents ?? 0}
          />
        </div>
      </div>

      {/* Analytics Row (4-up on xl) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="card-gradient border border-slate-200/90 rounded-2xl p-5">
          <h3 className="text-[20px] font-medium text-[#0F172A] mb-3">
            Incidents by Severity
          </h3>
          <SeverityBreakdownChart data={analytics?.incidents_by_severity || {}} />
        </div>

        <div className="card-gradient border border-slate-200/90 rounded-2xl p-5">
          <h3 className="text-[20px] font-medium text-[#0F172A] mb-3">
            Incidents by Status
          </h3>
          <StatusBreakdownChart data={analytics?.incidents_by_status || {}} />
        </div>

        <div className="card-gradient border border-slate-200/90 rounded-2xl p-5">
          <h3 className="text-[20px] font-medium text-[#0F172A] mb-3">
            Incident &amp; Task Trends
          </h3>
          <TrendBarChart
            incidentTrends={analytics?.incident_trends || []}
            taskTrends={analytics?.task_completion_trends || []}
          />
        </div>

        <div className="card-gradient border border-slate-200/90 rounded-2xl p-5">
          <h3 className="text-[20px] font-medium text-[#0F172A] mb-3">
            Agent Execution Stats
          </h3>
          <AgentStatsChart stats={analytics?.agent_execution_stats || []} />
        </div>
      </div>

      {/* Agent Registry + System Event Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Agent Activity */}
        <div className="card-gradient border border-slate-200/90 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-2">
            <div>
              <h2 className="type-card-title text-[#0F172A]">
                Specialist Agents
              </h2>
              <p className="text-[14px] text-[#475569]">
                Live and upcoming domain agents
              </p>
            </div>
            <Link
              href="/agents"
              className="text-[16px] font-medium text-[#2563EB] hover:underline shrink-0"
            >
              Registry
            </Link>
          </div>
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
            {agents.map((ag) => (
              <div
                key={ag.agent_key}
                className="flex flex-col justify-between gap-2 border border-slate-200/80 rounded-xl px-4 py-3 bg-gradient-to-r from-white to-[#F4F7FF]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Bot
                      className={`w-4 h-4 shrink-0 ${
                        ag.implemented
                          ? "text-[#2563EB]"
                          : "text-[#64748B]"
                      }`}
                    />
                    <p className="text-[15px] font-medium text-[#0F172A] leading-snug">
                      {ag.name}
                    </p>
                  </div>
                  <AgentStatusBadge status={ag.status} />
                </div>
                <p className="text-[13px] text-[#475569] pl-6">
                  {ag.domain}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Recent System Events */}
        <div className="card-gradient border border-slate-200/90 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-2">
            <div>
              <h2 className="type-card-title text-[#0F172A]">
                System Events
              </h2>
              <p className="text-[14px] text-[#475569]">
                Verified audit trail
              </p>
            </div>
            <Link
              href="/activity"
              className="text-[16px] font-medium text-[#2563EB] hover:underline shrink-0"
            >
              Full Log
            </Link>
          </div>
          <div className="p-5 space-y-3.5 flex-1 overflow-y-auto max-h-[380px]">
            {activity.length === 0 ? (
              <p className="text-[15px] text-[#475569] text-center py-8">
                No audit events logged yet in {identity.scope} scope.
              </p>
            ) : (
              activity.map((ev) => (
                <div
                  key={ev.event_id}
                  className="border-l-2 border-[#2563EB]/60 pl-3.5 py-0.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-medium text-[#0F172A] truncate">
                      {ev.action}
                    </span>
                    <span className="text-[12px] text-[#64748B] shrink-0 tabular-nums">
                      {new Date(ev.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="text-[13px] text-[#475569] line-clamp-2">
                    {ev.result.replace(
                      "simulated_no_provider",
                      "Simulated Dispatch (No Webhook)"
                    )}
                  </p>
                  <p className="text-[12px] text-[#2563EB] font-medium">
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
