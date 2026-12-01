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
      <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5 w-64">
            <Search className="w-3.5 h-3.5 text-[var(--ink-secondary)] mr-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search action, incident ID, user..."
              className="bg-transparent text-xs focus:outline-none w-full"
            />
          </div>
          <select
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value)}
            className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5 text-xs"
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
            className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="Succeeded">Succeeded</option>
            <option value="Awaiting Approval">Awaiting Approval</option>
            <option value="Failed">Failed</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
        <span className="font-mono-tech text-xs text-[var(--ink-secondary)]">
          {total} audit events
        </span>
      </div>

      {/* Audit Log Table */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg overflow-hidden">
        {loading && logs.length === 0 ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-9 bg-[var(--surface-subtle)] animate-pulse rounded" />
            ))}
          </div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Activity className="w-6 h-6 text-[var(--ink-secondary)] mx-auto" />
            <p className="text-sm font-medium text-[var(--ink-primary)]">No audit logs found</p>
            <p className="text-xs text-[var(--ink-secondary)]">
              Every voice instruction, agent plan, approval decision, and database verification is recorded here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 text-[11px] font-mono-tech uppercase text-[var(--ink-secondary)]">
                  <th className="py-2.5 px-3">Event / Time</th>
                  <th className="py-2.5 px-3">Agent / User</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Linked</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Result / Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {logs.map((ev) => (
                  <tr key={ev.event_id} className="hover:bg-[var(--surface-subtle)]/50">
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <p className="font-mono-tech font-medium text-[var(--brand-primary)]">
                        {ev.event_id}
                      </p>
                      <p className="font-mono-tech text-[10px] text-[var(--ink-secondary)]">
                        {new Date(ev.timestamp).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <p className="font-mono-tech uppercase text-[var(--brand-primary)] font-medium">
                        {ev.agent}
                      </p>
                      <p className="text-[11px] text-[var(--ink-secondary)]">{ev.user_name}</p>
                    </td>
                    <td className="py-2.5 px-3 font-medium text-[var(--ink-primary)] whitespace-nowrap">
                      {ev.action}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tech text-[11px] text-[var(--ink-secondary)] whitespace-nowrap">
                      <div className="flex flex-col">
                        {ev.incident_id && <span>{ev.incident_id}</span>}
                        {ev.task_id && <span>{ev.task_id}</span>}
                        {ev.execution_id && (
                          <span className="text-[10px] text-[var(--ink-secondary)]/80">
                            {ev.execution_id}
                          </span>
                        )}
                        {!ev.incident_id && !ev.task_id && !ev.execution_id && "—"}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <StatusBadge status={ev.status} />
                    </td>
                    <td className="py-2.5 px-3 max-w-[260px]">
                      <p className="text-[var(--ink-primary)] break-words line-clamp-2" title={ev.result}>
                        {ev.result}
                      </p>
                      {ev.error_details && (
                        <p className="font-mono-tech text-[11px] text-[var(--status-critical)] mt-0.5 break-words">
                          {ev.error_details}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Notifications Dispatch Ledger */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center gap-2">
          <BellRing className="w-4 h-4 text-[var(--brand-primary)]" />
          <div>
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
              Notification Dispatch Ledger
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Notifications without a configured external webhook are explicitly marked as simulated.
            </p>
          </div>
        </div>
        {notifications.length === 0 ? (
          <p className="p-6 text-xs text-[var(--ink-secondary)] text-center">
            No notifications recorded in {identity.scope} workspace.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 text-[11px] font-mono-tech uppercase text-[var(--ink-secondary)]">
                  <th className="py-2.5 px-4">ID</th>
                  <th className="py-2.5 px-4">Recipient</th>
                  <th className="py-2.5 px-4">Incident</th>
                  <th className="py-2.5 px-4">Message</th>
                  <th className="py-2.5 px-4">Delivery Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {notifications.map((n) => (
                  <tr key={n.notification_id}>
                    <td className="py-2.5 px-4 font-mono-tech text-[var(--brand-primary)] whitespace-nowrap">
                      {n.notification_id}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="font-medium text-[var(--ink-primary)]">
                        {n.recipient_name}
                      </span>{" "}
                      <span className="text-[var(--ink-secondary)]">({n.recipient_role})</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono-tech text-[var(--brand-primary)] whitespace-nowrap">
                      {n.incident_id || "—"}
                    </td>
                    <td className="py-2.5 px-4 text-[var(--ink-primary)]">{n.message}</td>
                    <td className="py-2.5 px-4">
                      <DeliveryBadge status={n.delivery_status} />
                      <p className="text-[10px] text-[var(--ink-secondary)] mt-0.5">
                        {n.provider_note}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
