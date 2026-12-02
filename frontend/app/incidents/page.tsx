"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  createIncident,
  fetchIncidents,
  fetchPersonnel,
  fetchTasks,
  updateIncident,
} from "@/lib/api";
import type {
  ExecutionRecord,
  IncidentRecord,
  IncidentStatus,
  PersonnelRecord,
  Severity,
  TaskRecord,
} from "@/lib/types";
import {
  SeverityBadge,
  StatusBadge,
  VerificationBadge,
} from "@/components/StatusBadges";
import { ExecutionTimeline } from "@/components/ExecutionTimeline";

// Small helper because fetchExecution wasn't exported yet - use fetchExecutions or inline
async function loadExecutionById(
  identity: Parameters<typeof fetchTasks>[0],
  executionId: string
): Promise<ExecutionRecord | null> {
  const { API_BASE_URL } = await import("@/lib/api");
  const res = await fetch(`${API_BASE_URL}/api/executions/${executionId}`, {
    headers: {
      "X-Org-Id": identity.orgId,
      "X-User-Id": identity.userId,
      "X-User-Name": identity.userName,
      "X-User-Role": identity.userRole,
      "X-Workspace-Scope": identity.scope,
    },
  });
  if (!res.ok) return null;
  return res.json();
}

export default function IncidentsPage() {
  const { identity, liveRevision, globalSearch, addToast, refreshSystemState } = useApp();

  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [loading, setLoading] = useState(true);

  const [personnel, setPersonnel] = useState<PersonnelRecord[]>([]);
  const [selected, setSelected] = useState<IncidentRecord | null>(null);
  const [linkedTasks, setLinkedTasks] = useState<TaskRecord[]>([]);
  const [linkedExec, setLinkedExec] = useState<ExecutionRecord | null>(null);
  const [editStatus, setEditStatus] = useState<IncidentStatus>("Reported");
  const [editAssignee, setEditAssignee] = useState("");
  const [editCorrective, setEditCorrective] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newLocation, setNewLocation] = useState("");
  const [newBlock, setNewBlock] = useState("");
  const [newFloor, setNewFloor] = useState("");
  const [newCategory, setNewCategory] = useState("Electrical Hazard");
  const [newSeverity, setNewSeverity] = useState<Severity>("High");
  const [newAssignee, setNewAssignee] = useState("");
  const [creating, setCreating] = useState(false);

  const effectiveSearch = search || globalSearch;

  const loadData = useCallback(async () => {
    try {
      const [incRes, staff] = await Promise.all([
        fetchIncidents(identity, {
          page,
          page_size: 15,
          search: effectiveSearch || undefined,
          severity: severityFilter || undefined,
          status: statusFilter || undefined,
          location: locationFilter || undefined,
          sort_by: "created_at",
          sort_order: sortOrder,
        }),
        fetchPersonnel(identity),
      ]);
      setIncidents(incRes.items);
      setTotal(incRes.total);
      setTotalPages(incRes.total_pages);
      setPersonnel(staff);
    } catch (err) {
      addToast({
        title: "Failed to load incidents",
        description: err instanceof Error ? err.message : "API error",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [
    identity,
    page,
    effectiveSearch,
    severityFilter,
    statusFilter,
    locationFilter,
    sortOrder,
    addToast,
  ]);

  const openDetail = useCallback(
    async (inc: IncidentRecord) => {
      setSelected(inc);
      setEditStatus(inc.status);
      setEditAssignee(inc.assigned_person_id || "");
      setEditCorrective(inc.corrective_action || "");
      setLinkedTasks([]);
      setLinkedExec(null);
      try {
        const tRes = await fetchTasks(identity, { incident_id: inc.incident_id, page_size: 20 });
        setLinkedTasks(tRes.items);
        if (inc.execution_id) {
          const ex = await loadExecutionById(identity, inc.execution_id);
          setLinkedExec(ex);
        }
      } catch {
        // ignore supplementary fetch failure
      }
    },
    [identity]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [incRes, staff] = await Promise.all([
          fetchIncidents(identity, {
            page,
            page_size: 15,
            search: effectiveSearch || undefined,
            severity: severityFilter || undefined,
            status: statusFilter || undefined,
            location: locationFilter || undefined,
            sort_by: "created_at",
            sort_order: sortOrder,
          }),
          fetchPersonnel(identity),
        ]);
        if (!active) return;
        setIncidents(incRes.items);
        setTotal(incRes.total);
        setTotalPages(incRes.total_pages);
        setPersonnel(staff);

        const targetId = new URLSearchParams(window.location.search).get("id");
        if (targetId) {
          const match = incRes.items.find((item) => item.incident_id === targetId);
          if (match) openDetail(match);
        }
      } catch (err) {
        if (!active) return;
        addToast({
          title: "Failed to load incidents",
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
  }, [
    identity,
    page,
    effectiveSearch,
    severityFilter,
    statusFilter,
    locationFilter,
    sortOrder,
    addToast,
    liveRevision,
    openDetail,
  ]);

  const handleSaveDetail = async () => {
    if (!selected) return;
    setSavingEdit(true);
    try {
      const updated = await updateIncident(identity, selected.incident_id, {
        status: editStatus,
        assigned_person_id: editAssignee || null,
        corrective_action: editCorrective,
      });
      setSelected(updated);
      addToast({
        title: "Incident Updated & Verified",
        description: `${updated.incident_id} status is now ${updated.status}`,
        variant: "success",
      });
      await loadData();
      await refreshSystemState();
    } catch (err) {
      addToast({
        title: "Update Failed",
        description: err instanceof Error ? err.message : "Permission or validation error",
        variant: "error",
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await createIncident(identity, {
        title: newTitle,
        description: newDesc,
        location: newLocation,
        building_block: newBlock,
        floor: newFloor,
        hazard_category: newCategory,
        severity: newSeverity,
        assigned_person_id: newAssignee || null,
      });
      addToast({
        title: "Incident Registered & Verified",
        description: `${res.incident.incident_id}: ${res.verification_summary}`,
        variant: "success",
      });
      setCreateOpen(false);
      setNewTitle("");
      setNewDesc("");
      setNewLocation("");
      setNewBlock("");
      setNewFloor("");
      setNewAssignee("");
      await loadData();
      await refreshSystemState();
    } catch (err) {
      addToast({
        title: "Failed to Create Incident",
        description: err instanceof Error ? err.message : "Validation error",
        variant: "error",
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="card-gradient border border-slate-200/90 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-3 flex-1 min-w-0">
          <div className="flex items-center bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 w-full lg:w-64 shadow-2xs">
            <Search className="w-4 h-4 text-[#64748B] mr-2.5 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search title, ID, owner..."
              className="bg-transparent text-[16px] text-[#0F172A] placeholder-[#94A3B8] focus:outline-none w-full min-w-0"
            />
          </div>

          <input
            type="text"
            value={locationFilter}
            onChange={(e) => {
              setPage(1);
              setLocationFilter(e.target.value);
            }}
            placeholder="Filter location (e.g. Block C)"
            className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A] placeholder-[#94A3B8] w-full lg:w-52 focus:outline-none shadow-2xs"
          />

          <select
            value={severityFilter}
            onChange={(e) => {
              setPage(1);
              setSeverityFilter(e.target.value);
            }}
            className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A] cursor-pointer shadow-2xs w-full lg:w-auto"
          >
            <option value="">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A] cursor-pointer shadow-2xs w-full lg:w-auto"
          >
            <option value="">All Statuses</option>
            <option value="Reported">Reported</option>
            <option value="Awaiting Approval">Awaiting Approval</option>
            <option value="Assigned">Assigned</option>
            <option value="In Progress">In Progress</option>
            <option value="Resolved">Resolved</option>
            <option value="Verified">Verified</option>
            <option value="Rejected">Rejected</option>
          </select>

          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as "desc" | "asc")}
            className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A] cursor-pointer shadow-2xs w-full sm:col-span-2 lg:w-auto"
          >
            <option value="desc">Newest First</option>
            <option value="asc">Oldest First</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-action text-white text-[16px] font-medium shadow-xs cursor-pointer w-full lg:w-auto shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Incident
        </button>
      </div>

      {/* Table (Desktop/Tablet) + Mobile Card List */}
      <div className="card-gradient border border-slate-200/90 rounded-2xl overflow-hidden">
        {loading && incidents.length === 0 ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-11 bg-slate-100 animate-pulse rounded-lg" />
            ))}
          </div>
        ) : incidents.length === 0 ? (
          <div className="p-12 text-center space-y-2.5">
            <ShieldAlert className="w-7 h-7 text-[#64748B] mx-auto" />
            <p className="text-[20px] font-medium text-[#0F172A]">No matching incidents</p>
            <p className="type-body">
              Adjust your filters or register a new incident via Voice Command.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-200/70">
              {incidents.map((inc) => (
                <button
                  key={inc.incident_id}
                  type="button"
                  onClick={() => openDetail(inc)}
                  className={`w-full text-left p-4 space-y-2.5 hover:bg-blue-50/40 transition-colors cursor-pointer ${
                    inc.severity === "Critical" ? "border-l-4 border-l-[var(--status-critical)]" : ""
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
                    <p className="text-[16px] font-medium text-[#0F172A] leading-snug">
                      {inc.title}
                    </p>
                    <p className="text-[14px] text-[#475569] mt-0.5">
                      {inc.location}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#475569]">
                    <span>
                      {inc.assigned_person || "Unassigned"} · {inc.assigned_agent}
                    </span>
                    <VerificationBadge status={inc.verification_status} />
                  </div>
                </button>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[12px] uppercase tracking-wider text-[#64748B]">
                    <th className="py-3 px-3 font-medium">ID</th>
                    <th className="py-3 px-3 font-medium">Title &amp; Category</th>
                    <th className="py-3 px-3 font-medium">Location</th>
                    <th className="py-3 px-3 font-medium">Severity</th>
                    <th className="py-3 px-3 font-medium">Assigned</th>
                    <th className="py-3 px-3 font-medium">Status</th>
                    <th className="py-3 px-3 font-medium">Verification</th>
                    <th className="py-3 px-3 font-medium">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 text-[14px]">
                  {incidents.map((inc) => (
                    <tr
                      key={inc.incident_id}
                      onClick={() => openDetail(inc)}
                      className={`cursor-pointer hover:bg-blue-50/40 transition-colors ${
                        inc.severity === "Critical" ? "border-l-2 border-l-[var(--status-critical)]" : ""
                      }`}
                    >
                      <td className="py-3.5 px-3 font-medium text-[#2563EB] whitespace-nowrap tabular-nums">
                        {inc.incident_id}
                      </td>
                      <td className="py-3.5 px-3 max-w-[200px]">
                        <p className="font-medium text-[#0F172A] line-clamp-2">{inc.title}</p>
                        <p className="text-[13px] text-[#475569]">{inc.hazard_category}</p>
                      </td>
                      <td className="py-3.5 px-3 text-[#0F172A] max-w-[180px]">
                        {inc.location}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <SeverityBadge severity={inc.severity} />
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <p className="font-medium text-[#0F172A]">
                          {inc.assigned_person || "Unassigned"}
                        </p>
                        <p className="text-[12px] text-[#64748B] uppercase">
                          {inc.assigned_agent}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <StatusBadge status={inc.status} />
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <VerificationBadge status={inc.verification_status} />
                      </td>
                      <td className="py-3.5 px-3 text-[13px] text-[#475569] whitespace-nowrap tabular-nums">
                        {new Date(inc.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Pagination */}
        <div className="px-5 py-3.5 border-t border-slate-200/80 flex items-center justify-between text-[14px] text-[#475569]">
          <span>
            Showing {incidents.length} of {total} incidents
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[#0F172A] text-[14px] font-medium disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <span className="tabular-nums text-[#0F172A]">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[#0F172A] text-[14px] font-medium disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Detail Slide-Over */}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-gradient-to-b from-white via-[#F7F9FF] to-[#F5F2FF] h-full overflow-y-auto border-l border-slate-200 p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[14px] font-medium text-[#1D4ED8] bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-md tabular-nums">
                    {selected.incident_id}
                  </span>
                  <SeverityBadge severity={selected.severity} />
                  <VerificationBadge status={selected.verification_status} />
                </div>
                <h2 className="type-card-title text-[#0F172A] mt-3">
                  {selected.title}
                </h2>
                <p className="text-[15px] text-[#475569] mt-1">
                  {selected.location} · Reported by {selected.reported_by}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-2 rounded-lg border border-slate-200 bg-white text-[#0F172A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="card-gradient border border-slate-200/90 rounded-2xl p-5 space-y-4">
              <p className="text-[17px] text-[#0F172A] leading-relaxed">{selected.description}</p>
              <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-200/80 text-[15px]">
                <div>
                  <span className="text-[#64748B] block text-[13px]">Department</span>
                  <span className="font-medium text-[#0F172A]">
                    {selected.assigned_department}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block text-[13px]">Verification Notes</span>
                  <span className="text-[14px] text-emerald-700 font-medium">
                    {selected.verification_notes || "Verified"}
                  </span>
                </div>
              </div>
            </div>

            {/* Editable Controls (Supervisor/Admin) */}
            <div className="card-gradient border border-slate-200/90 rounded-2xl p-5 space-y-4">
              <h3 className="text-[18px] font-medium text-[#0F172A]">
                Update Incident &amp; Assignment
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[14px] text-[#475569] mb-1.5">
                    Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as IncidentStatus)}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A]"
                  >
                    <option value="Reported">Reported</option>
                    <option value="Awaiting Approval">Awaiting Approval</option>
                    <option value="Assigned">Assigned</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Resolved">Resolved</option>
                    <option value="Verified">Verified</option>
                    <option value="Rejected">Rejected</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[14px] text-[#475569] mb-1.5">
                    Assigned Specialist
                  </label>
                  <select
                    value={editAssignee}
                    onChange={(e) => setEditAssignee(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A]"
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
              <div>
                <label className="block text-[14px] text-[#475569] mb-1.5">
                  Corrective Action Plan
                </label>
                <textarea
                  rows={2}
                  value={editCorrective}
                  onChange={(e) => setEditCorrective(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A]"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={handleSaveDetail}
                  className="px-5 py-2.5 rounded-xl bg-gradient-brand text-white text-[16px] font-medium shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {savingEdit ? "Saving & Verifying..." : "Save Changes"}
                </button>
              </div>
            </div>

            {/* Linked Tasks */}
            <div className="card-gradient border border-slate-200/90 rounded-2xl p-5 space-y-3">
              <h3 className="text-[18px] font-medium text-[#0F172A]">
                Linked Corrective Tasks ({linkedTasks.length})
              </h3>
              {linkedTasks.length === 0 ? (
                <p className="text-[15px] text-[#475569]">No tasks linked to this incident.</p>
              ) : (
                linkedTasks.map((t) => (
                  <div
                    key={t.task_id}
                    className="flex items-center justify-between border border-slate-200/80 bg-white rounded-xl px-4 py-3 text-[15px]"
                  >
                    <div>
                      <span className="text-[#2563EB] font-medium mr-2 tabular-nums">
                        {t.task_id}
                      </span>
                      <span className="font-medium text-[#0F172A]">{t.title}</span>
                      <p className="text-[13px] text-[#475569] mt-0.5">
                        Owner: {t.assigned_person || "Unassigned"}
                      </p>
                    </div>
                    <StatusBadge status={t.status} />
                  </div>
                ))
              )}
            </div>

            {linkedExec && (
              <ExecutionTimeline
                execution={linkedExec}
                onUpdated={(ex) => setLinkedExec(ex)}
              />
            )}
          </div>
        </div>
      )}

      {/* Create Incident Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreate}
            className="card-gradient border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-4">
              <h2 className="type-card-title text-[#0F172A]">
                Register New Incident
              </h2>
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
                <label className="block text-[#475569] mb-1.5">Title *</label>
                <input
                  required
                  minLength={3}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Exposed electrical conduit"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-[#475569] mb-1.5">Description *</label>
                <textarea
                  required
                  minLength={5}
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Detailed hazard description..."
                  className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A]"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-3 sm:col-span-1">
                  <label className="block text-[#475569] mb-1.5">Block</label>
                  <input
                    value={newBlock}
                    onChange={(e) => setNewBlock(e.target.value)}
                    placeholder="Block C"
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-[16px] text-[#0F172A]"
                  />
                </div>
                <div className="col-span-3 sm:col-span-1">
                  <label className="block text-[#475569] mb-1.5">Floor</label>
                  <input
                    value={newFloor}
                    onChange={(e) => setNewFloor(e.target.value)}
                    placeholder="2nd Floor"
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-[16px] text-[#0F172A]"
                  />
                </div>
                <div className="col-span-3 sm:col-span-1">
                  <label className="block text-[#475569] mb-1.5">Severity</label>
                  <select
                    value={newSeverity}
                    onChange={(e) => setNewSeverity(e.target.value as Severity)}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-[16px] text-[#0F172A]"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[#475569] mb-1.5">Full Location *</label>
                <input
                  required
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  placeholder="Block C, 2nd Floor near Staircase"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#475569] mb-1.5">Category</label>
                  <input
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block text-[#475569] mb-1.5">Assign Specialist</label>
                  <select
                    value={newAssignee}
                    onChange={(e) => setNewAssignee(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-[16px] text-[#0F172A]"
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
                disabled={creating}
                className="px-5 py-2.5 rounded-xl bg-gradient-action text-white text-[16px] font-medium shadow-xs disabled:opacity-50 cursor-pointer"
              >
                {creating ? "Creating..." : "Register Incident"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
