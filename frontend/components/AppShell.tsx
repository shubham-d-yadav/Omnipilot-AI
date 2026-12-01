"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Bell,
  Bot,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Menu,
  Mic,
  Radio,
  Search,
  Settings,
  ShieldAlert,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import type { UserRole } from "@/lib/types";
import { ExecutionTimeline } from "./ExecutionTimeline";

const NAV_SECTIONS = [
  {
    section: "COMMAND",
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboard },
      { href: "/voice", label: "Voice Command", icon: Mic },
    ],
  },
  {
    section: "OPERATIONS",
    items: [
      { href: "/incidents", label: "Incidents", icon: ShieldAlert },
      { href: "/tasks", label: "Tasks", icon: CheckSquare },
      { href: "/agents", label: "Agents", icon: Bot },
    ],
  },
  {
    section: "GOVERNANCE",
    items: [
      { href: "/activity", label: "Activity Logs", icon: Activity },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

const PAGE_TITLES: Record<string, { title: string; breadcrumb: string }> = {
  "/": { title: "Operations Overview", breadcrumb: "Command / Overview" },
  "/voice": { title: "Voice Command Centre", breadcrumb: "Command / Voice Centre" },
  "/incidents": { title: "Incident Management", breadcrumb: "Operations / Incidents" },
  "/tasks": { title: "Task & Assignment Management", breadcrumb: "Operations / Tasks" },
  "/agents": { title: "Multi-Agent Registry", breadcrumb: "Orchestration / Agents" },
  "/activity": { title: "Activity & Audit Logs", breadcrumb: "Governance / Audit Logs" },
  "/settings": { title: "System Settings & Connections", breadcrumb: "System / Settings" },
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    identity,
    setScope,
    setRole,
    health,
    healthError,
    wsConnected,
    pendingApprovals,
    globalSearch,
    setGlobalSearch,
    toasts,
    dismissToast,
    refreshSystemState,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [approvalDrawerOpen, setApprovalDrawerOpen] = useState(false);

  const pageMeta = PAGE_TITLES[pathname] || {
    title: "OmniPilot AI",
    breadcrumb: "Operations",
  };

  return (
    <div className="min-h-screen flex bg-[var(--surface-app)] text-[var(--ink-primary)] transition-colors duration-200">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Collapsible Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen bg-gradient-to-b from-white via-[#FAFBFD] to-[#F3F6FC] border-r border-[var(--border-hairline)] flex flex-col transition-all duration-200 ${
          collapsed ? "w-[72px]" : "w-64"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
      >
        {/* Brand Header */}
        <div className="h-14 px-4 border-b border-[var(--border-hairline)] flex items-center justify-between shrink-0">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-brand flex items-center justify-center shrink-0 shadow-xs">
              <Radio className="w-4 h-4 text-[#FB8C50]" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <span className="block text-sm font-semibold tracking-tight text-[var(--ink-primary)] truncate">
                  OMNIPILOT AI
                </span>
                <span className="block text-[10px] font-mono-tech text-[var(--ink-muted)] uppercase">
                  Enterprise Ops
                </span>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:inline-flex p-1 rounded hover:bg-[var(--surface-subtle)] text-[var(--ink-secondary)] cursor-pointer"
            aria-label="Toggle sidebar"
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-3 space-y-5 overflow-y-auto">
          {NAV_SECTIONS.map((group) => (
            <div key={group.section} className="space-y-1">
              {!collapsed && (
                <p className="px-2.5 text-[10px] font-mono-tech uppercase tracking-widest text-[var(--ink-muted)] mb-1.5">
                  {group.section}
                </p>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`relative flex items-center gap-3 px-2.5 py-2 rounded-md text-[13px] font-medium transition-all ${
                      active
                        ? "bg-gradient-to-r from-[#EEF4FF] to-[#FFF4ED] text-[#16324F] font-semibold border border-slate-200/80 shadow-xs"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-slate-100/70"
                    }`}
                  >
                    {active && (
                      <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[var(--accent-action)]" />
                    )}
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? "text-[var(--accent-action)]" : "text-current"
                      }`}
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Status & User Profile */}
        <div className="p-3 border-t border-[var(--border-hairline)] space-y-3 shrink-0 bg-[var(--surface-subtle)]/40">
          <div className="flex items-center gap-2 px-1">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                healthError
                  ? "bg-[var(--status-critical)]"
                  : wsConnected
                  ? "bg-[var(--status-success)]"
                  : "bg-[var(--status-warning)]"
              }`}
            />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-[var(--ink-primary)] truncate">
                  {healthError
                    ? "Backend Offline"
                    : wsConnected
                    ? "Realtime Connected"
                    : "API Connected"}
                </p>
                <p className="text-[10px] font-mono-tech text-[var(--ink-muted)] truncate">
                  {health?.database.mode || "connecting..."}
                </p>
              </div>
            )}
          </div>

          {!collapsed && (
            <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-md p-2.5">
              <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                {identity.userName}
              </p>
              <p className="text-[11px] text-[var(--ink-secondary)] truncate">
                Role:{" "}
                <span className="font-mono-tech uppercase text-[var(--brand-primary)]">
                  {identity.userRole}
                </span>
              </p>
              <p className="text-[10px] text-[var(--ink-muted)] mt-1 truncate">
                Apex Infrastructure &amp; Logistics
              </p>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Frosted Header */}
        <header
          className="sticky top-0 z-30 h-14 border-b border-[var(--border-hairline)] backdrop-blur-md px-4 lg:px-6 flex items-center justify-between gap-4"
          style={{ backgroundColor: "var(--header-bg)" }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-[var(--border-hairline)] text-[var(--ink-primary)]"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <p className="text-[10px] font-mono-tech text-[var(--ink-muted)] uppercase tracking-widest truncate">
                {pageMeta.breadcrumb}
              </p>
              <h1 className="text-sm sm:text-base font-semibold text-[var(--ink-primary)] truncate">
                {pageMeta.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Search */}
            <div className="hidden md:flex items-center bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-md px-2.5 py-1.5 w-52 focus-within:border-[var(--brand-primary)] transition-colors">
              <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] mr-2 shrink-0" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search IDs, locations..."
                className="bg-transparent text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none w-full"
              />
            </div>

            {/* Live vs Demo Scope Switcher */}
            <div
              className="inline-flex items-center rounded-md border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-0.5 text-xs"
              title="Switch between isolated Live and Demo workspaces"
            >
              <button
                type="button"
                onClick={() => setScope("live")}
                className={`px-2.5 py-1 rounded-xs font-medium cursor-pointer transition-colors ${
                  identity.scope === "live"
                    ? "bg-gradient-brand text-white"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                Live
              </button>
              <button
                type="button"
                onClick={() => setScope("demo")}
                className={`px-2.5 py-1 rounded-xs font-medium cursor-pointer transition-colors ${
                  identity.scope === "demo"
                    ? "bg-amber-500 text-white font-semibold"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                Demo
              </button>
            </div>

            {/* Demo Auth Role Selector */}
            <select
              aria-label="Active demo role"
              value={identity.userRole}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="hidden sm:block bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-md px-2 py-1 text-xs font-mono-tech text-[var(--ink-primary)] focus:outline-none cursor-pointer"
            >
              <option value="supervisor">supervisor</option>
              <option value="admin">admin</option>
              <option value="operator">operator</option>
              <option value="auditor">auditor</option>
            </select>

            {/* Approval & Notification Bell */}
            <button
              type="button"
              onClick={() => setApprovalDrawerOpen(true)}
              className="relative p-1.5 rounded-md border border-[var(--border-hairline)] bg-white hover:bg-[var(--surface-subtle)] text-[var(--ink-primary)] cursor-pointer"
              aria-label="Pending approvals and notifications"
            >
              <Bell className="w-4 h-4" />
              {pendingApprovals.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-action text-white text-[10px] font-mono-tech font-semibold flex items-center justify-center">
                  {pendingApprovals.length}
                </span>
              )}
            </button>

            {/* Quick Voice Link */}
            <Link
              href="/voice"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-gradient-action text-white text-xs font-medium transition-all shadow-xs"
            >
              <Mic className="w-3.5 h-3.5" />
              Voice Command
            </Link>
          </div>
        </header>

        {/* Demo Mode Isolation Banner */}
        {identity.scope === "demo" && (
          <div className="bg-amber-500/12 border-b border-amber-500/30 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[var(--status-warning)]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                <strong>Demo Dataset Active:</strong> Records shown here are isolated in the{" "}
                <span className="font-mono-tech">demo</span> workspace and do not affect live operational records.
              </span>
            </div>
            <Link
              href="/settings"
              className="font-medium underline text-[var(--status-warning)] hover:opacity-80"
            >
              Reset Demo Data
            </Link>
          </div>
        )}

        {/* Backend Error Banner */}
        {healthError && (
          <div className="bg-red-500/10 border-b border-red-500/30 px-4 lg:px-6 py-2 text-xs text-[var(--status-critical)] flex items-center justify-between">
            <span>
              <strong>Backend Connection Error:</strong> {healthError}. Ensure FastAPI is running on port 8000.
            </span>
            <button
              type="button"
              onClick={() => refreshSystemState()}
              className="underline font-medium cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Page Body */}
        <main className="flex-1 bg-architectural-dots p-4 lg:p-6">
          <div className="max-w-[1480px] w-full mx-auto">{children}</div>
        </main>
      </div>

      {/* Pending Approvals Slide-Over */}
      {approvalDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-xl bg-[var(--surface-app)] h-full overflow-y-auto border-l border-[var(--border-hairline)] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--ink-primary)]">
                  Pending Human Approvals ({pendingApprovals.length})
                </h2>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Review and authorize agent plans before database execution.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApprovalDrawerOpen(false)}
                className="p-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pendingApprovals.length === 0 ? (
              <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg p-8 text-center text-xs text-[var(--ink-secondary)]">
                No executions are currently awaiting approval.
              </div>
            ) : (
              <div className="space-y-4">
                {pendingApprovals.map((exe) => (
                  <ExecutionTimeline
                    key={exe.execution_id}
                    execution={exe}
                    onUpdated={() => refreshSystemState()}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Toast Stack */}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => {
          const border =
            t.variant === "error"
              ? "border-[var(--status-critical)]"
              : t.variant === "warning"
              ? "border-[var(--status-warning)]"
              : t.variant === "success"
              ? "border-[var(--status-success)]"
              : "border-[var(--brand-primary)]";
          return (
            <div
              key={t.id}
              className={`pointer-events-auto bg-[var(--surface-card)] border ${border} rounded-lg p-3 shadow-lg flex items-start justify-between gap-3`}
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--ink-primary)]">
                  {t.title}
                </p>
                {t.description && (
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5 break-words">
                    {t.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
