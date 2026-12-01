"use client";

import { BarChart3 } from "lucide-react";
import type { AnalyticsOverview } from "@/lib/types";

function EmptyChart({ label }: { label: string }) {
  return (
    <div className="h-44 flex flex-col items-center justify-center text-center border border-dashed border-[var(--border-hairline)] rounded-md bg-[var(--surface-subtle)]/50 px-4">
      <BarChart3 className="w-5 h-5 text-[var(--ink-muted)] mb-2" />
      <p className="text-xs font-medium text-[var(--ink-primary)]">
        No data recorded yet
      </p>
      <p className="text-xs text-[var(--ink-secondary)] mt-0.5">{label}</p>
    </div>
  );
}

export function SeverityBreakdownChart({ data }: { data: Record<string, number> }) {
  const entries = [
    { label: "Critical", value: data.Critical || 0, color: "#EF4444" },
    { label: "High", value: data.High || 0, color: "#F97343" },
    { label: "Medium", value: data.Medium || 0, color: "#F59E0B" },
    { label: "Low", value: data.Low || 0, color: "#64748B" },
  ];
  const total = entries.reduce((acc, e) => acc + e.value, 0);
  if (total === 0) {
    return <EmptyChart label="Incidents by severity appear once incidents are created." />;
  }

  return (
    <div className="space-y-3 pt-1">
      {entries.map((item) => {
        const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
        return (
          <div key={item.label} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--ink-primary)]">
                {item.label}
              </span>
              <span className="font-mono-tech text-[var(--ink-secondary)]">
                {item.value} ({pct}%)
              </span>
            </div>
            <div className="h-2 w-full bg-[var(--surface-subtle)] rounded-full overflow-hidden border border-[var(--border-hairline)]">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${pct}%`,
                  background: `linear-gradient(90deg, ${item.color}CC, ${item.color})`,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function StatusBreakdownChart({ data }: { data: Record<string, number> }) {
  const entries = Object.entries(data).filter(([, count]) => count > 0);
  const total = entries.reduce((acc, [, count]) => acc + count, 0);
  if (total === 0) {
    return (
      <EmptyChart label="Incident status distribution populates from persisted records." />
    );
  }

  const colorMap: Record<string, string> = {
    Reported: "#64748B",
    "Awaiting Approval": "#F59E0B",
    Assigned: "#38BDF8",
    "In Progress": "#F97343",
    Resolved: "#10B981",
    Verified: "#10B981",
    Rejected: "#EF4444",
  };

  return (
    <div className="space-y-3 pt-1">
      {entries.map(([status, count]) => {
        const pct = Math.round((count / total) * 100);
        const col = colorMap[status] || "#38BDF8";
        return (
          <div key={status} className="flex items-center gap-3 text-xs">
            <span className="w-28 truncate text-[var(--ink-primary)] font-medium">
              {status}
            </span>
            <div className="flex-1 h-2 bg-[var(--surface-subtle)] rounded-full overflow-hidden border border-[var(--border-hairline)]">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${pct}%`,
                  background: `linear-gradient(90deg, ${col}CC, ${col})`,
                }}
              />
            </div>
            <span className="w-8 text-right font-mono-tech text-[var(--ink-secondary)]">
              {count}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function TrendBarChart({
  incidentTrends,
  taskTrends,
}: {
  incidentTrends: AnalyticsOverview["incident_trends"];
  taskTrends: AnalyticsOverview["task_completion_trends"];
}) {
  const dates = Array.from(
    new Set([
      ...incidentTrends.map((d) => d.date),
      ...taskTrends.map((d) => d.date),
    ])
  ).sort();

  if (dates.length === 0) {
    return (
      <EmptyChart label="Daily incident and task completion trends appear as activity grows." />
    );
  }

  const incMap = new Map(incidentTrends.map((d) => [d.date, d]));
  const taskMap = new Map(taskTrends.map((d) => [d.date, d]));
  const maxVal = Math.max(
    1,
    ...dates.map((dt) =>
      Math.max(
        incMap.get(dt)?.total || 0,
        (taskMap.get(dt)?.completed || 0) + (taskMap.get(dt)?.active || 0)
      )
    )
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--ink-secondary)]">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#38BDF8]" />
          Incidents
        </span>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#EF4444]" />
          Critical
        </span>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981]" />
          Tasks Done
        </span>
      </div>
      <div className="h-36 flex items-end gap-3 border-b border-[var(--border-hairline)] pb-2 pt-4 px-1 overflow-x-auto">
        {dates.map((dt) => {
          const inc = incMap.get(dt);
          const tsk = taskMap.get(dt);
          const incH = Math.round(((inc?.total || 0) / maxVal) * 100);
          const critH = Math.round(((inc?.critical || 0) / maxVal) * 100);
          const compH = Math.round(((tsk?.completed || 0) / maxVal) * 100);
          return (
            <div key={dt} className="flex flex-col items-center gap-1.5 min-w-[48px]">
              <div className="h-24 flex items-end gap-1.5">
                <div
                  className="w-3 bg-gradient-to-t from-[#0284C7] to-[#38BDF8] rounded-t-sm transition-all"
                  style={{ height: `${Math.max(inc?.total ? 10 : 3, incH)}%` }}
                  title={`${dt}: ${inc?.total || 0} incidents`}
                />
                <div
                  className="w-3 bg-gradient-to-t from-[#DC2626] to-[#EF4444] rounded-t-sm transition-all"
                  style={{ height: `${Math.max(inc?.critical ? 10 : 3, critH)}%` }}
                  title={`${dt}: ${inc?.critical || 0} critical`}
                />
                <div
                  className="w-3 bg-gradient-to-t from-[#059669] to-[#10B981] rounded-t-sm transition-all"
                  style={{ height: `${Math.max(tsk?.completed ? 10 : 3, compH)}%` }}
                  title={`${dt}: ${tsk?.completed || 0} tasks completed`}
                />
              </div>
              <span className="text-[10px] font-mono-tech text-[var(--ink-secondary)]">
                {dt.slice(5)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AgentStatsChart({
  stats,
}: {
  stats: AnalyticsOverview["agent_execution_stats"];
}) {
  if (!stats || stats.length === 0) {
    return (
      <EmptyChart label="Run a voice or text command to record agent execution metrics." />
    );
  }

  return (
    <div className="space-y-3 pt-1">
      {stats.map((row) => {
        const rate = row.total > 0 ? Math.round((row.succeeded / row.total) * 100) : 0;
        return (
          <div
            key={row.agent}
            className="flex items-center justify-between border border-[var(--border-hairline)] rounded-md px-3 py-2.5 bg-[var(--surface-subtle)]/60"
          >
            <div>
              <p className="text-xs font-semibold text-[var(--ink-primary)] uppercase tracking-wide">
                {row.agent}
              </p>
              <p className="text-[11px] font-mono-tech text-[var(--ink-secondary)]">
                {row.succeeded} ok · {row.awaiting} awaiting · {row.failed} failed
              </p>
            </div>
            <div className="text-right">
              <p className="text-sm font-semibold font-mono-tech text-[var(--brand-primary)]">
                {rate}%
              </p>
              <p className="text-[10px] text-[var(--ink-secondary)]">
                {row.total} runs
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
