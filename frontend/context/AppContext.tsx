"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  DEFAULT_IDENTITY,
  WS_BASE_URL,
  fetchExecutions,
  fetchHealth,
  type RequestIdentity,
} from "@/lib/api";
import type {
  ExecutionRecord,
  HealthResponse,
  UserRole,
  WorkspaceScope,
} from "@/lib/types";

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: "success" | "warning" | "error" | "info";
}

interface AppContextValue {
  identity: RequestIdentity;
  setScope: (scope: WorkspaceScope) => void;
  setRole: (role: UserRole) => void;
  health: HealthResponse | null;
  healthError: string | null;
  wsConnected: boolean;
  liveRevision: number;
  pendingApprovals: ExecutionRecord[];
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  toasts: ToastItem[];
  addToast: (toast: Omit<ToastItem, "id">) => void;
  dismissToast: (id: string) => void;
  refreshSystemState: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const ROLE_PROFILES: Record<UserRole, { userId: string; userName: string }> = {
  supervisor: { userId: "usr_supervisor_01", userName: "Arjun Mehta" },
  admin: { userId: "usr_admin_01", userName: "Priya Sharma" },
  operator: { userId: "usr_operator_01", userName: "Rakesh Nair" },
  auditor: { userId: "usr_auditor_01", userName: "Neha Kulkarni" },
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [identity, setIdentity] = useState<RequestIdentity>(DEFAULT_IDENTITY);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [liveRevision, setLiveRevision] = useState(0);
  const [pendingApprovals, setPendingApprovals] = useState<ExecutionRecord[]>([]);
  const [globalSearch, setGlobalSearch] = useState("");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const wsRef = useRef<WebSocket | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), { ...toast, id }]);
      setTimeout(() => {
        dismissToast(id);
      }, 5000);
    },
    [dismissToast]
  );

  const refreshSystemState = useCallback(async () => {
    try {
      const [h, execs] = await Promise.all([
        fetchHealth(identity),
        fetchExecutions(identity, 25),
      ]);
      setHealth(h);
      setHealthError(null);
      setPendingApprovals(
        execs.filter((e) => e.status === "Awaiting Approval")
      );
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : "Backend unreachable");
    }
  }, [identity]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [h, execs] = await Promise.all([
          fetchHealth(identity),
          fetchExecutions(identity, 25),
        ]);
        if (!active) return;
        setHealth(h);
        setHealthError(null);
        setPendingApprovals(
          execs.filter((e) => e.status === "Awaiting Approval")
        );
      } catch (err) {
        if (!active) return;
        setHealthError(err instanceof Error ? err.message : "Backend unreachable");
      }
    })();
    return () => {
      active = false;
    };
  }, [identity]);

  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

    function connect() {
      if (!active) return;
      const url = `${WS_BASE_URL}/ws/events?org_id=${encodeURIComponent(
        identity.orgId
      )}&scope=${encodeURIComponent(identity.scope)}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        setWsConnected(true);
        heartbeatTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send("ping");
          }
        }, 25000);
      };

      ws.onmessage = (ev) => {
        if (!active) return;
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "pong" || msg.type === "connection.ready") return;
          setLiveRevision((r) => r + 1);
          if (msg.type === "approval.required") {
            addToast({
              title: "Approval Required",
              description: `${msg.payload?.selected_agent?.toUpperCase() || "Agent"} staged an action plan awaiting supervisor review.`,
              variant: "warning",
            });
          }
          refreshSystemState();
        } catch {
          // ignore non-json frames
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setWsConnected(false);
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        reconnectTimer = setTimeout(connect, 3000);
      };

      ws.onerror = () => {
        setWsConnected(false);
      };
    }

    connect();

    return () => {
      active = false;
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [identity.orgId, identity.scope, addToast, refreshSystemState]);

  const setScope = useCallback((scope: WorkspaceScope) => {
    setIdentity((prev) => ({ ...prev, scope }));
  }, []);

  const setRole = useCallback((userRole: UserRole) => {
    const profile = ROLE_PROFILES[userRole];
    setIdentity((prev) => ({
      ...prev,
      userRole,
      userId: profile.userId,
      userName: profile.userName,
    }));
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      identity,
      setScope,
      setRole,
      health,
      healthError,
      wsConnected,
      liveRevision,
      pendingApprovals,
      globalSearch,
      setGlobalSearch,
      toasts,
      addToast,
      dismissToast,
      refreshSystemState,
    }),
    [
      identity,
      setScope,
      setRole,
      health,
      healthError,
      wsConnected,
      liveRevision,
      pendingApprovals,
      globalSearch,
      toasts,
      addToast,
      dismissToast,
      refreshSystemState,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
