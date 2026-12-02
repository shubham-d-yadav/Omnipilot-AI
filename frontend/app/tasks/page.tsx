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
    <div className="space-y-6">
      <div className="card-gradient border border-slate-200/90 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-3 flex-1 min-w-0">
          <div className="flex items-center bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 w-full sm:col-span-2 lg:w-64 shadow-2xs">
            <Search className="w-4 h-4 text-[#64748B] mr-2.5 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search task ID, title, owner..."
              className="bg-transparent text-[16px] text-[#0F172A] placeholder-[#94A3B8] focus:outline-none w-full min-w-0"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A] cursor-pointer shadow-2xs w-full lg:w-auto"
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
            className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A] cursor-pointer shadow-2xs w-full lg:w-auto"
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
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-action text-white text-[16px] font-medium shadow-xs cursor-pointer w-full lg:w-auto shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Task
        </button>
      </div>

      <div className="card-gradient border border-slate-200/90 rounded-2xl overflow-hidden">
        {loading && tasks.length === 0 ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-11 bg-slate-100 animate-pulse rounded-lg" />
            ))}
          </div>
        ) : tasks.length === 0 ? (
          <div className="p-12 text-center space-y-2.5">
            <CheckSquare className="w-7 h-7 text-[#64748B] mx-auto" />
            <p className="text-[20px] font-medium text-[#0F172A]">No corrective tasks yet</p>
            <p className="type-body">
              Tasks created by SiteGuard, RouteSync, or manually appear here.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-200/70">
              {tasks.map((t) => (
                <div key={t.task_id} className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] font-medium text-[#2563EB] tabular-nums">
                        {t.task_id}
                      </span>
                      {t.incident_id && (
                        <span className="text-[13px] text-[#64748B] tabular-nums">
                          · {t.incident_id}
                        </span>
                      )}
                    </div>
                    <SeverityBadge severity={t.priority} />
                  </div>
                  <div>
                    <p className="text-[16px] font-medium text-[#0F172A] leading-snug">
                      {t.title}
                    </p>
                    <p className="text-[14px] text-[#475569] mt-0.5">
                      {t.assigned_person || "Unassigned"} · {t.assigned_department}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={t.status} />
                      <VerificationBadge status={t.verification_status} />
                    </div>
                    <select
                      value={t.status}
                      onChange={(e) =>
                        handleStatusChange(t.task_id, e.target.value as TaskStatus)
                      }
                      className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-[14px] text-[#0F172A] cursor-pointer shadow-2xs"
                    >
                      <option value="Pending">Pending</option>
                      <option value="Assigned">Assigned</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                      <option value="Verified">Verified</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[12px] uppercase tracking-wider text-[#64748B]">
                    <th className="py-3 px-3 font-medium">Task ID</th>
                    <th className="py-3 px-3 font-medium">Task</th>
                    <th className="py-3 px-3 font-medium">Incident</th>
                    <th className="py-3 px-3 font-medium">Priority</th>
                    <th className="py-3 px-3 font-medium">Assignee</th>
                    <th className="py-3 px-3 font-medium">Status</th>
                    <th className="py-3 px-3 font-medium">Verification</th>
                    <th className="py-3 px-3 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 text-[14px]">
                  {tasks.map((t) => (
                    <tr key={t.task_id} className="hover:bg-blue-50/40">
                      <td className="py-3.5 px-3 font-medium text-[#2563EB] whitespace-nowrap tabular-nums">
                        {t.task_id}
                      </td>
                      <td className="py-3.5 px-3 max-w-[210px]">
                        <p className="font-medium text-[#0F172A] line-clamp-2">{t.title}</p>
                        {t.description && (
                          <p className="text-[13px] text-[#475569] line-clamp-1">
                            {t.description}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-3 font-medium text-[#2563EB] whitespace-nowrap tabular-nums">
                        {t.incident_id || "-"}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <SeverityBadge severity={t.priority} />
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <p className="font-medium text-[#0F172A]">
                          {t.assigned_person || "Unassigned"}
                        </p>
                        <p className="text-[13px] text-[#475569]">
                          {t.assigned_department}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <StatusBadge status={t.status} />
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <VerificationBadge status={t.verification_status} />
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <select
                          value={t.status}
                          onChange={(e) =>
                            handleStatusChange(t.task_id, e.target.value as TaskStatus)
                          }
                          className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-[14px] text-[#0F172A] cursor-pointer shadow-2xs"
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
          </>
        )}
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreate}
            className="card-gradient border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-4">
              <h2 className="type-card-title text-[#0F172A]">Create Corrective Task</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-[15px]">
              <div>
                <label className="block text-[#475569] mb-1.5">Task Title *</label>
                <input
                  required
                  minLength={3}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-[#475569] mb-1.5">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#475569] mb-1.5">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as Severity)}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-[16px] text-[#0F172A]"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[#475569] mb-1.5">Linked Incident ID</label>
                  <input
                    value={incidentId}
                    onChange={(e) => setIncidentId(e.target.value)}
                    placeholder="Optional INC-..."
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-[16px] text-[#0F172A]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[#475569] mb-1.5">Assign Personnel</label>
                <select
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-[16px] text-[#0F172A]"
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
            <div className="flex justify-end gap-3 pt-3 border-t border-slate-200/80">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-[16px] font-medium text-[#0F172A] hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-gradient-action text-white text-[16px] font-medium shadow-xs cursor-pointer"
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
