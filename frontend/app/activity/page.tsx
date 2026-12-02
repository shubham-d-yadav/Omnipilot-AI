"use client";

import { useEffect, useState } from "react";
import { Activity, BellRing, Search } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { fetchActivity, fetchNotifications } from "@/lib/api";
import type { ActivityLogRecord, NotificationRecord } from "@/lib/types";
import { DeliveryBadge, StatusBadge } from "@/components/StatusBadges";

export default function ActivityLogsPage() {
  const { identity, liveRevision, globalSearch } = useApp();
  const [logs, setLogs] = useState<ActivityLogRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [agentFilter, setAgentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const effectiveSearch = search || globalSearch;

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [actRes, ntfRes] = await Promise.all([
          fetchActivity(identity, {
            page: 1,
            page_size: 100,
            agent: agentFilter || undefined,
            status: statusFilter || undefined,
            search: effectiveSearch || undefined,
          }),
          fetchNotifications(identity),
        ]);
        if (!active) return;
        setLogs(actRes.items);
        setTotal(actRes.total);
        setNotifications(ntfRes);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [identity, agentFilter, statusFilter, effectiveSearch, liveRevision]);

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="card-gradient border border-slate-200/90 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-3 flex-1 min-w-0">
          <div className="flex items-center bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 w-full sm:col-span-2 lg:w-72 shadow-2xs">
            <Search className="w-4 h-4 text-[#64748B] mr-2.5 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search action, incident ID, user..."
              className="bg-transparent text-[16px] text-[#0F172A] placeholder-[#94A3B8] focus:outline-none w-full min-w-0"
            />
          </div>
          <select
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value)}
            className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A] cursor-pointer shadow-2xs w-full lg:w-auto"
          >
            <option value="">All Agents</option>
            <option value="supervisor">supervisor</option>
            <option value="siteguard">siteguard</option>
            <option value="routesync">routesync</option>
            <option value="verification_engine">verification_engine</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A] cursor-pointer shadow-2xs w-full lg:w-auto"
          >
            <option value="">All Statuses</option>
            <option value="Succeeded">Succeeded</option>
            <option value="Awaiting Approval">Awaiting Approval</option>
            <option value="Failed">Failed</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
        <span className="text-[16px] text-[#475569] tabular-nums shrink-0">
          {total} audit events
        </span>
      </div>

      {/* Audit Log Table + Mobile Card List */}
      <div className="card-gradient border border-slate-200/90 rounded-2xl overflow-hidden">
        {loading && logs.length === 0 ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-11 bg-slate-100 animate-pulse rounded-lg" />
            ))}
          </div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center space-y-2.5">
            <Activity className="w-7 h-7 text-[#64748B] mx-auto" />
            <p className="text-[20px] font-medium text-[#0F172A]">No audit logs found</p>
            <p className="type-body">
              Every voice instruction, agent plan, approval decision, and database verification is recorded here.
            </p>
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-slate-200/70">
              {logs.map((ev) => (
                <div key={ev.event_id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[14px] font-medium text-[#2563EB] tabular-nums">
                      {ev.event_id}
                    </span>
                    <StatusBadge status={ev.status} />
                  </div>
                  <p className="text-[16px] font-medium text-[#0F172A]">{ev.action}</p>
                  <p className="text-[14px] text-[#475569] break-words">{ev.result}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#64748B]">
                    <span className="uppercase font-medium text-[#2563EB]">
                      {ev.agent} · {ev.user_name}
                    </span>
                    <span className="tabular-nums">
                      {new Date(ev.timestamp).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-[14px]">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[12px] uppercase tracking-wider text-[#64748B]">
                    <th className="py-3 px-4 font-medium">Event / Time</th>
                    <th className="py-3 px-4 font-medium">Agent / User</th>
                    <th className="py-3 px-4 font-medium">Action</th>
                    <th className="py-3 px-4 font-medium">Linked</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Result / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {logs.map((ev) => (
                    <tr key={ev.event_id} className="hover:bg-blue-50/40">
                      <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                        <p className="font-medium text-[#2563EB]">
                          {ev.event_id}
                        </p>
                        <p className="text-[12px] text-[#64748B]">
                          {new Date(ev.timestamp).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                          })}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="uppercase text-[#2563EB] font-medium">
                          {ev.agent}
                        </p>
                        <p className="text-[13px] text-[#475569]">{ev.user_name}</p>
                      </td>
                      <td className="py-3 px-4 font-medium text-[#0F172A] whitespace-nowrap">
                        {ev.action}
                      </td>
                      <td className="py-3 px-4 text-[13px] text-[#475569] whitespace-nowrap tabular-nums">
                        <div className="flex flex-col">
                          {ev.incident_id && <span>{ev.incident_id}</span>}
                          {ev.task_id && <span>{ev.task_id}</span>}
                          {ev.execution_id && (
                            <span className="text-[12px] text-[#64748B]">
                              {ev.execution_id}
                            </span>
                          )}
                          {!ev.incident_id && !ev.task_id && !ev.execution_id && "-"}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge status={ev.status} />
                      </td>
                      <td className="py-3 px-4 max-w-[280px]">
                        <p className="text-[#0F172A] break-words line-clamp-2" title={ev.result}>
                          {ev.result}
                        </p>
                        {ev.error_details && (
                          <p className="text-[13px] text-red-700 mt-1 break-words">
                            {ev.error_details}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Notifications Dispatch Ledger */}
      <div className="card-gradient border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200/80 flex items-center gap-3">
          <BellRing className="w-5 h-5 text-[#2563EB] shrink-0" />
          <div>
            <h2 className="type-card-title text-[#0F172A]">
              Notification Dispatch Ledger
            </h2>
            <p className="text-[15px] text-[#475569]">
              Notifications without an external webhook are recorded locally with simulated status.
            </p>
          </div>
        </div>
        {notifications.length === 0 ? (
          <p className="p-8 type-body text-center">
            No notifications recorded in {identity.scope} workspace.
          </p>
        ) : (
          <>
            <div className="md:hidden divide-y divide-slate-200/70">
              {notifications.map((n) => (
                <div key={n.notification_id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[14px] font-medium text-[#2563EB] tabular-nums">
                      {n.notification_id}
                    </span>
                    <DeliveryBadge status={n.delivery_status} />
                  </div>
                  <p className="text-[15px] font-medium text-[#0F172A]">
                    {n.recipient_name}{" "}
                    <span className="text-[#475569] font-normal">({n.recipient_role})</span>
                  </p>
                  <p className="text-[14px] text-[#0F172A]">{n.message}</p>
                  <p className="text-[12px] text-[#64748B]">{n.provider_note}</p>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-[14px]">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[12px] uppercase tracking-wider text-[#64748B]">
                    <th className="py-3 px-4 font-medium">ID</th>
                    <th className="py-3 px-4 font-medium">Recipient</th>
                    <th className="py-3 px-4 font-medium">Incident</th>
                    <th className="py-3 px-4 font-medium">Message</th>
                    <th className="py-3 px-4 font-medium">Delivery Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {notifications.map((n) => (
                    <tr key={n.notification_id} className="hover:bg-blue-50/40">
                      <td className="py-3 px-4 font-medium text-[#2563EB] whitespace-nowrap tabular-nums">
                        {n.notification_id}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-medium text-[#0F172A]">
                          {n.recipient_name}
                        </span>{" "}
                        <span className="text-[#475569]">({n.recipient_role})</span>
                      </td>
                      <td className="py-3 px-4 font-medium text-[#2563EB] whitespace-nowrap tabular-nums">
                        {n.incident_id || "-"}
                      </td>
                      <td className="py-3 px-4 text-[#0F172A]">{n.message}</td>
                      <td className="py-3 px-4">
                        <DeliveryBadge status={n.delivery_status} />
                        <p className="text-[12px] text-[#64748B] mt-1">
                          {n.provider_note}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
