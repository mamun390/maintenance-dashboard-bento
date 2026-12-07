"use client";

import React, { useEffect, useState } from "react";
import { Check, Plus, Save, Trash2, Upload, XCircle } from "lucide-react";
import {
  ACTION_OWNERS,
  ACTION_STATUSES,
  computeCausePareto,
  computeMonthlySeries,
  hasPermission,
  MONTHS,
} from "@/lib/kpi-engine";
import type {
  ActionOwner,
  ActionPlan,
  ActionStatus,
  DowntimeCategory,
  DowntimeEvent,
  Machine,
  MachineDetail,
  MonthlyMetric,
  UserProfile,
} from "@/lib/types";

interface DataEntryViewProps {
  machine: MachineDetail;
  categories: DowntimeCategory[];
  user: UserProfile;
  onRefreshMachine: (updated: MachineDetail) => void;
  onRefreshCategories: () => Promise<void>;
  onNotify: (msg: string, tone?: "ok" | "warn" | "err") => void;
}

type EntryTab = "monthly" | "downtime" | "actions" | "info";

function fmtShortDate(iso: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [y, m, d] = iso.split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1]} '${y.slice(2)}`;
}

export function DataEntryView({
  machine,
  categories,
  user,
  onRefreshMachine,
  onRefreshCategories,
  onNotify,
}: DataEntryViewProps) {
  const [tab, setTab] = useState<EntryTab>("monthly");
  const [saving, setSaving] = useState(false);
  const [monthlyDirty, setMonthlyDirty] = useState(false);
  const [infoDirty, setInfoDirty] = useState(false);

  const isAdmin = hasPermission(user.role, "info");
  const canDelete = hasPermission(user.role, "del");

  // Monthly Matrix buffer
  const [monthlyRows, setMonthlyRows] = useState<MonthlyMetric[]>(machine.monthly);
  useEffect(() => {
    setMonthlyRows(machine.monthly);
    setMonthlyDirty(false);
  }, [machine.id, machine.monthly]);

  // Editable buffer for existing Downtime Log rows
  const [dtDrafts, setDtDrafts] = useState<DowntimeEvent[]>(machine.downtimeEvents);
  const [dirtyDtIds, setDirtyDtIds] = useState<Record<number, boolean>>({});
  useEffect(() => {
    setDtDrafts(machine.downtimeEvents);
    setDirtyDtIds({});
  }, [machine.id, machine.downtimeEvents]);

  // Editable buffer for existing Action Plan rows
  const [actDrafts, setActDrafts] = useState<ActionPlan[]>(machine.actionPlans);
  const [dirtyActIds, setDirtyActIds] = useState<Record<number, boolean>>({});
  useEffect(() => {
    setActDrafts(machine.actionPlans);
    setDirtyActIds({});
  }, [machine.id, machine.actionPlans]);

  // Quick Add Downtime form
  const [newDt, setNewDt] = useState({
    eventDate: new Date().toISOString().slice(0, 10),
    reason: "",
    categoryName: "",
    breakdownHrs: "",
  });

  // Quick Add Action form
  const [newAct, setNewAct] = useState({
    issueItem: "",
    actionText: "",
    owner: "Maintenance" as ActionOwner,
    status: "Ongoing" as ActionStatus,
  });

  // Machine Info & Targets form
  const [infoForm, setInfoForm] = useState<Partial<Machine>>({});
  useEffect(() => {
    setInfoForm({
      title: machine.title,
      subtitle: machine.subtitle,
      badge: machine.badge,
      equipmentName: machine.equipmentName,
      assetId: machine.assetId,
      equipmentType: machine.equipmentType,
      areaLine: machine.areaLine,
      criticality: machine.criticality,
      owner: machine.owner,
      yearLabel: machine.yearLabel,
      footerText: machine.footerText,
      mtbfTarget: machine.mtbfTarget,
      mttrTarget: machine.mttrTarget,
      pmTarget: machine.pmTarget,
      costTarget: machine.costTarget,
      oeeTarget: machine.oeeTarget,
      oeeManual: machine.oeeManual,
      plannedWorkPct: machine.plannedWorkPct,
      photoUrl: machine.photoUrl,
    });
    setInfoDirty(false);
  }, [machine]);

  const series = computeMonthlySeries(monthlyRows);
  const ytdRun = series.reduce((a, r) => a + r.runHrs, 0);
  const ytdBh = series.reduce((a, r) => a + r.breakdownHrs, 0);
  const ytdEf = series.reduce((a, r) => a + r.ef, 0);
  const { all: causeSummary, totalHours: causeTotal } = computeCausePareto(
    dtDrafts,
    categories
  );

  const saveMonthly = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/machines/${machine.id}/monthly`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: monthlyRows }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to save monthly data");
      onRefreshMachine(json.machine);
      setMonthlyDirty(false);
      onNotify("Monthly metrics saved & synced live", "ok");
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "Save failed", "err");
    } finally {
      setSaving(false);
    }
  };

  const addCategoryInteractive = async (): Promise<string | null> => {
    const nm = window.prompt(
      "Add a new downtime category\n\nIt will appear in Category dropdowns and Downtime by Cause for ALL machines:"
    );
    if (!nm || !nm.trim()) return null;
    const res = await fetch("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: nm.trim() }),
    });
    const json = await res.json();
    if (!res.ok) {
      onNotify(json.error?.message || "Failed to add category", "err");
      return null;
    }
    await onRefreshCategories();
    onNotify(`Category "${json.category.name}" added`, "ok");
    return json.category.name as string;
  };

  const addDowntime = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/machines/${machine.id}/downtime`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventDate: newDt.eventDate || null,
          reason: newDt.reason,
          categoryName: newDt.categoryName,
          breakdownHrs: parseFloat(newDt.breakdownHrs) || 0,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to log downtime");
      onRefreshMachine(json.machine);
      setNewDt({ ...newDt, reason: "", breakdownHrs: "" });
      onNotify("Downtime event logged", "ok");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Error", "err");
    } finally {
      setSaving(false);
    }
  };

  const saveDowntimeRow = async (ev: DowntimeEvent) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/downtime/${ev.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventDate: ev.eventDate || null,
          reason: ev.reason,
          categoryName: ev.categoryName,
          breakdownHrs: Number(ev.breakdownHrs) || 0,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Update failed");
      onRefreshMachine(json.machine);
      onNotify("Downtime row updated", "ok");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Error", "err");
    } finally {
      setSaving(false);
    }
  };

  const deleteDowntime = async (eventId: number) => {
    if (!canDelete) return;
    const res = await fetch(`/api/downtime/${eventId}`, { method: "DELETE" });
    const json = await res.json();
    if (res.ok) {
      onRefreshMachine(json.machine);
      onNotify("Downtime entry deleted", "warn");
    }
  };

  const deleteCategory = async (catId: number, catName: string) => {
    if (!window.confirm(`Delete custom category "${catName}"?`)) return;
    const res = await fetch(`/api/categories/${catId}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      onNotify(json.error?.message || "Cannot delete category", "err");
      return;
    }
    await onRefreshCategories();
    onNotify(`Category "${catName}" deleted`, "warn");
  };

  const addAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAct.issueItem.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/machines/${machine.id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newAct),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to add action");
      onRefreshMachine(json.machine);
      setNewAct({ issueItem: "", actionText: "", owner: "Maintenance", status: "Ongoing" });
      onNotify("Action item added", "ok");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Error", "err");
    } finally {
      setSaving(false);
    }
  };

  const saveActionRow = async (a: ActionPlan) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/actions/${a.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          issueItem: a.issueItem,
          actionText: a.actionText,
          owner: a.owner,
          status: a.status,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to update action");
      onRefreshMachine(json.machine);
      onNotify("Action plan updated", "ok");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Error", "err");
    } finally {
      setSaving(false);
    }
  };

  const deleteAction = async (actionId: number) => {
    if (!canDelete) return;
    const res = await fetch(`/api/actions/${actionId}`, { method: "DELETE" });
    const json = await res.json();
    if (res.ok) {
      onRefreshMachine(json.machine);
      onNotify("Action item removed", "warn");
    }
  };

  const saveMachineInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/machines/${machine.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(infoForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to update machine");
      onRefreshMachine(json.machine);
      setInfoDirty(false);
      onNotify("Machine settings & targets saved", "ok");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Error", "err");
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 560 / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
        setInfoForm((prev) => ({
          ...prev,
          photoUrl: canvas.toDataURL("image/jpeg", 0.7),
        }));
        setInfoDirty(true);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const emergencyWorkReadout = Number(
    (100 - (Number(infoForm.plannedWorkPct) || 0)).toFixed(1)
  );

  return (
    <div className="space-y-5">
      {/* Tab Header */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-bento p-5">
        <div>
          <h2 className="text-lg font-bold text-ink">
            Data Entry — {machine.equipmentName}
          </h2>
          <p className="text-xs text-muted">
            Focused input workspace • Changes sync live to all dashboards
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 rounded-full bg-slate-100 p-1">
          {(
            [
              ["monthly", "Monthly Matrix"],
              ["downtime", "Downtime & Causes"],
              ["actions", "Action Plan"],
              ["info", "Targets & Machine Info"],
            ] as [EntryTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                tab === id
                  ? "bg-midnight text-white shadow-sm"
                  : "text-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: Monthly Performance Matrix */}
      {tab === "monthly" && (
        <div className="glass-card rounded-bento p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-ink">
                Monthly Operational Data ({machine.yearLabel})
              </h3>
              <p className="text-xs text-muted">
                MTBF = Run hrs ÷ Freq • MTTR = Breakdown hrs ÷ Freq (Freq 0 counts as 1 when month has data)
              </p>
            </div>
            <div className="flex items-center gap-2">
              {monthlyDirty && (
                <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-800">
                  Unsaved changes
                </span>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={saveMonthly}
                className="inline-flex items-center gap-1.5 rounded-full bg-limeAccent px-5 py-2 text-xs font-bold text-midnight transition hover:bg-limeHover disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? "Saving..." : "Confirm & Save Monthly"}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-muted">
                  <th className="py-2 pr-3">Month</th>
                  <th className="py-2 pr-2">Run hrs</th>
                  <th className="py-2 pr-2">Freq (BD)</th>
                  <th className="py-2 pr-3 text-emerald-700">MTBF (calc)</th>
                  <th className="py-2 pr-2">BD hrs</th>
                  <th className="py-2 pr-3 text-orange-700">MTTR (calc)</th>
                  <th className="py-2 pr-2">PM %</th>
                  <th className="py-2">Cost k€</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {series.map((r, idx) => {
                  const updateField = (field: keyof MonthlyMetric, val: string) => {
                    const num = parseFloat(val);
                    setMonthlyDirty(true);
                    setMonthlyRows((prev) =>
                      prev.map((row) =>
                        row.month === r.month
                          ? { ...row, [field]: Number.isNaN(num) ? 0 : num }
                          : row
                      )
                    );
                  };
                  return (
                    <tr key={r.month} className="hover:bg-slate-50/70">
                      <td className="py-2 pr-3 font-bold text-ink">{r.label}</td>
                      <td className="py-1.5 pr-2">
                        <input
                          type="number"
                          step="any"
                          value={monthlyRows[idx]?.runHrs ?? 0}
                          onChange={(e) => updateField("runHrs", e.target.value)}
                          className="w-24 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums focus:border-indigoAccent focus:outline-none"
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <input
                          type="number"
                          step="1"
                          value={monthlyRows[idx]?.freq ?? 0}
                          onChange={(e) => updateField("freq", e.target.value)}
                          className="w-20 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums focus:border-indigoAccent focus:outline-none"
                        />
                      </td>
                      <td className="py-1.5 pr-3 font-bold text-emerald-700 tabular-nums">
                        {r.ef ? r.mtbf.toFixed(1) : "—"}
                      </td>
                      <td className="py-1.5 pr-2">
                        <input
                          type="number"
                          step="any"
                          value={monthlyRows[idx]?.breakdownHrs ?? 0}
                          onChange={(e) => updateField("breakdownHrs", e.target.value)}
                          className="w-24 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums focus:border-indigoAccent focus:outline-none"
                        />
                      </td>
                      <td className="py-1.5 pr-3 font-bold text-orange-700 tabular-nums">
                        {r.ef ? r.mttr.toFixed(2) : "—"}
                      </td>
                      <td className="py-1.5 pr-2">
                        <input
                          type="number"
                          step="any"
                          value={monthlyRows[idx]?.pmPct ?? 0}
                          onChange={(e) => updateField("pmPct", e.target.value)}
                          className="w-20 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums focus:border-indigoAccent focus:outline-none"
                        />
                      </td>
                      <td className="py-1.5">
                        <input
                          type="number"
                          step="any"
                          value={monthlyRows[idx]?.costKeur ?? 0}
                          onChange={(e) => updateField("costKeur", e.target.value)}
                          className="w-20 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums focus:border-indigoAccent focus:outline-none"
                        />
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-slate-100/80 font-bold text-ink">
                  <td className="py-2.5 pr-3">YTD</td>
                  <td className="py-2.5 pr-2 tabular-nums">{ytdRun.toFixed(1)}</td>
                  <td className="py-2.5 pr-2 tabular-nums">{ytdEf}</td>
                  <td className="py-2.5 pr-3 text-emerald-700 tabular-nums">
                    {ytdEf ? (ytdRun / ytdEf).toFixed(1) : "—"}
                  </td>
                  <td className="py-2.5 pr-2 tabular-nums">{ytdBh.toFixed(1)}</td>
                  <td className="py-2.5 pr-3 text-orange-700 tabular-nums">
                    {ytdEf ? (ytdBh / ytdEf).toFixed(2) : "—"}
                  </td>
                  <td colSpan={2}></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Downtime Log + Inline Edit + Auto-Calculated Causes */}
      {tab === "downtime" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.6fr_1fr]">
          <div className="glass-card rounded-bento p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-ink">Downtime Event Log</h3>
              <p className="text-xs text-muted">
                Entries with the same cause name are summed automatically in Top Downtime Causes.
              </p>
            </div>
            <form
              onSubmit={addDowntime}
              className="grid grid-cols-1 gap-2.5 rounded-2xl bg-slate-50 p-3.5 md:grid-cols-2 lg:grid-cols-[135px_minmax(130px,1fr)_150px_85px_auto]"
            >
              <input
                type="date"
                value={newDt.eventDate}
                onChange={(e) => setNewDt({ ...newDt, eventDate: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                placeholder="Reason / description"
                value={newDt.reason}
                onChange={(e) => setNewDt({ ...newDt, reason: e.target.value })}
                className="min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <select
                value={newDt.categoryName}
                onChange={async (e) => {
                  if (e.target.value === "__add__") {
                    const created = await addCategoryInteractive();
                    setNewDt({ ...newDt, categoryName: created || "" });
                  } else {
                    setNewDt({ ...newDt, categoryName: e.target.value });
                  }
                }}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="">Select category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
                {isAdmin && <option value="__add__">➕ Add new category…</option>}
              </select>
              <input
                type="number"
                step="any"
                placeholder="Hrs"
                value={newDt.breakdownHrs}
                onChange={(e) => setNewDt({ ...newDt, breakdownHrs: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-midnight px-3.5 py-1.5 text-xs font-bold text-white hover:bg-midnightLight"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </form>

            <div className="max-h-[480px] overflow-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase text-muted">
                    <th className="py-2 pr-2">Date</th>
                    <th className="py-2 pr-2">Reason</th>
                    <th className="py-2 pr-2">Category</th>
                    <th className="py-2 pr-2">B. Hour</th>
                    <th className="py-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dtDrafts.map((ev) => {
                    const updateRow = (patch: Partial<DowntimeEvent>) => {
                      setDirtyDtIds((prev) => ({ ...prev, [ev.id]: true }));
                      setDtDrafts((prev) =>
                        prev.map((row) => (row.id === ev.id ? { ...row, ...patch } : row))
                      );
                    };
                    return (
                      <tr key={ev.id} className="hover:bg-slate-50/70">
                        <td className="py-1.5 pr-2 align-top">
                          <input
                            type="date"
                            value={ev.eventDate || ""}
                            onChange={(e) => updateRow({ eventDate: e.target.value || null })}
                            className="w-32 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
                          />
                          {ev.eventDate && (
                            <div className="mt-0.5 text-[10px] font-bold text-indigoAccent">
                              {fmtShortDate(ev.eventDate)}
                            </div>
                          )}
                        </td>
                        <td className="py-1.5 pr-2 align-top">
                          <input
                            type="text"
                            value={ev.reason}
                            onChange={(e) => updateRow({ reason: e.target.value })}
                            className="w-full min-w-[140px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="py-1.5 pr-2 align-top">
                          <select
                            value={ev.categoryName}
                            onChange={async (e) => {
                              if (e.target.value === "__add__") {
                                const created = await addCategoryInteractive();
                                if (created) updateRow({ categoryName: created });
                              } else {
                                updateRow({ categoryName: e.target.value });
                              }
                            }}
                            className="w-36 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                          >
                            <option value="">Select category</option>
                            {categories.map((c) => (
                              <option key={c.id} value={c.name}>
                                {c.name}
                              </option>
                            ))}
                            {isAdmin && <option value="__add__">➕ Add new category…</option>}
                          </select>
                        </td>
                        <td className="py-1.5 pr-2 align-top">
                          <input
                            type="number"
                            step="any"
                            value={ev.breakdownHrs}
                            onChange={(e) =>
                              updateRow({ breakdownHrs: parseFloat(e.target.value) || 0 })
                            }
                            className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs tabular-nums"
                          />
                        </td>
                        <td className="py-1.5 align-top whitespace-nowrap text-right">
                          {dirtyDtIds[ev.id] && (
                            <button
                              type="button"
                              onClick={() => saveDowntimeRow(ev)}
                              className="mr-1 rounded-lg bg-limeAccent px-2 py-1 text-[11px] font-bold text-midnight"
                              title="Save row changes"
                            >
                              Save
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => deleteDowntime(ev.id)}
                              className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                              title="Delete event (Admin)"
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

          {/* Auto-Calculated Downtime by Cause */}
          <div className="glass-card rounded-bento p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink">Downtime by Cause</h3>
                <p className="text-xs text-muted">Auto-calculated from log</p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={addCategoryInteractive}
                  className="rounded-full bg-midnight px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-midnightLight"
                >
                  + Add Category
                </button>
              )}
            </div>
            <div className="max-h-[480px] divide-y divide-slate-100 overflow-y-auto text-xs">
              {causeSummary.map((c) => {
                const catObj = categories.find((x) => x.id === c.categoryId);
                return (
                  <div key={c.name} className="flex items-center justify-between py-2">
                    <span className="font-semibold text-ink">{c.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-bold tabular-nums text-ink">
                        {c.hours.toFixed(2)} h
                      </span>
                      {isAdmin && catObj && !catObj.isBase && (
                        <button
                          type="button"
                          onClick={() => deleteCategory(catObj.id, catObj.name)}
                          className="text-rose-500 hover:text-rose-700"
                          title="Delete custom category"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              <div className="flex items-center justify-between pt-3 font-extrabold text-ink">
                <span>Total</span>
                <span className="tabular-nums">{causeTotal.toFixed(2)} h</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Action Focus & Plan (Full Inline Editing) */}
      {tab === "actions" && (
        <div className="glass-card rounded-bento p-5 space-y-4">
          <h3 className="text-sm font-bold text-ink">Action Focus &amp; Plan</h3>
          <form
            onSubmit={addAction}
            className="grid grid-cols-1 gap-2.5 rounded-2xl bg-slate-50 p-3.5 md:grid-cols-2 lg:grid-cols-[minmax(140px,1fr)_minmax(180px,1.5fr)_130px_120px_auto]"
          >
            <input
              type="text"
              placeholder="Issue / Item"
              value={newAct.issueItem}
              onChange={(e) => setNewAct({ ...newAct, issueItem: e.target.value })}
              className="min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              placeholder="Corrective action"
              value={newAct.actionText}
              onChange={(e) => setNewAct({ ...newAct, actionText: e.target.value })}
              className="min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <select
              value={newAct.owner}
              onChange={(e) => setNewAct({ ...newAct, owner: e.target.value as ActionOwner })}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            >
              {ACTION_OWNERS.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
            <select
              value={newAct.status}
              onChange={(e) => setNewAct({ ...newAct, status: e.target.value as ActionStatus })}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            >
              {ACTION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-midnight px-3.5 py-1.5 text-xs font-bold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase text-muted">
                  <th className="py-2 pr-2">Issue / Item</th>
                  <th className="py-2 pr-2">Action</th>
                  <th className="py-2 pr-2">Owner</th>
                  <th className="py-2 pr-2">Status</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {actDrafts.map((a) => {
                  const updateAct = (patch: Partial<ActionPlan>) => {
                    setDirtyActIds((prev) => ({ ...prev, [a.id]: true }));
                    setActDrafts((prev) =>
                      prev.map((row) => (row.id === a.id ? { ...row, ...patch } : row))
                    );
                  };
                  return (
                    <tr key={a.id}>
                      <td className="py-2 pr-2">
                        <input
                          type="text"
                          value={a.issueItem}
                          onChange={(e) => updateAct({ issueItem: e.target.value })}
                          className="w-full min-w-[130px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold"
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          type="text"
                          value={a.actionText}
                          onChange={(e) => updateAct({ actionText: e.target.value })}
                          className="w-full min-w-[180px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <select
                          value={a.owner}
                          onChange={(e) => updateAct({ owner: e.target.value as ActionOwner })}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                        >
                          {ACTION_OWNERS.map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-2">
                        <select
                          value={a.status}
                          onChange={(e) => updateAct({ status: e.target.value as ActionStatus })}
                          className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold"
                        >
                          {ACTION_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 whitespace-nowrap text-right">
                        {dirtyActIds[a.id] && (
                          <button
                            type="button"
                            onClick={() => saveActionRow(a)}
                            className="mr-1 rounded-lg bg-limeAccent px-2.5 py-1 text-[11px] font-bold text-midnight"
                          >
                            Save
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => deleteAction(a.id)}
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
      )}

      {/* TAB 4: Machine Info & Targets */}
      {tab === "info" && (
        <form onSubmit={saveMachineInfo} className="glass-card rounded-bento p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-ink">
                Targets &amp; Equipment Metadata
              </h3>
              <p className="text-xs text-muted">
                {isAdmin
                  ? "Full Admin access to edit title, subtitle, metadata, photo, and targets"
                  : "Maintenance role can edit OEE (manual) & Planned Work %"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {infoDirty && (
                <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-800">
                  Unsaved changes
                </span>
              )}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-full bg-limeAccent px-5 py-2 text-xs font-bold text-midnight hover:bg-limeHover"
              >
                <Check className="h-4 w-4" /> Confirm &amp; Save Settings
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                ["MTBF Target (h)", "mtbfTarget", true],
                ["MTTR Target (h)", "mttrTarget", true],
                ["PM Target (%)", "pmTarget", true],
                ["Cost Target (k€)", "costTarget", true],
                ["OEE Target (%)", "oeeTarget", true],
                ["OEE Manual (% — blank = auto)", "oeeManual", false],
                ["Planned Work (%)", "plannedWorkPct", false],
              ] as [string, keyof Machine, boolean][]
            ).map(([label, key, locked]) => (
              <label key={key} className="block text-xs">
                <span className="font-semibold text-muted">{label}</span>
                <input
                  type="number"
                  step="any"
                  disabled={Boolean(locked && !isAdmin)}
                  value={(infoForm[key] as number | null | undefined) ?? ""}
                  onChange={(e) => {
                    setInfoDirty(true);
                    setInfoForm((prev) => ({
                      ...prev,
                      [key]: e.target.value === "" ? null : parseFloat(e.target.value),
                    }));
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs disabled:bg-slate-100"
                />
              </label>
            ))}

            <label className="block text-xs">
              <span className="font-semibold text-muted">Emergency Work = 100 − Planned</span>
              <input
                type="text"
                disabled
                value={`${emergencyWorkReadout}%`}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-bold text-rose-700"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-slate-200/70 pt-4 sm:grid-cols-2">
            {(
              [
                ["Dashboard Title", "title"],
                ["Subtitle", "subtitle"],
              ] as [string, keyof Machine][]
            ).map(([label, key]) => (
              <label key={key} className="block text-xs">
                <span className="font-semibold text-muted">{label}</span>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={String(infoForm[key] ?? "")}
                  onChange={(e) => {
                    setInfoDirty(true);
                    setInfoForm((prev) => ({ ...prev, [key]: e.target.value }));
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs disabled:bg-slate-100"
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                ["Equipment Name", "equipmentName"],
                ["Asset ID", "assetId"],
                ["Badge Text", "badge"],
                ["Equipment Type", "equipmentType"],
                ["Area / Line", "areaLine"],
                ["Criticality", "criticality"],
                ["Owner", "owner"],
                ["Year Label", "yearLabel"],
                ["Data Source Footer", "footerText"],
              ] as [string, keyof Machine][]
            ).map(([label, key]) => (
              <label key={key} className="block text-xs">
                <span className="font-semibold text-muted">{label}</span>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={String(infoForm[key] ?? "")}
                  onChange={(e) => {
                    setInfoDirty(true);
                    setInfoForm((prev) => ({ ...prev, [key]: e.target.value }));
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs disabled:bg-slate-100"
                />
              </label>
            ))}
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-4 border-t border-slate-200/70 pt-4">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-slate-100 px-4 py-2 text-xs font-semibold text-ink hover:bg-slate-200">
                <Upload className="h-3.5 w-3.5" />
                Upload Machine Photo
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
              {infoForm.photoUrl && (
                <div className="flex items-center gap-2">
                  <img
                    src={infoForm.photoUrl}
                    alt="Preview"
                    className="h-14 w-20 rounded-xl object-cover ring-1 ring-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setInfoDirty(true);
                      setInfoForm((prev) => ({ ...prev, photoUrl: null }));
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-3 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Clear Photo
                  </button>
                </div>
              )}
            </div>
          )}
        </form>
      )}
    </div>
  );
}
