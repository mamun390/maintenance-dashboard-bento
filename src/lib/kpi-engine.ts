import type {
  ActionOwner,
  ActionStatus,
  CauseParetoItem,
  DowntimeCategory,
  DowntimeEvent,
  KpiBadge,
  Machine,
  MachineYtdSummary,
  MonthlyMetric,
  UserRole,
} from "./types";

export const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const BASE_CAUSES = [
  "Sealing",
  "Eyemark Roller",
  "Punching Station",
  "Feeder",
  "Camera",
  "Forming Station",
  "Perforation",
  "Embossing",
  "Compressed Air Line",
  "Lifter",
  "Discharge Wheel",
  "Mechanical",
  "pusher Blade problem",
  "Printing problem",
] as const;

export const ACTION_OWNERS: ActionOwner[] = [
  "Maintenance",
  "Production",
  "Procurement",
  "Engineering",
];

export const ACTION_STATUSES: ActionStatus[] = ["Ongoing", "Planned", "On Time"];

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Admin",
  maint: "Maintenance",
  sup: "Supervisor",
  view: "Viewer",
};

export type Permission =
  | "edit"
  | "del"
  | "users"
  | "imp"
  | "info"
  | "addm"
  | "export"
  | "password";

export const ROLE_PERMISSIONS: Record<UserRole, Record<Permission, boolean>> = {
  admin: {
    edit: true,
    del: true,
    users: true,
    imp: true,
    info: true,
    addm: true,
    export: true,
    password: true,
  },
  maint: {
    edit: true,
    del: false,
    users: false,
    imp: false,
    info: false,
    addm: false,
    export: true,
    password: true,
  },
  sup: {
    edit: false,
    del: false,
    users: false,
    imp: false,
    info: false,
    addm: false,
    export: true,
    password: false,
  },
  view: {
    edit: false,
    del: false,
    users: false,
    imp: false,
    info: false,
    addm: false,
    export: false,
    password: false,
  },
};

export function hasPermission(role: UserRole | null | undefined, perm: Permission): boolean {
  if (!role) return false;
  return Boolean(ROLE_PERMISSIONS[role]?.[perm]);
}

/** Exact V20 effective frequency rule: freq > 0 ? freq : ((run || bh) ? 1 : 0) */
export function effectiveFreq(runHrs: number, breakdownHrs: number, freq: number): number {
  const f = Number(freq) || 0;
  if (f > 0) return f;
  return Number(runHrs) || Number(breakdownHrs) ? 1 : 0;
}

export interface MonthlyCalculatedRow extends MonthlyMetric {
  label: string;
  ef: number;
  mtbf: number;
  mttr: number;
  isActive: boolean;
}

export function computeMonthlySeries(monthly: MonthlyMetric[]): MonthlyCalculatedRow[] {
  const byMonth = new Map<number, MonthlyMetric>();
  for (const row of monthly) {
    byMonth.set(row.month, row);
  }
  return MONTHS.map((label, idx) => {
    const m = idx + 1;
    const raw = byMonth.get(m) ?? {
      month: m,
      year: 2026,
      runHrs: 0,
      breakdownHrs: 0,
      pmPct: 0,
      costKeur: 0,
      freq: 0,
    };
    const run = Number(raw.runHrs) || 0;
    const bh = Number(raw.breakdownHrs) || 0;
    const pm = Number(raw.pmPct) || 0;
    const cost = Number(raw.costKeur) || 0;
    const freq = Number(raw.freq) || 0;
    const ef = effectiveFreq(run, bh, freq);
    const isActive = Boolean(run || bh || pm || cost || ef);
    return {
      ...raw,
      label,
      runHrs: run,
      breakdownHrs: bh,
      pmPct: pm,
      costKeur: cost,
      freq,
      ef,
      mtbf: ef ? Number((run / ef).toFixed(2)) : 0,
      mttr: ef ? Number((bh / ef).toFixed(2)) : 0,
      isActive,
    };
  });
}

export function computeCausePareto(
  events: DowntimeEvent[],
  categories: DowntimeCategory[]
): { all: CauseParetoItem[]; active: CauseParetoItem[]; totalHours: number } {
  const sums = new Map<string, number>();
  for (const ev of events) {
    const name = (ev.categoryName || "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    sums.set(key, (sums.get(key) ?? 0) + (Number(ev.breakdownHrs) || 0));
  }

  const all: CauseParetoItem[] = categories
    .map((cat, idx) => ({
      categoryId: cat.id,
      name: cat.name,
      hours: Number((sums.get(cat.name.toLowerCase()) ?? 0).toFixed(2)),
      pctOfTotal: 0,
      cumulativePct: 0,
      _idx: idx,
    }))
    .sort((a, b) => b.hours - a.hours || a._idx - b._idx)
    .map(({ _idx, ...rest }) => rest);

  const totalHours = Number(all.reduce((acc, c) => acc + c.hours, 0).toFixed(2));
  let cum = 0;
  const enriched = all.map((c) => {
    cum += c.hours;
    return {
      ...c,
      pctOfTotal: totalHours > 0 ? Number(((c.hours / totalHours) * 100).toFixed(1)) : 0,
      cumulativePct: totalHours > 0 ? Number(((cum / totalHours) * 100).toFixed(1)) : 0,
    };
  });

  return {
    all: enriched,
    active: enriched.filter((c) => c.hours > 0),
    totalHours,
  };
}

export function computeYtdSummary(
  machine: Machine,
  monthly: MonthlyMetric[],
  events: DowntimeEvent[],
  categories: DowntimeCategory[]
): MachineYtdSummary {
  const series = computeMonthlySeries(monthly);
  const active = series.filter((r) => r.isActive);
  const n = active.length || 1;

  const sumRun = active.reduce((a, r) => a + r.runHrs, 0);
  const sumBh = active.reduce((a, r) => a + r.breakdownHrs, 0);
  const sumEf = active.reduce((a, r) => a + r.ef, 0);
  const sumFreq = active.reduce((a, r) => a + r.freq, 0);
  const sumCost = active.reduce((a, r) => a + r.costKeur, 0);
  const sumPm = active.reduce((a, r) => a + r.pmPct, 0);

  const mtbfAvg = sumEf > 0 ? Number((sumRun / sumEf).toFixed(1)) : 0;
  const mttrAvg = sumEf > 0 ? Number((sumBh / sumEf).toFixed(2)) : 0;
  const costAvg = Number((sumCost / n).toFixed(1));
  const pmAvg = active.length ? Number((sumPm / active.length).toFixed(1)) : 0;

  const { totalHours } = computeCausePareto(events, categories);

  const autoOee = Number(
    ((mtbfAvg / (mtbfAvg + mttrAvg || 1)) * 0.88 * 0.98 * 100).toFixed(2)
  );
  const oeePct =
    machine.oeeManual !== null && machine.oeeManual !== undefined
      ? Number(machine.oeeManual)
      : active.length > 0
      ? autoOee
      : 0;

  const pw = Number(machine.plannedWorkPct) || 0;

  return {
    machineId: machine.id,
    activeMonthCount: active.length,
    runHrsYtd: Number(sumRun.toFixed(2)),
    breakdownHrsYtd: Number(sumBh.toFixed(2)),
    breakdownsCount: sumFreq,
    mtbfAvg,
    mttrAvg,
    pmAvg,
    costAvg,
    totalDowntimeHrs: totalHours,
    oeePct,
    plannedWorkPct: pw,
    emergencyWorkPct: Number((100 - pw).toFixed(1)),
  };
}

export function statusBadge(value: number, target: number, higherIsBetter: boolean): KpiBadge {
  const ok = higherIsBetter ? value >= target : value <= target;
  const watch = higherIsBetter ? value >= target * 0.8 : value <= target * 1.25;
  if (ok) return { label: "On Track", color: "#16A34A", tone: "ok" };
  if (watch) return { label: "Watch", color: "#D97706", tone: "warn" };
  return { label: "Action", color: "#DC2626", tone: "action" };
}

export function buildKeyTakeaways(
  machine: Machine,
  summary: MachineYtdSummary,
  activeCauses: CauseParetoItem[]
): string[] {
  const t0 = activeCauses[0];
  const t1 = activeCauses[1];
  const t2 = activeCauses[2];

  const firstBullet =
    t0 && t1
      ? `${t0.name} (${t0.hours} hrs) and ${t1.name} (${t1.hours} hrs) drive ${(
          ((t0.hours + t1.hours) / (summary.totalDowntimeHrs || 1)) *
          100
        ).toFixed(1)}% of recorded downtime.`
      : t0
      ? `${t0.name} (${t0.hours} hrs) is the primary recorded downtime cause.`
      : "No categorized downtime logged yet — use + Log Downtime to begin tracking.";

  const withinTargets =
    summary.mttrAvg <= machine.mttrTarget && summary.costAvg <= machine.costTarget;

  const secondBullet = `MTTR avg (${summary.mttrAvg} hrs) and Cost avg (${summary.costAvg} k€) are ${
    withinTargets ? "within target limits" : "above target limits"
  }.`;

  const focusNames = [t0, t1, t2].filter(Boolean).map((c) => c.name);
  const thirdBullet =
    focusNames.length > 0
      ? `Priority focus areas: ${
          focusNames.length > 1
            ? `${focusNames.slice(0, -1).join(", ")} and ${focusNames[focusNames.length - 1]}`
            : focusNames[0]
        }.`
      : "Priority focus areas will appear once downtime entries are recorded.";

  return [firstBullet, secondBullet, thirdBullet];
}
