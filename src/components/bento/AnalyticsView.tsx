"use client";

import React, { useState } from "react";
import {
  computeCausePareto,
  computeMonthlySeries,
} from "@/lib/kpi-engine";
import type { DowntimeCategory, MachineDetail } from "@/lib/types";
import { TrendAreaChart } from "./Charts";

type RangeFilter = "ytd" | "q1" | "q2" | "q3" | "q4" | "active";

const BAR_COLORS = [
  "#DC2626",
  "#EA580C",
  "#F59E0B",
  "#EAB308",
  "#6366F1",
  "#5CB8A6",
  "#8B5CF6",
  "#64748B",
];

export function AnalyticsView({
  machine,
  categories,
}: {
  machine: MachineDetail;
  categories: DowntimeCategory[];
}) {
  const [range, setRange] = useState<RangeFilter>("active");

  const fullSeries = computeMonthlySeries(machine.monthly);
  const filteredSeries = fullSeries.filter((row) => {
    if (range === "active") return row.isActive;
    if (range === "q1") return row.month >= 1 && row.month <= 3;
    if (range === "q2") return row.month >= 4 && row.month <= 6;
    if (range === "q3") return row.month >= 7 && row.month <= 9;
    if (range === "q4") return row.month >= 10 && row.month <= 12;
    return true;
  });

  const labels = filteredSeries.map((r) => r.label);
  const { active: activeCauses, totalHours } = computeCausePareto(
    machine.downtimeEvents,
    categories
  );
  const maxCauseHours = activeCauses.length > 0 ? activeCauses[0].hours : 1;

  const pills: { id: RangeFilter; label: string }[] = [
    { id: "active", label: "Active Months" },
    { id: "ytd", label: "Full Year (12M)" },
    { id: "q1", label: "Q1" },
    { id: "q2", label: "Q2" },
    { id: "q3", label: "Q3" },
    { id: "q4", label: "Q4" },
  ];

  return (
    <div className="space-y-5">
      {/* Header + Timeframe Filter Pills */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-bento p-5">
        <div>
          <h2 className="text-lg font-bold text-ink">
            Performance Analytics — {machine.equipmentName}
          </h2>
          <p className="text-xs text-muted">
            Reliability trends & downtime Pareto breakdown ({machine.yearLabel})
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 rounded-full bg-slate-100 p-1">
          {pills.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setRange(p.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                range === p.id
                  ? "bg-midnight text-white shadow-sm"
                  : "text-muted hover:text-ink"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2x2 Smooth Area Trend Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <TrendAreaChart
          title="MTBF (Mean Time Between Failures)"
          unit="hrs"
          values={filteredSeries.map((r) => r.mtbf)}
          labels={labels}
          target={machine.mtbfTarget}
          targetLabel={`Target ≥ ${machine.mtbfTarget} hrs`}
          strokeColor="#16A34A"
        />
        <TrendAreaChart
          title="MTTR (Mean Time To Repair)"
          unit="hrs"
          values={filteredSeries.map((r) => r.mttr)}
          labels={labels}
          target={machine.mttrTarget}
          targetLabel={`Target ≤ ${machine.mttrTarget} hrs`}
          strokeColor="#EA580C"
        />
        <TrendAreaChart
          title="PM Adherence"
          unit="%"
          values={filteredSeries.map((r) => r.pmPct)}
          labels={labels}
          target={machine.pmTarget}
          targetLabel={`Target ≥ ${machine.pmTarget}%`}
          strokeColor="#6366F1"
          yMax={100}
        />
        <TrendAreaChart
          title="Maintenance Cost"
          unit="k€"
          values={filteredSeries.map((r) => r.costKeur)}
          labels={labels}
          target={machine.costTarget}
          targetLabel={`Target ≤ ${machine.costTarget} k€`}
          strokeColor="#7E22CE"
        />
      </div>

      {/* Bottom 2-Column Row: Top Downtime Causes Pareto + Asset Information */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="glass-card rounded-bento p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-ink">
                Top Downtime Causes ({machine.yearLabel} YTD — {totalHours.toFixed(2)} hrs)
              </h3>
              <p className="text-xs text-muted">
                Auto-aggregated from {machine.downtimeEvents.length} logged breakdown events
              </p>
            </div>
          </div>

          {activeCauses.length === 0 ? (
            <div className="rounded-xl bg-slate-50 p-6 text-center text-xs text-muted">
              No categorized downtime recorded for this machine.
            </div>
          ) : (
            <div className="space-y-3">
              {activeCauses.slice(0, 8).map((c, idx) => {
                const widthPct = Math.max(4, (c.hours / maxCauseHours) * 100);
                return (
                  <div key={c.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-ink">{c.name}</span>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="font-bold text-ink">{c.hours.toFixed(2)} h</span>
                        <span className="text-muted">{c.pctOfTotal}%</span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          Cum {c.cumulativePct}%
                        </span>
                      </div>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: BAR_COLORS[idx % BAR_COLORS.length],
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="glass-card rounded-bento p-5">
          <h3 className="mb-3 text-sm font-bold text-ink">Asset Specification</h3>
          <dl className="divide-y divide-slate-100 text-xs">
            {[
              ["Equipment Name", machine.equipmentName],
              ["Asset ID", machine.assetId],
              ["Equipment Type", machine.equipmentType],
              ["Area / Line", machine.areaLine],
              ["Criticality", machine.criticality],
              ["Owner", machine.owner],
              ["Data Source", machine.footerText],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right font-semibold text-ink">{v || "—"}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}
