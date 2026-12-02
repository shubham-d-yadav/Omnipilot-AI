"use client";

import { BarChart3 } from "lucide-react";
import type { AnalyticsOverview } from "@/lib/types";

function EmptyChart({ label }: { label: string }) {
  return (
    <div className="h-44 flex flex-col items-center justify-center text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/70 px-4">
      <BarChart3 className="w-5 h-5 text-[#64748B] mb-2" />
      <p className="text-[16px] font-medium text-[#0F172A]">No data recorded yet</p>
      <p className="text-[14px] text-[#475569] mt-0.5">{label}</p>
    </div>
  );
}

export function SeverityBreakdownChart({ data }: { data: Record<string, number> }) {
  const entries = [
    { label: "Critical", value: data.Critical || 0, color: "#DC2626" },
    { label: "High", value: data.High || 0, color: "#EA580C" },
    { label: "Medium", value: data.Medium || 0, color: "#D97706" },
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
            <div className="flex items-center justify-between text-[15px]">
              <span className="font-medium text-[#0F172A]">{item.label}</span>
              <span className="text-[#475569]">
                {item.value} ({pct}%)
              </span>
            </div>
            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200/80">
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
    "Awaiting Approval": "#D97706",
    Assigned: "#2563EB",
    "In Progress": "#EA580C",
    Resolved: "#059669",
    Verified: "#059669",
    Rejected: "#DC2626",
  };

  return (
    <div className="space-y-3 pt-1">
      {entries.map(([status, count]) => {
        const pct = Math.round((count / total) * 100);
        const col = colorMap[status] || "#2563EB";
        return (
          <div key={status} className="flex items-center gap-3 text-[15px]">
            <span className="w-28 truncate text-[#0F172A] font-medium">{status}</span>
            <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/80">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${pct}%`,
                  background: `linear-gradient(90deg, ${col}CC, ${col})`,
                }}
              />
            </div>
            <span className="w-8 text-right text-[#475569]">{count}</span>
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
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-[#475569]">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#2563EB]" />
          Incidents
        </span>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#DC2626]" />
          Critical
        </span>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#059669]" />
          Tasks Done
        </span>
      </div>
      <div className="h-36 flex items-end gap-3 border-b border-slate-200 pb-2 pt-4 px-1 overflow-x-auto">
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
                  className="w-3.5 bg-gradient-to-t from-[#1D4ED8] to-[#60A5FA] rounded-t-md transition-all"
                  style={{ height: `${Math.max(inc?.total ? 24 : 6, incH)}%` }}
                  title={`${dt}: ${inc?.total || 0} incidents`}
                />
                <div
                  className="w-3.5 bg-gradient-to-t from-[#DC2626] to-[#F87171] rounded-t-md transition-all"
                  style={{ height: `${Math.max(inc?.critical ? 24 : 6, critH)}%` }}
                  title={`${dt}: ${inc?.critical || 0} critical`}
                />
                <div
                  className="w-3.5 bg-gradient-to-t from-[#059669] to-[#34D399] rounded-t-md transition-all"
                  style={{ height: `${Math.max(tsk?.completed ? 24 : 6, compH)}%` }}
                  title={`${dt}: ${tsk?.completed || 0} tasks completed`}
                />
              </div>
              <span className="text-[13px] text-[#475569]">{dt.slice(5)}</span>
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
            className="flex items-center justify-between gap-3 border border-slate-200/90 rounded-xl px-3.5 py-2.5 bg-gradient-to-r from-white to-[#F4F7FF]"
          >
            <div className="min-w-0">
              <p className="text-[15px] font-medium text-[#0F172A] capitalize">
                {row.agent}
              </p>
              <p className="text-[13px] text-[#475569]">
                {row.succeeded} ok · {row.awaiting} awaiting · {row.failed} err
              </p>
            </div>
            <div className="text-right shrink-0 whitespace-nowrap tabular-nums">
              <p className="text-[18px] font-medium text-[#2563EB]">{rate}%</p>
              <p className="text-[13px] text-[#475569]">{row.total} runs</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
