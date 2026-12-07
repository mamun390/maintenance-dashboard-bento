"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  Plus,
  SlidersHorizontal,
  Wrench,
} from "lucide-react";
import {
  buildKeyTakeaways,
  computeCausePareto,
  hasPermission,
  statusBadge,
} from "@/lib/kpi-engine";
import type {
  DowntimeCategory,
  MachineDetail,
  MachineWithSummary,
  UserProfile,
} from "@/lib/types";
import { PlannedWorkDonut, SegmentedTickBar } from "./Charts";

interface OverviewViewProps {
  machine: MachineDetail;
  machines: MachineWithSummary[];
  categories: DowntimeCategory[];
  user: UserProfile;
  onSelectMachine: (id: number) => void;
  onOpenLogDowntime: () => void;
  onOpenAddAction: () => void;
  onOpenTargets: () => void;
  onExportPng: (mode: "bento" | "classic") => void;
  onGoToTab: (tab: "analytics" | "data-entry") => void;
}

export function OverviewView({
  machine,
  machines,
  categories,
  user,
  onSelectMachine,
  onOpenLogDowntime,
  onOpenAddAction,
  onOpenTargets,
  onExportPng,
  onGoToTab,
}: OverviewViewProps) {
  const s = machine.summary;
  const canEdit = hasPermission(user.role, "edit");
  const canExport = hasPermission(user.role, "export");
  const isAdmin = hasPermission(user.role, "info");

  const { active: activeCauses } = computeCausePareto(
    machine.downtimeEvents,
    categories
  );
  const takeaways = buildKeyTakeaways(machine, s, activeCauses);

  const kpis = [
    {
      label: "OEE",
      value: `${s.oeePct}`,
      unit: "%",
      target: `Target ≥ ${machine.oeeTarget}%`,
      badge: statusBadge(s.oeePct, machine.oeeTarget, true),
    },
    {
      label: `MTBF (${machine.yearLabel} Avg)`,
      value: `${s.mtbfAvg}`,
      unit: "hrs",
      target: `Target ≥ ${machine.mtbfTarget}h`,
      badge: statusBadge(s.mtbfAvg, machine.mtbfTarget, true),
    },
    {
      label: `MTTR (${machine.yearLabel} Avg)`,
      value: `${s.mttrAvg}`,
      unit: "hrs",
      target: `Target ≤ ${machine.mttrTarget}h`,
      badge: statusBadge(s.mttrAvg, machine.mttrTarget, false),
    },
    {
      label: "Maint. Cost Avg",
      value: `${s.costAvg}`,
      unit: "k€",
      target: `Target ≤ ${machine.costTarget}k€`,
      badge: statusBadge(s.costAvg, machine.costTarget, false),
    },
    {
      label: "Total Downtime",
      value: `${s.totalDowntimeHrs}`,
      unit: "hrs",
      target: `${activeCauses.length} cause(s)`,
      badge:
        s.totalDowntimeHrs > 0
          ? { label: "Action" as const, color: "#DC2626", tone: "action" as const }
          : { label: "On Track" as const, color: "#16A34A", tone: "ok" as const },
    },
    {
      label: "Breakdowns",
      value: `${s.breakdownsCount}`,
      unit: "events",
      target: `${s.activeMonthCount} active mo.`,
      badge:
        s.breakdownsCount > Math.max(1, s.activeMonthCount) * 2
          ? { label: "Watch" as const, color: "#D97706", tone: "warn" as const }
          : { label: "On Track" as const, color: "#16A34A", tone: "ok" as const },
    },
  ];

  const oeeHealthy = s.oeePct >= machine.oeeTarget * 0.85;
  const recentEvents = machine.downtimeEvents.slice(0, 5);

  const toneClasses: Record<"ok" | "warn" | "action", string> = {
    ok: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    warn: "bg-amber-50 text-amber-700 ring-amber-200",
    action: "bg-rose-50 text-rose-700 ring-rose-200",
  };

  const actionStatusClasses: Record<string, string> = {
    Ongoing: "bg-indigo-50 text-indigo-700",
    Planned: "bg-amber-50 text-amber-700",
    "On Time": "bg-emerald-50 text-emerald-700",
  };

  return (
    <div id="bento-capture-area" className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_310px]">
      {/* Left / Main Bento Grid */}
      <div className="min-w-0 space-y-5">
        {/* Hero Dark Banner */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="dark-bento-card relative overflow-hidden rounded-[26px] p-6 md:p-7"
        >
          <div className="pointer-events-none absolute -right-12 -top-16 h-60 w-60 rounded-full bg-indigo-500/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-16 left-20 h-48 w-48 rounded-full bg-limeAccent/10 blur-3xl" />

          <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-xl space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-limeAccent ring-1 ring-white/15">
                  {machine.badge || machine.assetId}
                </span>
                <span className="rounded-full bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-200 ring-1 ring-rose-400/25">
                  Criticality: {machine.criticality}
                </span>
                <span className="text-xs text-white/60">{machine.areaLine}</span>
              </div>

              <h2 className="text-2xl font-semibold leading-tight tracking-tight text-white md:text-3xl">
                {machine.equipmentName} is{" "}
                <span className="font-serif text-3xl italic text-limeAccent md:text-4xl">
                  {oeeHealthy ? "performing steadily" : "needing attention"}
                </span>{" "}
                in {machine.yearLabel}
              </h2>

              <p className="text-xs text-white/70 md:text-sm">
                {machine.subtitle} • {machine.owner}
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                {canEdit && (
                  <button
                    type="button"
                    onClick={onOpenLogDowntime}
                    className="inline-flex items-center gap-1.5 rounded-full bg-limeAccent px-4 py-2 text-xs font-bold text-midnight transition hover:bg-limeHover"
                  >
                    <Plus className="h-4 w-4" /> Log Downtime
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={onOpenAddAction}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/20"
                  >
                    <Wrench className="h-3.5 w-3.5" /> + Add Action
                  </button>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={onOpenTargets}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-xs font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/20"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" /> Targets & Info
                  </button>
                )}
                {canExport && (
                  <button
                    type="button"
                    onClick={() => onExportPng("bento")}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-bold text-midnight transition hover:bg-slate-100"
                  >
                    <Download className="h-3.5 w-3.5" /> Export PNG
                  </button>
                )}
              </div>
            </div>

            {/* Machine Photo Card */}
            <div className="flex h-36 w-full shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/10 p-2 ring-1 ring-white/15 lg:w-56">
              {machine.photoUrl ? (
                <img
                  src={machine.photoUrl}
                  alt={machine.equipmentName}
                  className="h-full w-full rounded-xl object-contain"
                />
              ) : (
                <div className="flex flex-col items-center gap-1 text-white/60">
                  <svg width="130" height="65" viewBox="0 0 300 150">
                    <rect x="20" y="30" width="260" height="90" rx="10" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.25)" strokeWidth="3" />
                    <rect x="80" y="45" width="40" height="60" rx="4" fill="#C7E84A" opacity=".85" />
                    <circle cx="150" cy="75" r="20" fill="rgba(255,255,255,0.5)" />
                    <rect x="190" y="50" width="70" height="50" rx="4" fill="rgba(255,255,255,0.25)" />
                  </svg>
                  <span className="text-[10px]">No machine photo</span>
                </div>
              )}
            </div>
          </div>
        </motion.div>

        {/* 6-Card KPI Bento Row */}
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
          {kpis.map((k, idx) => (
            <motion.div
              key={k.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.03 }}
              whileHover={{ y: -4 }}
              className="glass-card flex flex-col justify-between rounded-bento p-4"
            >
              <div className="text-[11px] font-semibold text-muted">{k.label}</div>
              <div className="my-2 flex items-baseline gap-1">
                <span className="text-2xl font-extrabold tracking-tight text-ink tabular-nums">
                  {k.value}
                </span>
                <span className="text-xs font-medium text-muted">{k.unit}</span>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] text-muted">{k.target}</span>
                <span
                  className={`inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${toneClasses[k.badge.tone]}`}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: k.badge.color }}
                  />
                  {k.badge.label}
                </span>
              </div>
            </motion.div>
          ))}
        </div>

        {/* Middle Row: Planned vs Emergency + Dark Key Takeaways */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.15fr_1fr]">
          <motion.div
            whileHover={{ y: -3 }}
            className="glass-card rounded-bento p-5"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Planned vs. Emergency Work
                </h3>
                <p className="text-xs text-muted">
                  Maintenance work execution ratio ({machine.yearLabel})
                </p>
              </div>
              <button
                type="button"
                onClick={() => onGoToTab("analytics")}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-ink transition hover:bg-slate-200"
              >
                Trends <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
              <PlannedWorkDonut plannedPct={s.plannedWorkPct} />
              <div className="flex-1 space-y-2">
                <SegmentedTickBar plannedPct={s.plannedWorkPct} />
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div className="rounded-xl bg-emerald-50/80 p-2.5">
                    <div className="text-[11px] font-medium text-emerald-700">
                      Planned Work
                    </div>
                    <div className="text-lg font-bold text-emerald-900 tabular-nums">
                      {s.plannedWorkPct}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-rose-50/80 p-2.5">
                    <div className="text-[11px] font-medium text-rose-700">
                      Emergency Work
                    </div>
                    <div className="text-lg font-bold text-rose-900 tabular-nums">
                      {s.emergencyWorkPct}%
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -3 }}
            className="dark-bento-card rounded-bento p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-limeAccent/20 text-limeAccent">
                  <AlertTriangle className="h-4 w-4" />
                </span>
                <h3 className="text-sm font-bold text-white">Key Takeaways</h3>
              </div>
              <span className="text-[11px] text-white/55">Auto-analyzed</span>
            </div>
            <ul className="space-y-2.5 text-xs leading-relaxed text-white/85">
              {takeaways.map((line, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-limeAccent" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </motion.div>
        </div>

        {/* Action Focus & Plan Card */}
        <div className="glass-card rounded-bento p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-ink">Action Focus & Plan</h3>
              <p className="text-xs text-muted">
                Corrective actions assigned across Maintenance, Production & Procurement
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={onOpenAddAction}
                className="rounded-full bg-midnight px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-midnightLight"
              >
                + Add Action
              </button>
            )}
          </div>

          {machine.actionPlans.length === 0 ? (
            <div className="rounded-2xl bg-slate-50/80 p-5 text-center text-xs text-muted">
              No action plans recorded for {machine.equipmentName} yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200/70 text-[11px] uppercase tracking-wider text-muted">
                    <th className="py-2 pr-3 font-semibold">Issue / Item</th>
                    <th className="py-2 pr-3 font-semibold">Action</th>
                    <th className="py-2 pr-3 font-semibold">Owner</th>
                    <th className="py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {machine.actionPlans.map((act) => (
                    <tr key={act.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 pr-3 font-semibold text-ink">
                        {act.issueItem}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600">{act.actionText}</td>
                      <td className="py-2.5 pr-3 text-slate-600">{act.owner}</td>
                      <td className="py-2.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            actionStatusClasses[act.status] || "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {act.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Top Downtime Causes (Top 5) + Legend + Footer */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.4fr_1fr]">
          <div className="glass-card rounded-bento p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Top Downtime Causes ({machine.yearLabel} YTD — {s.totalDowntimeHrs.toFixed(2)} hrs)
                </h3>
                <p className="text-xs text-muted">Top 5 breakdown categories</p>
              </div>
              <button
                type="button"
                onClick={() => onGoToTab("analytics")}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-ink hover:bg-slate-200"
              >
                Full Pareto <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {activeCauses.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-4 text-center text-xs text-muted">
                No downtime recorded yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeCauses.slice(0, 5).map((c, idx) => {
                  const maxH = activeCauses[0]?.hours || 1;
                  const colors = ["#DC2626", "#EA580C", "#F59E0B", "#6366F1", "#5CB8A6"];
                  return (
                    <div key={c.name} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-ink">{c.name}</span>
                        <span className="tabular-nums text-muted">
                          <b className="text-ink">{c.hours.toFixed(2)}h</b> ({c.pctOfTotal}% • Cum {c.cumulativePct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(4, (c.hours / maxH) * 100)}%`,
                            backgroundColor: colors[idx % colors.length],
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="glass-card flex flex-col justify-between rounded-bento p-5">
            <div>
              <h3 className="mb-3 text-sm font-bold text-ink">KPI Status Legend</h3>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#16A34A]" />
                  <span><b>On Track</b> — Meeting or exceeding target</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" />
                  <span><b>Watch</b> — Within threshold / monitor closely</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" />
                  <span><b>Action</b> — Below target / immediate focus</span>
                </div>
              </div>
            </div>
            <div className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-muted">
              {machine.footerText}
            </div>
          </div>
        </div>
      </div>

      {/* Right Utility Rail (Matches V15 Bento Right Rail) */}
      <div className="space-y-5">
        {/* Quick Machine Switcher */}
        <div className="glass-card rounded-bento p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-ink">Equipment Lineup</h3>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigoAccent">
              {machines.length} active
            </span>
          </div>
          <div className="max-h-[290px] space-y-2 overflow-y-auto pr-1">
            {machines.map((m, idx) => {
              const selected = m.id === machine.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMachine(m.id)}
                  className={`flex w-full items-center justify-between rounded-2xl p-2.5 text-left transition ${
                    selected
                      ? "bg-midnight text-white shadow-md"
                      : "bg-slate-50/80 text-ink hover:bg-slate-100"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                        selected
                          ? "bg-limeAccent text-midnight"
                          : "bg-white text-ink ring-1 ring-slate-200"
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold">{m.equipmentName}</div>
                      <div
                        className={`truncate text-[10px] ${
                          selected ? "text-white/65" : "text-muted"
                        }`}
                      >
                        {m.assetId}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`ml-2 shrink-0 text-xs font-bold tabular-nums ${
                      selected ? "text-limeAccent" : "text-ink"
                    }`}
                  >
                    {m.summary.oeePct}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Recent Downtime Feed */}
        <div className="glass-card rounded-bento p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-indigoAccent" />
              <h3 className="text-sm font-bold text-ink">Recent Downtime Feed</h3>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={onOpenLogDowntime}
                className="text-xs font-bold text-indigoAccent hover:underline"
              >
                + Log
              </button>
            )}
          </div>

          {recentEvents.length === 0 ? (
            <div className="rounded-xl bg-slate-50 p-4 text-center text-xs text-muted">
              No downtime entries logged yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-2xl border border-slate-100 bg-white/80 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                      {ev.categoryName || "Uncategorized"}
                    </span>
                    <span className="flex items-center gap-1 text-xs font-extrabold text-ink tabular-nums">
                      <Clock className="h-3 w-3 text-muted" />
                      {ev.breakdownHrs.toFixed(2)}h
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs font-medium text-ink line-clamp-2">
                    {ev.reason || "Breakdown event"}
                  </p>
                  <p className="mt-1 text-[10px] text-muted">
                    {ev.eventDate || "No date"}
                  </p>
                </div>
              ))}
            </div>
          )}

          {canEdit && (
            <button
              type="button"
              onClick={() => onGoToTab("data-entry")}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white py-2 text-xs font-semibold text-ink transition hover:bg-slate-50"
            >
              <Cpu className="h-3.5 w-3.5" /> Open Full Data Entry
            </button>
          )}
        </div>

        {/* Top Downtime Causes (Top 5) + Legend + Footer */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.4fr_1fr]">
          <div className="glass-card rounded-bento p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Top Downtime Causes ({machine.yearLabel} YTD — {s.totalDowntimeHrs.toFixed(2)} hrs)
                </h3>
                <p className="text-xs text-muted">Top 5 breakdown categories</p>
              </div>
              <button
                type="button"
                onClick={() => onGoToTab("analytics")}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-ink hover:bg-slate-200"
              >
                Full Pareto <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {activeCauses.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-4 text-center text-xs text-muted">
                No downtime recorded yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeCauses.slice(0, 5).map((c, idx) => {
                  const maxH = activeCauses[0]?.hours || 1;
                  const colors = ["#DC2626", "#EA580C", "#F59E0B", "#6366F1", "#5CB8A6"];
                  return (
                    <div key={c.name} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-ink">{c.name}</span>
                        <span className="tabular-nums text-muted">
                          <b className="text-ink">{c.hours.toFixed(2)}h</b> ({c.pctOfTotal}% • Cum {c.cumulativePct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(4, (c.hours / maxH) * 100)}%`,
                            backgroundColor: colors[idx % colors.length],
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="glass-card flex flex-col justify-between rounded-bento p-5">
            <div>
              <h3 className="mb-3 text-sm font-bold text-ink">KPI Status Legend</h3>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#16A34A]" />
                  <span><b>On Track</b> — Meeting or exceeding target</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" />
                  <span><b>Watch</b> — Within threshold / monitor closely</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" />
                  <span><b>Action</b> — Below target / immediate focus</span>
                </div>
              </div>
            </div>
            <div className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-muted">
              {machine.footerText}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
