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

// Small helper because fetchExecution wasn't exported yet — let's use fetchExecutions or inline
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
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="flex items-center bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5 w-60">
            <Search className="w-3.5 h-3.5 text-[var(--ink-secondary)] mr-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search title, ID, owner..."
              className="bg-transparent text-xs text-[var(--ink-primary)] focus:outline-none w-full"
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
            className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5 text-xs text-[var(--ink-primary)] w-44 focus:outline-none"
          />

          <select
            value={severityFilter}
            onChange={(e) => {
              setPage(1);
              setSeverityFilter(e.target.value);
            }}
            className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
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
            className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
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
            className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
          >
            <option value="desc">Newest First</option>
            <option value="asc">Oldest First</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[var(--accent-action)] text-white text-xs font-medium hover:bg-[var(--accent-action-hover)] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New Incident
        </button>
      </div>

      {/* Table */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg overflow-hidden">
        {loading && incidents.length === 0 ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 bg-[var(--surface-subtle)] animate-pulse rounded" />
            ))}
          </div>
        ) : incidents.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <ShieldAlert className="w-6 h-6 text-[var(--ink-secondary)] mx-auto" />
            <p className="text-sm font-medium text-[var(--ink-primary)]">No matching incidents</p>
            <p className="text-xs text-[var(--ink-secondary)]">
              Adjust your filters or register a new incident via Voice Command.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 text-[11px] font-mono-tech uppercase text-[var(--ink-secondary)]">
                  <th className="py-2.5 px-4">ID</th>
                  <th className="py-2.5 px-4">Title &amp; Category</th>
                  <th className="py-2.5 px-4">Location</th>
                  <th className="py-2.5 px-4">Severity</th>
                  <th className="py-2.5 px-4">Assigned</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Verification</th>
                  <th className="py-2.5 px-4">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-xs">
                {incidents.map((inc) => (
                  <tr
                    key={inc.incident_id}
                    onClick={() => openDetail(inc)}
                    className={`cursor-pointer hover:bg-[var(--surface-subtle)]/60 transition-colors ${
                      inc.severity === "Critical" ? "border-l-2 border-l-[var(--status-critical)]" : ""
                    }`}
                  >
                    <td className="py-3 px-4 font-mono-tech font-medium text-[var(--brand-primary)] whitespace-nowrap">
                      {inc.incident_id}
                    </td>
                    <td className="py-3 px-4 min-w-[200px]">
                      <p className="font-medium text-[var(--ink-primary)]">{inc.title}</p>
                      <p className="text-[11px] text-[var(--ink-secondary)]">{inc.hazard_category}</p>
                    </td>
                    <td className="py-3 px-4 text-[var(--ink-primary)] whitespace-nowrap">
                      {inc.location}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <SeverityBadge severity={inc.severity} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-medium text-[var(--ink-primary)]">
                        {inc.assigned_person || "Unassigned"}
                      </p>
                      <p className="text-[11px] font-mono-tech text-[var(--ink-secondary)] uppercase">
                        {inc.assigned_agent}
                      </p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusBadge status={inc.status} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <VerificationBadge status={inc.verification_status} />
                    </td>
                    <td className="py-3 px-4 font-mono-tech text-[11px] text-[var(--ink-secondary)] whitespace-nowrap">
                      {new Date(inc.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs text-[var(--ink-secondary)]">
          <span>
            Showing {incidents.length} of {total} incidents
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-2.5 py-1 rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <span className="font-mono-tech">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-2.5 py-1 rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Detail Slide-Over */}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-[var(--surface-subtle)] h-full overflow-y-auto border-l border-[var(--border-hairline)] p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono-tech text-xs font-semibold text-[var(--brand-primary)] bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm px-2 py-0.5 rounded">
                    {selected.incident_id}
                  </span>
                  <SeverityBadge severity={selected.severity} />
                  <VerificationBadge status={selected.verification_status} />
                </div>
                <h2 className="text-base font-semibold text-[var(--ink-primary)] mt-2">
                  {selected.title}
                </h2>
                <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                  {selected.location} · Reported by {selected.reported_by}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1.5 rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg p-4 space-y-3 text-xs">
              <p className="text-[var(--ink-primary)] leading-relaxed">{selected.description}</p>
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[var(--border-hairline)]">
                <div>
                  <span className="text-[var(--ink-secondary)] block">Department</span>
                  <span className="font-medium text-[var(--ink-primary)]">
                    {selected.assigned_department}
                  </span>
                </div>
                <div>
                  <span className="text-[var(--ink-secondary)] block">Verification Notes</span>
                  <span className="font-mono-tech text-[11px] text-[var(--status-success)]">
                    {selected.verification_notes || "Verified"}
                  </span>
                </div>
              </div>
            </div>

            {/* Editable Controls (Supervisor/Admin) */}
            <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                Update Incident &amp; Assignment
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[var(--ink-secondary)] mb-1">
                    Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as IncidentStatus)}
                    className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5 text-xs"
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
                  <label className="block text-[11px] text-[var(--ink-secondary)] mb-1">
                    Assigned Specialist
                  </label>
                  <select
                    value={editAssignee}
                    onChange={(e) => setEditAssignee(e.target.value)}
                    className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5 text-xs"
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
                <label className="block text-[11px] text-[var(--ink-secondary)] mb-1">
                  Corrective Action Plan
                </label>
                <textarea
                  rows={2}
                  value={editCorrective}
                  onChange={(e) => setEditCorrective(e.target.value)}
                  className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={handleSaveDetail}
                  className="px-3.5 py-1.5 rounded bg-[var(--brand-navy)] text-white text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {savingEdit ? "Saving & Verifying..." : "Save Changes"}
                </button>
              </div>
            </div>

            {/* Linked Tasks */}
            <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg p-4 space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                Linked Corrective Tasks ({linkedTasks.length})
              </h3>
              {linkedTasks.length === 0 ? (
                <p className="text-xs text-[var(--ink-secondary)]">No tasks linked to this incident.</p>
              ) : (
                linkedTasks.map((t) => (
                  <div
                    key={t.task_id}
                    className="flex items-center justify-between border border-[var(--border-hairline)] rounded px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-mono-tech text-[var(--brand-primary)] mr-2">
                        {t.task_id}
                      </span>
                      <span className="font-medium text-[var(--ink-primary)]">{t.title}</span>
                      <p className="text-[11px] text-[var(--ink-secondary)]">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreate}
            className="bg-[var(--surface-card)] border border-[var(--border-hairline)] shadow-sm rounded-lg max-w-lg w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                Register New Incident
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[var(--ink-secondary)] mb-1">Title *</label>
                <input
                  required
                  minLength={3}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Exposed electrical conduit"
                  className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-[var(--ink-secondary)] mb-1">Description *</label>
                <textarea
                  required
                  minLength={5}
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Detailed hazard description..."
                  className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-3 py-1.5"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-3 sm:col-span-1">
                  <label className="block text-[var(--ink-secondary)] mb-1">Block</label>
                  <input
                    value={newBlock}
                    onChange={(e) => setNewBlock(e.target.value)}
                    placeholder="Block C"
                    className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5"
                  />
                </div>
                <div className="col-span-3 sm:col-span-1">
                  <label className="block text-[var(--ink-secondary)] mb-1">Floor</label>
                  <input
                    value={newFloor}
                    onChange={(e) => setNewFloor(e.target.value)}
                    placeholder="2nd Floor"
                    className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5"
                  />
                </div>
                <div className="col-span-3 sm:col-span-1">
                  <label className="block text-[var(--ink-secondary)] mb-1">Severity</label>
                  <select
                    value={newSeverity}
                    onChange={(e) => setNewSeverity(e.target.value as Severity)}
                    className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[var(--ink-secondary)] mb-1">Full Location *</label>
                <input
                  required
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  placeholder="Block C, 2nd Floor near Staircase"
                  className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-3 py-1.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[var(--ink-secondary)] mb-1">Category</label>
                  <input
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[var(--ink-secondary)] mb-1">Assign Specialist</label>
                  <select
                    value={newAssignee}
                    onChange={(e) => setNewAssignee(e.target.value)}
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
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-3 py-1.5 rounded border border-[var(--border-hairline)] text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-3.5 py-1.5 rounded bg-[var(--accent-action)] text-white text-xs font-medium hover:bg-[var(--accent-action-hover)] disabled:opacity-50 cursor-pointer"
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
