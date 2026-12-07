"use client";

import React, { useCallback, useEffect, useState } from "react";
import html2canvas from "html2canvas";
import { Download, FileSpreadsheet, Radio, Shield } from "lucide-react";
import { hasPermission, ROLE_LABELS } from "@/lib/kpi-engine";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type {
  DowntimeCategory,
  MachineDetail,
  MachineWithSummary,
  UserProfile,
} from "@/lib/types";
import { AdminView } from "./bento/AdminView";
import { AnalyticsView } from "./bento/AnalyticsView";
import { DataEntryView } from "./bento/DataEntryView";
import { DataSheetView } from "./bento/DataSheetView";
import { FleetView } from "./bento/FleetView";
import { OverviewView } from "./bento/OverviewView";
import {
  AddActionDrawer,
  ChangePasswordModal,
  LogDowntimeDrawer,
} from "./drawers/QuickDrawers";
import { FloatingRail, type NavTab } from "./layout/FloatingRail";

export function DashboardShell({
  initialUser,
  initialMode,
}: {
  initialUser: UserProfile | null;
  initialMode: "supabase" | "local";
}) {
  const [user, setUser] = useState<UserProfile | null>(initialUser);
  const [mode, setMode] = useState<"supabase" | "local">(initialMode);
  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [machines, setMachines] = useState<MachineWithSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number>(1);
  const selectedIdRef = React.useRef<number>(1);
  selectedIdRef.current = selectedId;
  const [activeMachine, setActiveMachine] = useState<MachineDetail | null>(null);
  const [categories, setCategories] = useState<DowntimeCategory[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(initialUser));
  const [syncPulse, setSyncPulse] = useState<string>("Live • Synced");

  // Login form state
  const [loginId, setLoginId] = useState("");
  const [loginPw, setLoginPw] = useState("");
  const [loginErr, setLoginErr] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  // Drawers & Modals
  const [dtDrawerOpen, setDtDrawerOpen] = useState(false);
  const [actDrawerOpen, setActDrawerOpen] = useState(false);
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [pngModalUrl, setPngModalUrl] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    msg: string;
    tone: "ok" | "warn" | "err";
  } | null>(null);

  const notify = useCallback(
    (msg: string, tone: "ok" | "warn" | "err" = "ok") => {
      setToast({ msg, tone });
      setTimeout(() => {
        setToast((prev) => (prev?.msg === msg ? null : prev));
      }, 4000);
    },
    []
  );

  const fetchCategories = useCallback(async () => {
    const res = await fetch("/api/categories");
    if (res.ok) {
      const json = await res.json();
      setCategories(json.categories || []);
    }
  }, []);

  const fetchMachineDetail = useCallback(async (id: number) => {
    const res = await fetch(`/api/machines/${id}`);
    if (res.ok) {
      const json = await res.json();
      setActiveMachine(json.machine);
    }
  }, []);

  const fetchFleetAndDetail = useCallback(
    async (preferredId?: number) => {
      const res = await fetch("/api/machines");
      if (!res.ok) return;
      const json = await res.json();
      const list: MachineWithSummary[] = json.machines || [];
      setMachines(list);
      const targetId =
        preferredId && list.some((m) => m.id === preferredId)
          ? preferredId
          : list[0]?.id;
      if (targetId) {
        setSelectedId(targetId);
        await fetchMachineDetail(targetId);
      }
    },
    [fetchMachineDetail]
  );

  // Initial load once logged in
  useEffect(() => {
    if (!user) return;
    setLoading(true);
    Promise.all([fetchCategories(), fetchFleetAndDetail(selectedId)]).finally(
      () => setLoading(false)
    );
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const realtimeChannelRef = React.useRef<ReturnType<
    NonNullable<ReturnType<typeof getSupabaseBrowserClient>>["channel"]
  > | null>(null);

  // Real-time live event subscription (Supabase Broadcast on cloud, SSE locally)
  useEffect(() => {
    if (!user) return;
    if (mode === "supabase") {
      const sb = getSupabaseBrowserClient();
      if (sb) {
        const ch = sb.channel("maint-live-sync", {
          config: { broadcast: { self: false } },
        });
        ch.on("broadcast", { event: "sync" }, () => {
          setSyncPulse("Live • Updated");
          fetchCategories();
          fetchFleetAndDetail(selectedIdRef.current);
          setTimeout(() => setSyncPulse("Live • Synced"), 2500);
        }).subscribe();
        realtimeChannelRef.current = ch;
        return () => {
          realtimeChannelRef.current = null;
          sb.removeChannel(ch);
        };
      }
    }

    const es = new EventSource("/api/events");
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as { type?: string };
        if (data.type === "sync") {
          setSyncPulse("Live • Updated");
          fetchCategories();
          fetchFleetAndDetail(selectedIdRef.current);
          setTimeout(() => setSyncPulse("Live • Synced"), 2500);
        }
      } catch {
        // ignore keepalive parse errors
      }
    };
    return () => {
      es.close();
    };
  }, [user, mode, fetchCategories, fetchFleetAndDetail]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErr("");
    setLoggingIn(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ loginId, password: loginPw }),
      });
      const json = await res.json();
      if (!res.ok) {
        setLoginErr(json.error?.message || "Invalid credentials");
        return;
      }
      setUser(json.user);
      setMode(json.mode || mode);
      setLoginId("");
      setLoginPw("");
      setActiveTab("overview");
      notify(`Signed in as ${json.user.fullName}`, "ok");
    } catch {
      setLoginErr("Network error while signing in.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setActiveMachine(null);
    setMachines([]);
  };

  const handleSelectMachine = async (id: number) => {
    setSelectedId(id);
    await fetchMachineDetail(id);
  };

  const broadcastLiveSync = useCallback(() => {
    realtimeChannelRef.current?.send({
      type: "broadcast",
      event: "sync",
      payload: { ts: Date.now() },
    });
  }, []);

  const handleMachineMutated = async (updated: MachineDetail) => {
    setActiveMachine(updated);
    await fetchFleetAndDetail(updated.id);
    broadcastLiveSync();
  };

  const handleExportPng = async () => {
    const el = document.getElementById("bento-capture-area");
    if (!el) return;
    try {
      notify("Generating high-DPI PNG...", "ok");
      const canvas = await html2canvas(el, {
        scale: 2,
        backgroundColor: "#F4F5FA",
        useCORS: true,
      });
      const url = canvas.toDataURL("image/png");
      setPngModalUrl(url);
      const a = document.createElement("a");
      a.href = url;
      a.download = `dashboard-${activeMachine?.assetId || "machine"}.png`;
      a.click();
    } catch {
      notify("PNG generation failed", "err");
    }
  };

  // Sign-In Screen
  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="glass-card w-full max-w-md rounded-[28px] p-8">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-midnight font-serif text-2xl italic text-limeAccent">
              M
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-ink">
                Maintenance Dashboard
              </h1>
              <p className="text-xs text-muted">
                Live Editorial Bento Platform • Sign in to continue
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <label className="block text-xs">
              <span className="font-semibold text-muted">User ID</span>
              <input
                type="text"
                autoFocus
                required
                placeholder="e.g. admin, 14395, 25555"
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm focus:border-midnight focus:outline-none"
              />
            </label>
            <label className="block text-xs">
              <span className="font-semibold text-muted">Password</span>
              <input
                type="password"
                required
                placeholder="••••••••"
                value={loginPw}
                onChange={(e) => setLoginPw(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm focus:border-midnight focus:outline-none"
              />
            </label>

            {loginErr && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {loginErr}
              </p>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full rounded-full bg-midnight py-3 text-sm font-bold text-white transition hover:bg-midnightLight disabled:opacity-60"
            >
              {loggingIn ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-indigoAccent" />
              4-tier RBAC enforced
            </span>
            <span>
              Backend: {mode === "supabase" ? "Supabase Cloud" : "Live JSON Store"}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-24 md:pl-[104px] md:pb-10">
      <FloatingRail
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        onOpenPassword={() => setPwModalOpen(true)}
        onLogout={handleLogout}
      />

      <main className="mx-auto max-w-[1440px] space-y-5 p-4 md:p-6">
        {/* Top Utility Header */}
        <header className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-[22px] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-ink">
                Maintenance Operations
              </h1>
              <div className="flex items-center gap-2 text-[11px] text-muted">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <Radio className="h-3 w-3 animate-pulse" />
                  {syncPulse}
                </span>
                <span>•</span>
                <span>
                  {user.fullName} ({ROLE_LABELS[user.role]})
                </span>
              </div>
            </div>

            {machines.length > 0 && (
              <select
                value={selectedId}
                onChange={(e) => handleSelectMachine(Number(e.target.value))}
                className="rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-bold text-ink shadow-sm focus:border-midnight focus:outline-none"
                aria-label="Select machine"
              >
                {machines.map((m, idx) => (
                  <option key={m.id} value={m.id}>
                    {idx + 1}. {m.equipmentName}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasPermission(user.role, "export") && (
              <>
                <a
                  href="/api/export/xlsx"
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-ink transition hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                  Excel (.xlsx)
                </a>
                <button
                  type="button"
                  onClick={handleExportPng}
                  className="inline-flex items-center gap-1.5 rounded-full bg-midnight px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-midnightLight"
                >
                  <Download className="h-3.5 w-3.5" /> PNG
                </button>
              </>
            )}
          </div>
        </header>

        {/* Toast Notification */}
        {toast && (
          <div
            className={`fixed bottom-20 right-6 z-50 rounded-full px-4 py-2.5 text-xs font-bold shadow-lg md:bottom-6 ${
              toast.tone === "err"
                ? "bg-rose-600 text-white"
                : toast.tone === "warn"
                ? "bg-amber-500 text-midnight"
                : "bg-midnight text-limeAccent"
            }`}
          >
            {toast.msg}
          </div>
        )}

        {/* Active View Content */}
        {loading || !activeMachine ? (
          <div className="glass-card flex h-72 items-center justify-center rounded-bento text-sm font-semibold text-muted">
            Loading live maintenance data...
          </div>
        ) : (
          <>
            {activeTab === "overview" && (
              <OverviewView
                machine={activeMachine}
                machines={machines}
                categories={categories}
                user={user}
                onSelectMachine={handleSelectMachine}
                onOpenLogDowntime={() => setDtDrawerOpen(true)}
                onOpenAddAction={() => setActDrawerOpen(true)}
                onOpenTargets={() => setActiveTab("data-entry")}
                onExportPng={handleExportPng}
                onGoToTab={(t) => setActiveTab(t)}
              />
            )}

            {activeTab === "analytics" && (
              <AnalyticsView machine={activeMachine} categories={categories} />
            )}

            {activeTab === "data-entry" && hasPermission(user.role, "edit") && (
              <DataEntryView
                machine={activeMachine}
                categories={categories}
                user={user}
                onRefreshMachine={handleMachineMutated}
                onRefreshCategories={fetchCategories}
                onNotify={notify}
              />
            )}

            {activeTab === "fleet" && (
              <FleetView
                machines={machines}
                selectedMachineId={activeMachine.id}
                user={user}
                onSelectMachine={async (id) => {
                  await handleSelectMachine(id);
                  setActiveTab("overview");
                }}
                onCreatedMachine={async (newId) => {
                  await fetchFleetAndDetail(newId);
                }}
                onDeletedMachine={async () => {
                  await fetchFleetAndDetail();
                }}
                onNotify={notify}
              />
            )}

            {activeTab === "data-sheet" &&
              hasPermission(user.role, "export") && (
                <DataSheetView machines={machines} />
              )}

            {activeTab === "admin" && hasPermission(user.role, "users") && (
              <AdminView currentUser={user} onNotify={notify} />
            )}
          </>
        )}
      </main>

      {/* Slide-Over Input Drawers & Modals */}
      {activeMachine && (
        <>
          <LogDowntimeDrawer
            open={dtDrawerOpen}
            machine={activeMachine}
            categories={categories}
            onClose={() => setDtDrawerOpen(false)}
            onSaved={handleMachineMutated}
            onNotify={notify}
          />
          <AddActionDrawer
            open={actDrawerOpen}
            machine={activeMachine}
            onClose={() => setActDrawerOpen(false)}
            onSaved={handleMachineMutated}
            onNotify={notify}
          />
        </>
      )}

      <ChangePasswordModal
        open={pwModalOpen}
        onClose={() => setPwModalOpen(false)}
        onNotify={notify}
      />

      {pngModalUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-midnight/70 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] max-w-5xl overflow-auto rounded-3xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-bold text-ink">
                Generated Dashboard PNG (Saved to Downloads)
              </span>
              <button
                type="button"
                onClick={() => setPngModalUrl(null)}
                className="rounded-full bg-midnight px-4 py-1.5 text-xs font-bold text-white"
              >
                Close
              </button>
            </div>
            <img
              src={pngModalUrl}
              alt="Dashboard PNG"
              className="rounded-2xl border border-slate-200"
            />
          </div>
        </div>
      )}
    </div>
  );
}
