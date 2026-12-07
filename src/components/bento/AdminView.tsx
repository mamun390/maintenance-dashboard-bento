"use client";

import React, { useEffect, useState } from "react";
import { Check, Download, Plus, Search, Trash2 } from "lucide-react";
import { ROLE_LABELS } from "@/lib/kpi-engine";
import type { AuditLogEntry, UserProfile, UserRole } from "@/lib/types";

const ROLE_DESCRIPTIONS: Record<
  UserRole,
  { summary: string; permissions: { label: string; allowed: boolean }[] }
> = {
  admin: {
    summary:
      "Full system control: user IDs, machine metadata, targets, add/delete machines & categories, audit logs.",
    permissions: [
      { label: "View Bento Dashboards & Analytics", allowed: true },
      { label: "Edit Monthly Data, Downtime & Actions", allowed: true },
      { label: "Delete Downtime / Action Rows", allowed: true },
      { label: "Edit Machine Info, Photo & Targets", allowed: true },
      { label: "Add / Delete Machines & Custom Categories", allowed: true },
      { label: "Manage User IDs, Roles & Audit History", allowed: true },
    ],
  },
  maint: {
    summary:
      "Shop-floor data entry: logs monthly hours, breakdowns, actions, manual OEE & planned work %.",
    permissions: [
      { label: "View Bento Dashboards & Analytics", allowed: true },
      { label: "Edit Monthly Data, Downtime & Actions", allowed: true },
      { label: "Delete Downtime / Action Rows", allowed: false },
      { label: "Edit Machine Info, Photo & Targets", allowed: false },
      { label: "Add / Delete Machines & Custom Categories", allowed: false },
      { label: "Manage User IDs, Roles & Audit History", allowed: false },
    ],
  },
  sup: {
    summary:
      "Read-only supervisory review with PNG report & Excel Data Sheet exports.",
    permissions: [
      { label: "View Bento Dashboards & Analytics", allowed: true },
      { label: "Export PNG Reports & Excel Data Sheet", allowed: true },
      { label: "Edit Monthly Data, Downtime & Actions", allowed: false },
      { label: "Delete Downtime / Action Rows", allowed: false },
      { label: "Edit Machine Info, Photo & Targets", allowed: false },
      { label: "Manage User IDs, Roles & Audit History", allowed: false },
    ],
  },
  view: {
    summary: "Strict view-only access to Overview, Analytics, and Fleet views.",
    permissions: [
      { label: "View Bento Dashboards & Analytics", allowed: true },
      { label: "Export PNG Reports & Excel Data Sheet", allowed: false },
      { label: "Edit Monthly Data, Downtime & Actions", allowed: false },
      { label: "Delete Downtime / Action Rows", allowed: false },
      { label: "Edit Machine Info, Photo & Targets", allowed: false },
      { label: "Manage User IDs, Roles & Audit History", allowed: false },
    ],
  },
};

export function AdminView({
  currentUser,
  onNotify,
}: {
  currentUser: UserProfile;
  onNotify: (msg: string, tone?: "ok" | "warn" | "err") => void;
}) {
  const [selectedRole, setSelectedRole] = useState<UserRole>("admin");
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [query, setQuery] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [userFilter, setUserFilter] = useState("");
  const [machineFilter, setMachineFilter] = useState("");
  const [newUser, setNewUser] = useState({
    loginId: "",
    fullName: "",
    password: "",
    role: "maint" as UserRole,
  });
  const [pwDrafts, setPwDrafts] = useState<Record<string, string>>({});

  const loadAll = async () => {
    const [uRes, aRes] = await Promise.all([fetch("/api/users"), fetch("/api/audit")]);
    if (uRes.ok) {
      const uJson = await uRes.json();
      setUsers(uJson.users || []);
    }
    if (aRes.ok) {
      const aJson = await aRes.json();
      setLogs(aJson.logs || []);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newUser),
    });
    const json = await res.json();
    if (!res.ok) {
      onNotify(json.error?.message || "Failed to create user", "err");
      return;
    }
    setNewUser({ loginId: "", fullName: "", password: "", role: "maint" });
    onNotify(`Created user "${json.user.loginId}"`, "ok");
    await loadAll();
  };

  const changeUserRole = async (id: string, role: UserRole) => {
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    const json = await res.json();
    if (!res.ok) {
      onNotify(json.error?.message || "Role update failed", "err");
      return;
    }
    onNotify(`Updated role for "${json.user.loginId}"`, "ok");
    await loadAll();
  };

  const resetPassword = async (id: string) => {
    const pw = pwDrafts[id] || "";
    if (pw.length < 4) {
      onNotify("Password must be at least 4 characters", "err");
      return;
    }
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pw }),
    });
    const json = await res.json();
    if (!res.ok) {
      onNotify(json.error?.message || "Reset failed", "err");
      return;
    }
    setPwDrafts((prev) => ({ ...prev, [id]: "" }));
    onNotify(`Password reset for "${json.user.loginId}"`, "ok");
    await loadAll();
  };

  const deleteUser = async (u: UserProfile) => {
    if (!window.confirm(`Delete user "${u.loginId}"?`)) return;
    const res = await fetch(`/api/users/${encodeURIComponent(u.id)}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok) {
      onNotify(json.error?.message || "Delete failed", "err");
      return;
    }
    onNotify(`Deleted user "${u.loginId}"`, "warn");
    await loadAll();
  };

  const distinctActions = Array.from(new Set(logs.map((l) => l.action))).sort();
  const distinctUsers = Array.from(new Set(logs.map((l) => l.actorLoginId).filter(Boolean))).sort();
  const distinctMachines = Array.from(new Set(logs.map((l) => l.machineLabel).filter(Boolean))).sort();
  const filteredLogs = logs.filter((l) => {
    if (userFilter && l.actorLoginId !== userFilter) return false;
    if (actionFilter && l.action !== actionFilter) return false;
    if (machineFilter && l.machineLabel !== machineFilter) return false;
    if (query.trim()) {
      const hay = `${l.actorLoginId} ${l.actorName} ${l.action} ${l.machineLabel} ${l.details} ${(l.changes ?? []).join(" ")}`.toLowerCase();
      if (!hay.includes(query.trim().toLowerCase())) return false;
    }
    return true;
  });

  return (
    <div className="space-y-5">
      {/* Master-Detail Roles & Permissions (Matches V15 Roles Layout) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[280px_1fr]">
        <div className="glass-card rounded-bento p-4 space-y-2">
          <h3 className="px-2 text-xs font-bold uppercase tracking-wider text-muted">
            Access Roles
          </h3>
          {(["admin", "maint", "sup", "view"] as UserRole[]).map((r) => {
            const active = selectedRole === r;
            const count = users.filter((u) => u.role === r).length;
            return (
              <button
                key={r}
                type="button"
                onClick={() => setSelectedRole(r)}
                className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left transition ${
                  active
                    ? "bg-midnight text-white shadow-md"
                    : "bg-slate-50/80 text-ink hover:bg-slate-100"
                }`}
              >
                <div>
                  <div className="text-sm font-bold">{ROLE_LABELS[r]}</div>
                  <div
                    className={`text-[11px] ${
                      active ? "text-white/65" : "text-muted"
                    }`}
                  >
                    {count} user(s)
                  </div>
                </div>
                {active && (
                  <span className="h-2.5 w-2.5 rounded-full bg-limeAccent" />
                )}
              </button>
            );
          })}
        </div>

        <div className="glass-card rounded-bento p-5">
          <div className="mb-4">
            <h3 className="text-base font-bold text-ink">
              {ROLE_LABELS[selectedRole]} Permissions
            </h3>
            <p className="mt-1 text-xs text-muted">
              {ROLE_DESCRIPTIONS[selectedRole].summary}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {ROLE_DESCRIPTIONS[selectedRole].permissions.map((p) => (
              <div
                key={p.label}
                className={`flex items-center justify-between rounded-2xl border p-3 text-xs ${
                  p.allowed
                    ? "border-emerald-200 bg-emerald-50/50 text-emerald-900"
                    : "border-slate-200 bg-slate-50/60 text-slate-400"
                }`}
              >
                <span className="font-semibold">{p.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    p.allowed
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-200 text-slate-500"
                  }`}
                >
                  {p.allowed ? "Allowed" : "Restricted"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* User Directory + Create New User */}
      <div className="glass-card rounded-bento p-5 space-y-4">
        <h3 className="text-sm font-bold text-ink">
          User Directory ({users.length})
        </h3>
        <form
          onSubmit={createUser}
          className="grid grid-cols-1 gap-2.5 rounded-2xl bg-slate-50 p-3.5 sm:grid-cols-[140px_1fr_150px_140px_auto]"
        >
          <input
            type="text"
            placeholder="User ID (min 3)"
            value={newUser.loginId}
            onChange={(e) => setNewUser({ ...newUser, loginId: e.target.value })}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
          />
          <input
            type="text"
            placeholder="Full Name"
            value={newUser.fullName}
            onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
          />
          <input
            type="password"
            placeholder="Password (min 4)"
            value={newUser.password}
            onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
          />
          <select
            value={newUser.role}
            onChange={(e) =>
              setNewUser({ ...newUser, role: e.target.value as UserRole })
            }
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
          >
            <option value="maint">Maintenance</option>
            <option value="sup">Supervisor</option>
            <option value="view">Viewer</option>
            <option value="admin">Admin</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-limeAccent px-4 py-1.5 text-xs font-bold text-midnight hover:bg-limeHover"
          >
            <Plus className="h-3.5 w-3.5" /> Create ID
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase text-muted">
                <th className="py-2 pr-3">User ID</th>
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Access Level</th>
                <th className="py-2 pr-3">Reset Password</th>
                <th className="py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const isSelf =
                  u.loginId.toLowerCase() === currentUser.loginId.toLowerCase();
                return (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-3 font-bold text-ink">{u.loginId}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{u.fullName}</td>
                    <td className="py-2.5 pr-3">
                      <select
                        disabled={isSelf}
                        value={u.role}
                        onChange={(e) =>
                          changeUserRole(u.id, e.target.value as UserRole)
                        }
                        className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold disabled:bg-slate-100"
                      >
                        {(["admin", "maint", "sup", "view"] as UserRole[]).map(
                          (r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          )
                        )}
                      </select>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="password"
                          placeholder="new pw"
                          value={pwDrafts[u.id] || ""}
                          onChange={(e) =>
                            setPwDrafts((prev) => ({
                              ...prev,
                              [u.id]: e.target.value,
                            }))
                          }
                          className="w-28 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => resetPassword(u.id)}
                          className="rounded-xl bg-slate-100 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-200"
                        >
                          <Check className="inline h-3 w-3" /> Set
                        </button>
                      </div>
                    </td>
                    <td className="py-2.5 text-right">
                      {isSelf ? (
                        <span className="text-[11px] italic text-muted">you</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => deleteUser(u)}
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Log Timeline */}
      <div className="glass-card rounded-bento p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-ink">
              Activity History ({filteredLogs.length} entries)
            </h3>
            <p className="text-xs text-muted">
              Immutable log of logins, machine edits, and field-level diffs
            </p>
          </div>
          <a
            href="/api/audit/csv"
            className="inline-flex items-center gap-1.5 rounded-full bg-midnight px-4 py-2 text-xs font-semibold text-white hover:bg-midnightLight"
          >
            <Download className="h-3.5 w-3.5" /> Download CSV
          </a>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <select
            value={userFilter}
            onChange={(e) => setUserFilter(e.target.value)}
            className="rounded-full border border-slate-200 bg-white px-3 py-2 text-xs"
          >
            <option value="">All users</option>
            {distinctUsers.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rounded-full border border-slate-200 bg-white px-3 py-2 text-xs"
          >
            <option value="">All actions</option>
            {distinctActions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <select
            value={machineFilter}
            onChange={(e) => setMachineFilter(e.target.value)}
            className="rounded-full border border-slate-200 bg-white px-3 py-2 text-xs"
          >
            <option value="">All machines</option>
            {distinctMachines.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted" />
            <input
              type="text"
              placeholder="Search user, machine, change..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full rounded-full border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs"
            />
          </div>
        </div>

        <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto text-xs">
          {filteredLogs.slice(0, 200).map((e) => (
            <div key={e.id} className="py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-ink">
                    {e.action}
                  </span>
                  <span className="font-bold text-ink">{e.actorLoginId}</span>
                  {e.actorName && (
                    <span className="text-muted">({e.actorName})</span>
                  )}
                  {e.machineLabel && (
                    <span className="text-indigoAccent font-semibold">
                      • {e.machineLabel}
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-muted tabular-nums">
                  {new Date(e.occurredAt).toLocaleString()}
                </span>
              </div>
              <div className="mt-1 text-slate-600">{e.details}</div>
              {e.changes && e.changes.length > 0 && (
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[11px] text-muted">
                  {e.changes.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
