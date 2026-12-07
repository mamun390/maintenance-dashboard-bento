"use client";

import React, { useRef, useState } from "react";
import { Download, FileJson, Upload } from "lucide-react";
import {
  computeCausePareto,
  computeMonthlySeries,
  hasPermission,
} from "@/lib/kpi-engine";
import type {
  DowntimeCategory,
  MachineDetail,
  MachineWithSummary,
  UserProfile,
} from "@/lib/types";

export function DataSheetView({
  machines,
  machineDetails,
  categories,
  user,
  onImported,
  onNotify,
}: {
  machines: MachineWithSummary[];
  machineDetails: MachineDetail[];
  categories: DowntimeCategory[];
  user: UserProfile;
  onImported: () => Promise<void>;
  onNotify: (msg: string, tone?: "ok" | "warn" | "err") => void;
}) {
  const [selectedSheet, setSelectedSheet] = useState<string>("summary");
  const fileRef = useRef<HTMLInputElement | null>(null);
  const canImport = hasPermission(user.role, "imp");

  const activeDetail =
    selectedSheet === "summary"
      ? null
      : machineDetails.find((m) => String(m.id) === selectedSheet) ?? null;

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch("/api/import/json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Import failed");
      await onImported();
      onNotify(`Imported ${json.updatedMachines} machine(s) from "${file.name}"`, "ok");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Invalid JSON file", "err");
    }
  };

  return (
    <div className="space-y-5">
      <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-bento p-5">
        <div>
          <h2 className="text-lg font-bold text-ink">
            Data Sheet — Confirmed Fleet &amp; Machine Sheets
          </h2>
          <p className="text-xs text-muted">
            Switch between Summary and individual machine sheets • Export Excel (.xlsx) or V20 JSON
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedSheet}
            onChange={(e) => setSelectedSheet(e.target.value)}
            className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-ink"
            aria-label="Select sheet"
          >
            <option value="summary">Summary (All {machines.length} Machines)</option>
            {machines.map((m, idx) => (
              <option key={m.id} value={String(m.id)}>
                {idx + 1}. {m.equipmentName}
              </option>
            ))}
          </select>

          {canImport && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-ink transition hover:bg-slate-50"
              >
                <Upload className="h-3.5 w-3.5" /> Import JSON
              </button>
            </>
          )}

          <a
            href="/api/export/json"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-ink transition hover:bg-slate-50"
          >
            <FileJson className="h-4 w-4" /> Export V20 JSON
          </a>
          <a
            href="/api/export/xlsx"
            className="inline-flex items-center gap-1.5 rounded-full bg-limeAccent px-4 py-2 text-xs font-bold text-midnight transition hover:bg-limeHover"
          >
            <Download className="h-4 w-4" /> Download Excel (.xlsx)
          </a>
        </div>
      </div>

      {selectedSheet === "summary" || !activeDetail ? (
        <div className="glass-card overflow-hidden rounded-bento p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-muted">
                  <th className="py-2.5 pr-3">#</th>
                  <th className="py-2.5 pr-3">Equipment</th>
                  <th className="py-2.5 pr-3">Asset ID</th>
                  <th className="py-2.5 pr-3">Run hrs</th>
                  <th className="py-2.5 pr-3">BD hrs</th>
                  <th className="py-2.5 pr-3">BDs</th>
                  <th className="py-2.5 pr-3">MTBF</th>
                  <th className="py-2.5 pr-3">MTTR</th>
                  <th className="py-2.5 pr-3">PM %</th>
                  <th className="py-2.5 pr-3">Cost k€</th>
                  <th className="py-2.5 pr-3">OEE %</th>
                  <th className="py-2.5 pr-3">Planned %</th>
                  <th className="py-2.5">Downtime (h)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {machines.map((m, idx) => {
                  const s = m.summary;
                  return (
                    <tr
                      key={m.id}
                      onClick={() => setSelectedSheet(String(m.id))}
                      className="cursor-pointer hover:bg-slate-50/70"
                      title="Click to inspect machine sheet"
                    >
                      <td className="py-2.5 pr-3 font-bold text-muted">{idx + 1}</td>
                      <td className="py-2.5 pr-3 font-bold text-ink">{m.equipmentName}</td>
                      <td className="py-2.5 pr-3 text-muted">{m.assetId}</td>
                      <td className="py-2.5 pr-3">{s.runHrsYtd}</td>
                      <td className="py-2.5 pr-3">{s.breakdownHrsYtd}</td>
                      <td className="py-2.5 pr-3">{s.breakdownsCount}</td>
                      <td className="py-2.5 pr-3 font-semibold text-emerald-700">{s.mtbfAvg}h</td>
                      <td className="py-2.5 pr-3 font-semibold text-orange-700">{s.mttrAvg}h</td>
                      <td className="py-2.5 pr-3">{s.pmAvg}%</td>
                      <td className="py-2.5 pr-3">{s.costAvg}</td>
                      <td className="py-2.5 pr-3 font-bold text-indigoAccent">{s.oeePct}%</td>
                      <td className="py-2.5 pr-3">{s.plannedWorkPct}%</td>
                      <td className="py-2.5 font-bold text-rose-700">{s.totalDowntimeHrs}h</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <MachineSheetDetail machine={activeDetail} categories={categories} />
      )}
    </div>
  );
}

function MachineSheetDetail({
  machine,
  categories,
}: {
  machine: MachineDetail;
  categories: DowntimeCategory[];
}) {
  const series = computeMonthlySeries(machine.monthly);
  const { all: causeRows, totalHours } = computeCausePareto(
    machine.downtimeEvents,
    categories
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="glass-card rounded-bento p-5">
          <h3 className="mb-3 text-sm font-bold text-ink">Machine Information</h3>
          <table className="w-full text-xs">
            <tbody className="divide-y divide-slate-100">
              {[
                ["Dashboard Title", machine.title],
                ["Subtitle", machine.subtitle],
                ["Badge Text", machine.badge],
                ["Equipment Name", machine.equipmentName],
                ["Asset ID", machine.assetId],
                ["Equipment Type", machine.equipmentType],
                ["Area / Line", machine.areaLine],
                ["Criticality", machine.criticality],
                ["Owner", machine.owner],
                ["Year Label", machine.yearLabel],
                ["Data Source Footer", machine.footerText],
              ].map(([k, v]) => (
                <tr key={k}>
                  <td className="py-1.5 font-semibold text-muted">{k}</td>
                  <td className="py-1.5 text-right font-medium text-ink">{v || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="glass-card rounded-bento p-5">
          <h3 className="mb-3 text-sm font-bold text-ink">Targets &amp; Work Ratio</h3>
          <table className="w-full text-xs">
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {[
                ["MTBF Target (h)", machine.mtbfTarget],
                ["MTTR Target (h)", machine.mttrTarget],
                ["PM Adherence Target (%)", machine.pmTarget],
                ["Cost Target (k€)", machine.costTarget],
                ["OEE Target (%)", machine.oeeTarget],
                ["OEE (%) — Manual Entry", machine.oeeManual !== null ? machine.oeeManual : "(auto)"],
                ["Planned Work (%)", machine.plannedWorkPct],
                ["Emergency Work (%)", machine.summary.emergencyWorkPct],
              ].map(([k, v]) => (
                <tr key={String(k)}>
                  <td className="py-1.5 font-semibold text-muted">{k}</td>
                  <td className="py-1.5 text-right font-bold text-ink">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="glass-card rounded-bento p-5">
        <h3 className="mb-3 text-sm font-bold text-ink">Monthly Data + YTD</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase text-muted">
                <th className="py-2 pr-3">Month</th>
                <th className="py-2 pr-3">Run hrs</th>
                <th className="py-2 pr-3">Freq (eff)</th>
                <th className="py-2 pr-3">MTBF (h)</th>
                <th className="py-2 pr-3">BD hrs</th>
                <th className="py-2 pr-3">MTTR (h)</th>
                <th className="py-2 pr-3">PM %</th>
                <th className="py-2">Cost k€</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {series.map((r) => (
                <tr key={r.month}>
                  <td className="py-1.5 pr-3 font-bold">{r.label}</td>
                  <td className="py-1.5 pr-3">{r.runHrs}</td>
                  <td className="py-1.5 pr-3">{r.ef}</td>
                  <td className="py-1.5 pr-3 font-semibold text-emerald-700">{r.ef ? r.mtbf : "—"}</td>
                  <td className="py-1.5 pr-3">{r.breakdownHrs}</td>
                  <td className="py-1.5 pr-3 font-semibold text-orange-700">{r.ef ? r.mttr : "—"}</td>
                  <td className="py-1.5 pr-3">{r.pmPct}</td>
                  <td className="py-1.5">{r.costKeur}</td>
                </tr>
              ))}
              <tr className="bg-slate-100 font-bold">
                <td className="py-2 pr-3">YTD</td>
                <td className="py-2 pr-3">{machine.summary.runHrsYtd}</td>
                <td className="py-2 pr-3">{series.reduce((a, r) => a + r.ef, 0)}</td>
                <td className="py-2 pr-3 text-emerald-700">{machine.summary.mtbfAvg}</td>
                <td className="py-2 pr-3">{machine.summary.breakdownHrsYtd}</td>
                <td className="py-2 pr-3 text-orange-700">{machine.summary.mttrAvg}</td>
                <td className="py-2 pr-3">{machine.summary.pmAvg}%</td>
                <td className="py-2">{machine.summary.costAvg}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="glass-card rounded-bento p-5">
          <h3 className="mb-3 text-sm font-bold text-ink">
            Downtime Log ({machine.downtimeEvents.length})
          </h3>
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase text-muted">
                  <th className="py-1.5 pr-2">Date</th>
                  <th className="py-1.5 pr-2">Reason</th>
                  <th className="py-1.5 pr-2">Category</th>
                  <th className="py-1.5">Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {machine.downtimeEvents.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-3 text-muted">(no entries)</td>
                  </tr>
                ) : (
                  machine.downtimeEvents.map((e) => (
                    <tr key={e.id}>
                      <td className="py-1.5 pr-2 whitespace-nowrap text-muted">{e.eventDate || "—"}</td>
                      <td className="py-1.5 pr-2">{e.reason}</td>
                      <td className="py-1.5 pr-2 font-medium">{e.categoryName || "—"}</td>
                      <td className="py-1.5 font-bold tabular-nums">{e.breakdownHrs}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="glass-card rounded-bento p-5">
          <h3 className="mb-3 text-sm font-bold text-ink">
            Downtime by Cause (Auto-Calculated)
          </h3>
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase text-muted">
                  <th className="py-1.5 pr-2">Cause</th>
                  <th className="py-1.5 pr-2">Hours</th>
                  <th className="py-1.5">% of Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {causeRows.map((c) => (
                  <tr key={c.name}>
                    <td className="py-1.5 pr-2 font-medium">{c.name}</td>
                    <td className="py-1.5 pr-2">{c.hours}</td>
                    <td className="py-1.5">{c.pctOfTotal}%</td>
                  </tr>
                ))}
                <tr className="bg-slate-100 font-bold">
                  <td className="py-1.5 pr-2">Total</td>
                  <td className="py-1.5 pr-2">{totalHours}</td>
                  <td className="py-1.5">{totalHours > 0 ? "100%" : "0%"}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="glass-card rounded-bento p-5">
        <h3 className="mb-3 text-sm font-bold text-ink">
          Action Focus &amp; Plan ({machine.actionPlans.length})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase text-muted">
                <th className="py-1.5 pr-3">Issue / Item</th>
                <th className="py-1.5 pr-3">Action</th>
                <th className="py-1.5 pr-3">Owner</th>
                <th className="py-1.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {machine.actionPlans.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-3 text-muted">(no entries)</td>
                </tr>
              ) : (
                machine.actionPlans.map((a) => (
                  <tr key={a.id}>
                    <td className="py-1.5 pr-3 font-semibold">{a.issueItem}</td>
                    <td className="py-1.5 pr-3">{a.actionText}</td>
                    <td className="py-1.5 pr-3">{a.owner}</td>
                    <td className="py-1.5 font-bold">{a.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
