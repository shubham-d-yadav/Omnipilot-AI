"use client";

import { useEffect, useState } from "react";
import { Bot, CheckCircle2, Clock, Users } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { fetchAgents, fetchPersonnel } from "@/lib/api";
import type { AgentInfo, PersonnelRecord } from "@/lib/types";
import { AgentStatusBadge } from "@/components/StatusBadges";

export default function AgentsPage() {
  const { identity, liveRevision } = useApp();
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [personnel, setPersonnel] = useState<PersonnelRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [ag, staff] = await Promise.all([
          fetchAgents(identity),
          fetchPersonnel(identity),
        ]);
        if (!active) return;
        setAgents(ag);
        setPersonnel(staff);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [identity, liveRevision]);

  const activeAgents = agents.filter((a) => a.implemented);
  const plannedAgents = agents.filter((a) => !a.implemented);

  return (
    <div className="space-y-6">
      {/* Implemented ADK Agents */}
      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
            Active Production Agents (Google ADK)
          </h2>
          <p className="text-xs text-[var(--ink-secondary)]">
            Verified multi-agent orchestration with live backend tools and database verification.
          </p>
        </div>

        {loading && agents.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-44 bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {activeAgents.map((ag) => (
              <div
                key={ag.agent_key}
                className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded bg-[var(--brand-navy)] text-white flex items-center justify-center">
                        <Bot className="w-4 h-4 text-[var(--accent-action)]" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                          {ag.name}
                        </h3>
                        <p className="text-[11px] text-[var(--ink-secondary)]">{ag.domain}</p>
                      </div>
                    </div>
                    <AgentStatusBadge status={ag.status} />
                  </div>

                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                    {ag.description}
                  </p>

                  <ul className="space-y-1">
                    {ag.capabilities.map((cap) => (
                      <li
                        key={cap}
                        className="flex items-center gap-1.5 text-xs text-[var(--ink-primary)]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-success)] shrink-0" />
                        <span>{cap}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between text-[11px] font-mono-tech text-[var(--ink-secondary)]">
                  <span>
                    Runs: {ag.executions_total} ({ag.executions_succeeded} ok /{" "}
                    {ag.executions_failed} err)
                  </span>
                  <span className="text-[var(--status-success)] font-medium">Implemented</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Planned Extensions */}
      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
            Planned Specialist Extensions
          </h2>
          <p className="text-xs text-[var(--ink-secondary)]">
            Roadmap domain agents — explicitly marked Planned and disabled from live execution.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {plannedAgents.map((ag) => (
            <div
              key={ag.agent_key}
              className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg p-4 space-y-2.5 opacity-90"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ink-primary)]">
                  {ag.name}
                </span>
                <AgentStatusBadge status={ag.status} />
              </div>
              <p className="text-[11px] font-medium text-[var(--brand-primary)]">{ag.domain}</p>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                {ag.description}
              </p>
              <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center gap-1 text-[10px] font-mono-tech text-[var(--ink-secondary)]">
                <Clock className="w-3 h-3" />
                Coming Soon — Roadmap
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Verified Personnel Directory */}
      <section className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[var(--brand-primary)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                Verified Personnel Directory
              </h2>
              <p className="text-xs text-[var(--ink-secondary)]">
                Agents can only assign specialists present in this persisted directory.
              </p>
            </div>
          </div>
          <span className="font-mono-tech text-xs text-[var(--ink-secondary)]">
            {personnel.length} specialists
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 text-[11px] font-mono-tech uppercase text-[var(--ink-secondary)]">
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4">Name</th>
                <th className="py-2.5 px-4">Role</th>
                <th className="py-2.5 px-4">Department</th>
                <th className="py-2.5 px-4">Shift</th>
                <th className="py-2.5 px-4">Availability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {personnel.map((p) => (
                <tr key={p.person_id}>
                  <td className="py-2.5 px-4 font-mono-tech text-[var(--brand-primary)]">
                    {p.person_id}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-[var(--ink-primary)]">{p.name}</td>
                  <td className="py-2.5 px-4 text-[var(--ink-primary)]">{p.role}</td>
                  <td className="py-2.5 px-4 text-[var(--ink-secondary)]">{p.department}</td>
                  <td className="py-2.5 px-4 font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                    {p.shift}
                  </td>
                  <td className="py-2.5 px-4">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${
                        p.available
                          ? "bg-[#27856A]/10 text-[var(--status-success)] border-[#27856A]/25"
                          : "bg-[#69717C]/10 text-[var(--ink-secondary)] border-[var(--border-hairline)]"
                      }`}
                    >
                      {p.available ? "On Shift" : "Unavailable"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
