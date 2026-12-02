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
    <div className="space-y-8">
      {/* Implemented ADK Agents */}
      <section className="space-y-4">
        <div>
          <h2 className="type-section text-[#0F172A]">
            Active Production Agents (Google ADK)
          </h2>
          <p className="type-body mt-1">
            Verified multi-agent orchestration with live backend tools and database verification.
          </p>
        </div>

        {loading && agents.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-52 card-gradient border border-slate-200/90 rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {activeAgents.map((ag) => (
              <div
                key={ag.agent_key}
                className="card-gradient border border-slate-200/90 rounded-2xl p-6 flex flex-col justify-between space-y-5"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-50 to-indigo-100 border border-indigo-200/80 text-[#2563EB] flex items-center justify-center shrink-0">
                        <Bot className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="type-card-title text-[#0F172A]">
                          {ag.name}
                        </h3>
                        <p className="text-[14px] text-[#475569]">{ag.domain}</p>
                      </div>
                    </div>
                    <AgentStatusBadge status={ag.status} />
                  </div>

                  <p className="text-[16px] text-[#475569] leading-relaxed">
                    {ag.description}
                  </p>

                  <ul className="space-y-2">
                    {ag.capabilities.map((cap) => (
                      <li
                        key={cap}
                        className="flex items-center gap-2 text-[15px] text-[#0F172A]"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[var(--status-success)] shrink-0" />
                        <span>{cap}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-4 border-t border-slate-200/80 flex items-center justify-between text-[14px] text-[#475569] tabular-nums">
                  <span>
                    Runs: {ag.executions_total} ({ag.executions_succeeded} ok /{" "}
                    {ag.executions_failed} err)
                  </span>
                  <span className="text-[#059669] font-medium">Implemented</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Planned Extensions */}
      <section className="space-y-4">
        <div>
          <h2 className="type-section text-[#0F172A]">
            Planned Specialist Extensions
          </h2>
          <p className="type-body mt-1">
            Roadmap domain agents - marked Planned and disabled from live execution.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {plannedAgents.map((ag) => (
            <div
              key={ag.agent_key}
              className="card-gradient border border-slate-200/90 rounded-2xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[20px] font-medium text-[#0F172A]">
                  {ag.name}
                </span>
                <AgentStatusBadge status={ag.status} />
              </div>
              <p className="text-[14px] font-medium text-[#2563EB]">{ag.domain}</p>
              <p className="text-[15px] text-[#475569] leading-relaxed">
                {ag.description}
              </p>
              <div className="pt-3 border-t border-slate-200/80 flex items-center gap-1.5 text-[13px] text-[#64748B]">
                <Clock className="w-3.5 h-3.5" />
                Planned - Roadmap
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Verified Personnel Directory */}
      <section className="card-gradient border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-[#2563EB] shrink-0" />
            <div>
              <h2 className="type-card-title text-[#0F172A]">
                Verified Personnel Directory
              </h2>
              <p className="text-[15px] text-[#475569]">
                Agents can only assign specialists present in this persisted directory.
              </p>
            </div>
          </div>
          <span className="text-[15px] text-[#475569] tabular-nums">
            {personnel.length} specialists
          </span>
        </div>

        <div className="md:hidden divide-y divide-slate-200/70">
          {personnel.map((p) => (
            <div key={p.person_id} className="p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-medium text-[#2563EB] tabular-nums">
                  {p.person_id}
                </span>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[13px] font-medium border ${
                    p.available
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-slate-100 text-slate-600 border-slate-200"
                  }`}
                >
                  {p.available ? "On Shift" : "Unavailable"}
                </span>
              </div>
              <p className="text-[16px] font-medium text-[#0F172A]">
                {p.name} <span className="text-[#475569] font-normal">· {p.role}</span>
              </p>
              <p className="text-[13px] text-[#475569]">
                {p.department} · {p.shift}
              </p>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-[14px]">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[12px] uppercase tracking-wider text-[#64748B]">
                <th className="py-3 px-4 font-medium">ID</th>
                <th className="py-3 px-4 font-medium">Name</th>
                <th className="py-3 px-4 font-medium">Role</th>
                <th className="py-3 px-4 font-medium">Department</th>
                <th className="py-3 px-4 font-medium">Shift</th>
                <th className="py-3 px-4 font-medium">Availability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {personnel.map((p) => (
                <tr key={p.person_id} className="hover:bg-blue-50/40">
                  <td className="py-3 px-4 text-[#2563EB] font-medium tabular-nums">
                    {p.person_id}
                  </td>
                  <td className="py-3 px-4 font-medium text-[#0F172A]">{p.name}</td>
                  <td className="py-3 px-4 text-[#0F172A]">{p.role}</td>
                  <td className="py-3 px-4 text-[#475569]">{p.department}</td>
                  <td className="py-3 px-4 text-[14px] text-[#475569]">
                    {p.shift}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[13px] font-medium border ${
                        p.available
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-slate-100 text-slate-600 border-slate-200"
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
