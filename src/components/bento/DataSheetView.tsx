"use client";

import React from "react";
import { Download, FileJson } from "lucide-react";
import type { MachineWithSummary } from "@/lib/types";

export function DataSheetView({ machines }: { machines: MachineWithSummary[] }) {
  return (
    <div className="space-y-5">
      <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-bento p-5">
        <div>
          <h2 className="text-lg font-bold text-ink">
            Data Sheet — Confirmed Fleet Summary
          </h2>
          <p className="text-xs text-muted">
            Live multi-machine summary table • Export full multi-sheet Excel (.xlsx) or V20 JSON backup
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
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
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-3 font-bold text-muted">{idx + 1}</td>
                    <td className="py-2.5 pr-3 font-bold text-ink">
                      {m.equipmentName}
                    </td>
                    <td className="py-2.5 pr-3 text-muted">{m.assetId}</td>
                    <td className="py-2.5 pr-3">{s.runHrsYtd}</td>
                    <td className="py-2.5 pr-3">{s.breakdownHrsYtd}</td>
                    <td className="py-2.5 pr-3">{s.breakdownsCount}</td>
                    <td className="py-2.5 pr-3 font-semibold text-emerald-700">
                      {s.mtbfAvg}h
                    </td>
                    <td className="py-2.5 pr-3 font-semibold text-orange-700">
                      {s.mttrAvg}h
                    </td>
                    <td className="py-2.5 pr-3">{s.pmAvg}%</td>
                    <td className="py-2.5 pr-3">{s.costAvg}</td>
                    <td className="py-2.5 pr-3 font-bold text-indigoAccent">
                      {s.oeePct}%
                    </td>
                    <td className="py-2.5 pr-3">{s.plannedWorkPct}%</td>
                    <td className="py-2.5 font-bold text-rose-700">
                      {s.totalDowntimeHrs}h
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
