"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckSquare, Plus, Search, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  createTask,
  fetchPersonnel,
  fetchTasks,
  updateTask,
} from "@/lib/api";
import type {
  PersonnelRecord,
  Severity,
  TaskRecord,
  TaskStatus,
} from "@/lib/types";
import {
  SeverityBadge,
  StatusBadge,
  VerificationBadge,
} from "@/components/StatusBadges";

export default function TasksPage() {
  const { identity, liveRevision, globalSearch, addToast, refreshSystemState } = useApp();
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [personnel, setPersonnel] = useState<PersonnelRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Severity>("Medium");
  const [assigneeId, setAssigneeId] = useState("");
  const [incidentId, setIncidentId] = useState("");

  const effectiveSearch = search || globalSearch;

  const loadData = useCallback(async () => {
    try {
      const [tRes, staff] = await Promise.all([
        fetchTasks(identity, {
          page: 1,
          page_size: 50,
          status: statusFilter || undefined,
          priority: priorityFilter || undefined,
          search: effectiveSearch || undefined,
        }),
        fetchPersonnel(identity),
      ]);
      setTasks(tRes.items);
      setPersonnel(staff);
    } catch (err) {
      addToast({
        title: "Failed to load tasks",
        description: err instanceof Error ? err.message : "API error",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [identity, statusFilter, priorityFilter, effectiveSearch, addToast]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [tRes, staff] = await Promise.all([
          fetchTasks(identity, {
            page: 1,
            page_size: 50,
            status: statusFilter || undefined,
            priority: priorityFilter || undefined,
            search: effectiveSearch || undefined,
          }),
          fetchPersonnel(identity),
        ]);
        if (!active) return;
        setTasks(tRes.items);
        setPersonnel(staff);
      } catch (err) {
        if (!active) return;
        addToast({
          title: "Failed to load tasks",
          description: err instanceof Error ? err.message : "API error",
          variant: "error",
        });
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [identity, statusFilter, priorityFilter, effectiveSearch, addToast, liveRevision]);

  const handleStatusChange = async (taskId: string, nextStatus: TaskStatus) => {
    try {
      await updateTask(identity, taskId, { status: nextStatus });
      addToast({
        title: "Task Updated",
        description: `${taskId} marked as ${nextStatus}`,
        variant: "success",
      });
      await loadData();
      await refreshSystemState();
    } catch (err) {
      addToast({
        title: "Task Update Failed",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await createTask(identity, {
        title,
        description,
        priority,
        assigned_person_id: assigneeId || null,
        incident_id: incidentId.trim() || null,
      });
      addToast({
        title: "Task Created & Verified",
        description: `${res.task.task_id} assigned cleanly`,
        variant: "success",
      });
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      setIncidentId("");
      setAssigneeId("");
      await loadData();
      await refreshSystemState();
    } catch (err) {
      addToast({
        title: "Failed to Create Task",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5 w-60">
            <Search className="w-3.5 h-3.5 text-[var(--ink-secondary)] mr-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search task ID, title, owner..."
              className="bg-transparent text-xs focus:outline-none w-full"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Assigned">Assigned</option>
            <option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option>
            <option value="Verified">Verified</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5 text-xs"
          >
            <option value="">All Priorities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[var(--accent-action)] text-white text-xs font-medium hover:bg-[var(--accent-action-hover)] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New Task
        </button>
      </div>

      <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg overflow-hidden">
        {loading && tasks.length === 0 ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 bg-[var(--surface-subtle)] animate-pulse rounded" />
            ))}
          </div>
        ) : tasks.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <CheckSquare className="w-6 h-6 text-[var(--ink-secondary)] mx-auto" />
            <p className="text-sm font-medium text-[var(--ink-primary)]">No corrective tasks yet</p>
            <p className="text-xs text-[var(--ink-secondary)]">
              Tasks created by SiteGuard, RouteSync, or manually appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 text-[11px] font-mono-tech uppercase text-[var(--ink-secondary)]">
                  <th className="py-2.5 px-4">Task ID</th>
                  <th className="py-2.5 px-4">Task</th>
                  <th className="py-2.5 px-4">Incident</th>
                  <th className="py-2.5 px-4">Priority</th>
                  <th className="py-2.5 px-4">Assignee</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Verification</th>
                  <th className="py-2.5 px-4">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-xs">
                {tasks.map((t) => (
                  <tr key={t.task_id} className="hover:bg-[var(--surface-subtle)]/50">
                    <td className="py-3 px-4 font-mono-tech font-medium text-[var(--brand-primary)] whitespace-nowrap">
                      {t.task_id}
                    </td>
                    <td className="py-3 px-4 min-w-[200px]">
                      <p className="font-medium text-[var(--ink-primary)]">{t.title}</p>
                      {t.description && (
                        <p className="text-[11px] text-[var(--ink-secondary)] line-clamp-1">
                          {t.description}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono-tech text-[var(--brand-primary)] whitespace-nowrap">
                      {t.incident_id || "—"}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <SeverityBadge severity={t.priority} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-medium text-[var(--ink-primary)]">
                        {t.assigned_person || "Unassigned"}
                      </p>
                      <p className="text-[11px] text-[var(--ink-secondary)]">
                        {t.assigned_department}
                      </p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <VerificationBadge status={t.verification_status} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <select
                        value={t.status}
                        onChange={(e) =>
                          handleStatusChange(t.task_id, e.target.value as TaskStatus)
                        }
                        className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2 py-1 text-xs cursor-pointer"
                      >
                        <option value="Pending">Pending</option>
                        <option value="Assigned">Assigned</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Completed">Completed</option>
                        <option value="Verified">Verified</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreate}
            className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg max-w-md w-full p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">Create Corrective Task</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-[var(--ink-secondary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-[var(--ink-secondary)] mb-1">Task Title *</label>
                <input
                  required
                  minLength={3}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-[var(--ink-secondary)] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-3 py-1.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[var(--ink-secondary)] mb-1">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as Severity)}
                    className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[var(--ink-secondary)] mb-1">Linked Incident ID</label>
                  <input
                    value={incidentId}
                    onChange={(e) => setIncidentId(e.target.value)}
                    placeholder="Optional INC-..."
                    className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[var(--ink-secondary)] mb-1">Assign Personnel</label>
                <select
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5"
                >
                  <option value="">Unassigned</option>
                  {personnel.map((p) => (
                    <option key={p.person_id} value={p.person_id}>
                      {p.name} ({p.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-3 py-1.5 rounded border border-[var(--border-hairline)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded bg-[var(--accent-action)] text-white font-medium cursor-pointer"
              >
                Create Task
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
