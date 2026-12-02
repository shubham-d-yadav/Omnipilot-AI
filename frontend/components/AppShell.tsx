"use client";

import React, { useState } from "react";
import Image from "next/image";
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
    section: "Command",
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboard },
      { href: "/voice", label: "Voice Command", icon: Mic },
    ],
  },
  {
    section: "Operations",
    items: [
      { href: "/incidents", label: "Incidents", icon: ShieldAlert },
      { href: "/tasks", label: "Tasks", icon: CheckSquare },
      { href: "/agents", label: "Agents", icon: Bot },
    ],
  },
  {
    section: "Governance",
    items: [
      { href: "/activity", label: "Activity Logs", icon: Activity },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

const PAGE_TITLES: Record<string, { title: string; breadcrumb: string }> = {
  "/": { title: "Operations Overview", breadcrumb: "Command · Overview" },
  "/voice": { title: "Voice Command Centre", breadcrumb: "Command · Voice Centre" },
  "/incidents": { title: "Incident Management", breadcrumb: "Operations · Incidents" },
  "/tasks": { title: "Task & Assignment Management", breadcrumb: "Operations · Tasks" },
  "/agents": { title: "Multi-Agent Registry", breadcrumb: "Orchestration · Agents" },
  "/activity": { title: "Activity & Audit Logs", breadcrumb: "Governance · Audit Logs" },
  "/settings": { title: "System Settings & Connections", breadcrumb: "System · Settings" },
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
    <div className="min-h-screen flex bg-[var(--surface-app)] text-[var(--ink-secondary)]">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen bg-gradient-to-b from-[#FFFFFF] via-[#F7F9FF] to-[#F4F1FE] border-r border-slate-200/80 flex flex-col transition-all duration-200 ${
          collapsed ? "w-[76px]" : "w-72"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
      >
        <div className="h-16 px-4 border-b border-slate-200/80 flex items-center justify-between shrink-0">
          <Link href="/" className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/90 flex items-center justify-center shrink-0 shadow-xs p-1">
              <Image
                src="/brand-logo.svg"
                alt="OmniPilot AI"
                width={32}
                height={32}
                className="w-8 h-8 object-contain"
                priority
                unoptimized
              />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <span className="block text-[17px] font-bold tracking-tight text-[#0F172A] truncate">
                  OmniPilot AI
                </span>
                <span className="block text-[12px] text-[#64748B] truncate">
                  Enterprise Ops
                </span>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:inline-flex p-1.5 rounded-lg hover:bg-slate-100 text-[#475569] cursor-pointer"
            aria-label="Toggle sidebar"
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Nav Links (16px, weight 400-500) */}
        <nav className="flex-1 p-3.5 space-y-5 overflow-y-auto">
          {NAV_SECTIONS.map((group) => (
            <div key={group.section} className="space-y-1">
              {!collapsed && (
                <p className="px-3 text-[13px] font-medium text-[#64748B] mb-1.5">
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
                    className={`relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-[16px] transition-all ${
                      active
                        ? "bg-gradient-to-r from-blue-50 via-indigo-50/90 to-orange-50/75 text-[#0F172A] font-medium border border-indigo-200/80 shadow-2xs"
                        : "text-[#475569] font-normal hover:text-[#0F172A] hover:bg-slate-100/70"
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? "text-[#2563EB]" : "text-current"
                      }`}
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-3.5 border-t border-slate-200/80 space-y-3 shrink-0 bg-white/60">
          <div className="flex items-center gap-2.5 px-1">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                healthError
                  ? "bg-red-500"
                  : wsConnected
                  ? "bg-emerald-500"
                  : "bg-amber-500"
              }`}
            />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium text-[#0F172A] truncate">
                  {healthError
                    ? "Backend Offline"
                    : wsConnected
                    ? "Realtime Connected"
                    : "API Connected"}
                </p>
                <p className="text-[12px] text-[#64748B] truncate">
                  {health?.database.mode || "connecting..."}
                </p>
              </div>
            )}
          </div>

          {!collapsed && (
            <div className="bg-gradient-to-br from-white to-[#F1F5FD] border border-slate-200/90 rounded-xl p-3 shadow-2xs space-y-2">
              <div>
                <p className="text-[15px] font-medium text-[#0F172A] truncate">
                  {identity.userName}
                </p>
                <p className="text-[13px] text-[#475569] truncate">
                  Role: <span className="text-[#2563EB] font-medium capitalize">{identity.userRole}</span>
                </p>
              </div>
              <select
                aria-label="Mobile role switcher"
                value={identity.userRole}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="md:hidden w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-[14px] text-[#0F172A] cursor-pointer"
              >
                <option value="supervisor">supervisor</option>
                <option value="admin">admin</option>
                <option value="operator">operator</option>
                <option value="auditor">auditor</option>
              </select>
            </div>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header
          className="sticky top-0 z-30 min-h-[68px] py-2.5 border-b border-slate-200/80 backdrop-blur-md px-3.5 sm:px-5 lg:px-7 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5"
          style={{ backgroundColor: "var(--header-bg)" }}
        >
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-[200px] flex-1">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 bg-white text-[#0F172A] shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-[12px] sm:text-[13px] text-[#64748B] truncate">
                {pageMeta.breadcrumb}
              </p>
              <h1 className="text-[20px] sm:text-[24px] xl:text-[26px] font-medium leading-tight tracking-[-0.02em] text-[#0F172A]">
                {pageMeta.title}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="hidden 2xl:flex items-center bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2 w-44 focus-within:border-[#2563EB] transition-colors">
              <Search className="w-4 h-4 text-[#64748B] mr-2 shrink-0" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search..."
                className="bg-transparent text-[16px] text-[#0F172A] placeholder-[#94A3B8] focus:outline-none w-full"
              />
            </div>

            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-[#F8FAFC] p-1 text-[14px] sm:text-[16px]">
              <button
                type="button"
                onClick={() => setScope("live")}
                className={`px-2.5 sm:px-3 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                  identity.scope === "live"
                    ? "bg-gradient-brand text-white shadow-2xs"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                Live
              </button>
              <button
                type="button"
                onClick={() => setScope("demo")}
                className={`px-2.5 sm:px-3 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                  identity.scope === "demo"
                    ? "bg-gradient-action text-white shadow-2xs"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                Demo
              </button>
            </div>

            <select
              aria-label="Active demo role"
              value={identity.userRole}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="hidden md:block bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-1.5 text-[16px] text-[#0F172A] focus:outline-none cursor-pointer"
            >
              <option value="supervisor">supervisor</option>
              <option value="admin">admin</option>
              <option value="operator">operator</option>
              <option value="auditor">auditor</option>
            </select>

            <button
              type="button"
              onClick={() => setApprovalDrawerOpen(true)}
              className="relative p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0F172A] cursor-pointer shadow-2xs"
              aria-label="Pending approvals and notifications"
            >
              <Bell className="w-4 h-4" />
              {pendingApprovals.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-gradient-action text-white text-[12px] font-medium flex items-center justify-center">
                  {pendingApprovals.length}
                </span>
              )}
            </button>

            <Link
              href="/voice"
              className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 rounded-full bg-gradient-brand text-white text-[15px] sm:text-[16px] font-medium shadow-xs transition-opacity hover:opacity-95"
              aria-label="Open Voice Command"
            >
              <Mic className="w-4 h-4 text-white shrink-0" />
              <span className="hidden sm:inline">Voice Command</span>
            </Link>
          </div>
        </header>

        {identity.scope === "demo" && (
          <div className="bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 border-b border-amber-200 px-4 lg:px-7 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[16px]">
            <div className="flex items-center gap-2 text-amber-900">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>
                <strong>Demo Dataset Active:</strong> Isolated from live operational records.
              </span>
            </div>
            <Link
              href="/settings"
              className="font-medium underline text-amber-800 hover:text-amber-950"
            >
              Reset Demo Data
            </Link>
          </div>
        )}

        {healthError && (
          <div className="bg-red-50 border-b border-red-200 px-4 lg:px-7 py-2.5 text-[16px] text-red-800 flex items-center justify-between">
            <span>
              <strong>Backend Connection Error:</strong> {healthError}.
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

        <main className="flex-1 bg-architectural-dots p-4 lg:p-7">
          <div className="max-w-[1520px] w-full mx-auto">{children}</div>
        </main>
      </div>

      {approvalDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-xs">
          <div className="w-full max-w-xl bg-gradient-to-b from-white via-[#F7F9FF] to-[#F5F2FF] h-full overflow-y-auto border-l border-slate-200 p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="type-card-title text-[#0F172A]">
                  Pending Approvals ({pendingApprovals.length})
                </h2>
                <p className="text-[16px] text-[#475569]">
                  Review and authorize agent plans before database execution.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApprovalDrawerOpen(false)}
                className="p-2 rounded-xl border border-slate-200 bg-white text-[#0F172A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pendingApprovals.length === 0 ? (
              <div className="card-gradient border border-slate-200 rounded-2xl p-8 text-center text-[18px] text-[#475569]">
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

      <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => {
          const border =
            t.variant === "error"
              ? "border-red-300"
              : t.variant === "warning"
              ? "border-amber-300"
              : t.variant === "success"
              ? "border-emerald-300"
              : "border-blue-300";
          return (
            <div
              key={t.id}
              className={`pointer-events-auto card-gradient border ${border} rounded-xl p-4 shadow-lg flex items-start justify-between gap-3`}
            >
              <div className="min-w-0">
                <p className="text-[16px] font-medium text-[#0F172A]">{t.title}</p>
                {t.description && (
                  <p className="text-[14px] text-[#475569] mt-0.5 break-words">
                    {t.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
