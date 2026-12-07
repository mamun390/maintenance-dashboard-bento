"use client";

import React, { useState } from "react";
import { X } from "lucide-react";
import { ACTION_OWNERS, ACTION_STATUSES } from "@/lib/kpi-engine";
import type {
  ActionOwner,
  ActionStatus,
  DowntimeCategory,
  MachineDetail,
} from "@/lib/types";

export function LogDowntimeDrawer({
  open,
  machine,
  categories,
  onClose,
  onSaved,
  onNotify,
}: {
  open: boolean;
  machine: MachineDetail;
  categories: DowntimeCategory[];
  onClose: () => void;
  onSaved: (updated: MachineDetail) => void;
  onNotify: (msg: string, tone?: "ok" | "warn" | "err") => void;
}) {
  const [eventDate, setEventDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [reason, setReason] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [breakdownHrs, setBreakdownHrs] = useState("");
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/machines/${machine.id}/downtime`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventDate: eventDate || null,
          reason,
          categoryName,
          breakdownHrs: parseFloat(breakdownHrs) || 0,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to log downtime");
      onSaved(json.machine);
      onNotify("Downtime logged & dashboard updated live", "ok");
      setReason("");
      setBreakdownHrs("");
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Error", "err");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-midnight/40 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-md flex-col justify-between bg-white p-6 shadow-2xl">
        <div>
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold uppercase text-indigoAccent">
                {machine.assetId}
              </span>
              <h3 className="mt-1 text-lg font-bold text-ink">
                Log Downtime Event
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-2 text-muted hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form id="quick-dt-form" onSubmit={submit} className="mt-5 space-y-4 text-xs">
            <label className="block">
              <span className="font-semibold text-muted">Event Date</span>
              <input
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="font-semibold text-muted">Category (Cause)</span>
              <select
                required
                value={categoryName}
                onChange={(e) => setCategoryName(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm"
              >
                <option value="">Select category...</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="font-semibold text-muted">Reason / Fault Description</span>
              <textarea
                rows={3}
                required
                placeholder="e.g. Sealing plate alignment drift..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="font-semibold text-muted">Breakdown Hours (hrs)</span>
              <input
                type="number"
                step="any"
                min="0"
                required
                placeholder="e.g. 2.5"
                value={breakdownHrs}
                onChange={(e) => setBreakdownHrs(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm tabular-nums"
              />
            </label>
          </form>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-slate-100 px-5 py-2.5 text-xs font-bold text-ink"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="quick-dt-form"
            disabled={saving}
            className="rounded-full bg-limeAccent px-6 py-2.5 text-xs font-bold text-midnight hover:bg-limeHover disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save & Update Live"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AddActionDrawer({
  open,
  machine,
  onClose,
  onSaved,
  onNotify,
}: {
  open: boolean;
  machine: MachineDetail;
  onClose: () => void;
  onSaved: (updated: MachineDetail) => void;
  onNotify: (msg: string, tone?: "ok" | "warn" | "err") => void;
}) {
  const [issueItem, setIssueItem] = useState("");
  const [actionText, setActionText] = useState("");
  const [owner, setOwner] = useState<ActionOwner>("Maintenance");
  const [status, setStatus] = useState<ActionStatus>("Ongoing");
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/machines/${machine.id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ issueItem, actionText, owner, status }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to add action");
      onSaved(json.machine);
      onNotify("Action item added", "ok");
      setIssueItem("");
      setActionText("");
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Error", "err");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-midnight/40 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-md flex-col justify-between bg-white p-6 shadow-2xl">
        <div>
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold uppercase text-indigoAccent">
                {machine.assetId}
              </span>
              <h3 className="mt-1 text-lg font-bold text-ink">
                Add Action Focus & Plan
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-2 text-muted hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form id="quick-act-form" onSubmit={submit} className="mt-5 space-y-4 text-xs">
            <label className="block">
              <span className="font-semibold text-muted">Issue / Item</span>
              <input
                type="text"
                required
                placeholder="e.g. Sealing (32.35h)"
                value={issueItem}
                onChange={(e) => setIssueItem(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="font-semibold text-muted">Corrective Action</span>
              <textarea
                rows={3}
                required
                placeholder="e.g. Replace sealing plate & align"
                value={actionText}
                onChange={(e) => setActionText(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="font-semibold text-muted">Owner</span>
              <select
                value={owner}
                onChange={(e) => setOwner(e.target.value as ActionOwner)}
                className="mt-1 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm"
              >
                {ACTION_OWNERS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="font-semibold text-muted">Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ActionStatus)}
                className="mt-1 w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm"
              >
                {ACTION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </form>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-slate-100 px-5 py-2.5 text-xs font-bold text-ink"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="quick-act-form"
            disabled={saving}
            className="rounded-full bg-limeAccent px-6 py-2.5 text-xs font-bold text-midnight hover:bg-limeHover disabled:opacity-60"
          >
            {saving ? "Saving..." : "Add Action"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ChangePasswordModal({
  open,
  onClose,
  onNotify,
}: {
  open: boolean;
  onClose: () => void;
  onNotify: (msg: string, tone?: "ok" | "warn" | "err") => void;
}) {
  const [cur, setCur] = useState("");
  const [pw1, setPw1] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (pw1.length < 4) return setErr("New password must be at least 4 characters.");
    if (pw1 !== pw2) return setErr("The two new passwords do not match.");
    const res = await fetch("/api/auth/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: cur, newPassword: pw1 }),
    });
    const json = await res.json();
    if (!res.ok) return setErr(json.error?.message || "Failed to update password.");
    onNotify("Password changed successfully", "ok");
    setCur("");
    setPw1("");
    setPw2("");
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-midnight/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
        <h3 className="text-base font-bold text-ink">Change My Password</h3>
        <form onSubmit={submit} className="mt-4 space-y-3 text-xs">
          <input
            type="password"
            placeholder="Current password"
            value={cur}
            onChange={(e) => setCur(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          <input
            type="password"
            placeholder="New password (min 4)"
            value={pw1}
            onChange={(e) => setPw1(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          <input
            type="password"
            placeholder="Repeat new password"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          {err && <p className="text-xs font-semibold text-rose-600">{err}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-slate-100 px-4 py-2 font-bold text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-full bg-limeAccent px-5 py-2 font-bold text-midnight"
            >
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
