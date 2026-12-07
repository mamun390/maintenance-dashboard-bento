import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import {
  BASE_CAUSES,
  computeYtdSummary,
  MONTHS,
} from "./kpi-engine";
import { hashLegacyV20Password } from "./auth-crypto";
import type {
  ActionOwner,
  ActionPlan,
  ActionStatus,
  AuditLogEntry,
  DowntimeCategory,
  DowntimeEvent,
  Machine,
  MachineDetail,
  MachineWithSummary,
  MonthlyMetric,
  UserProfile,
  UserRole,
} from "./types";

interface V20CauseRow {
  d?: string;
  r?: string;
  k?: string;
  c?: string;
  b?: string | number;
  h?: string | number;
}

interface V20ActionRow {
  i?: string;
  a?: string;
  o?: string;
  s?: string;
}

interface V20Machine {
  title?: string;
  sub?: string;
  badge?: string;
  eq?: string;
  aid?: string;
  etype?: string;
  area?: string;
  crit?: string;
  owner?: string;
  yr?: string;
  foot?: string;
  tm?: string | number;
  tr?: string | number;
  tp?: string | number;
  tc?: string | number;
  to?: string | number;
  oo?: string | number;
  pw?: string | number;
  m?: number[][];
  photo?: string;
  causes?: V20CauseRow[];
  acts?: V20ActionRow[];
  ts?: number;
  del?: number;
  added?: number;
}

interface V20CustomCategory {
  n: string;
  t?: number;
  d?: number;
}

interface V20User {
  id: string;
  n: string;
  r: UserRole;
  h: string;
}

interface V20History {
  id: string;
  t: number;
  u: string;
  n: string;
  r: string;
  a: string;
  d: string;
  m: string;
  c: string[] | null;
}

export interface V20Snapshot {
  app: string;
  v: number;
  saved: number;
  S: V20Machine[];
  C?: Record<string, V20CustomCategory>;
  U?: V20User[];
  uts?: number;
  H?: V20History[];
}

const LIVE_FILE = process.env.VERCEL
  ? path.join("/tmp", "maint-live-store.json")
  : path.join(process.cwd(), "data", "live-store.json");
const SEED_FILE = path.join(process.cwd(), "Data File 20.json");

const globalEmitterKey = "__maint_live_emitter__";
const g = globalThis as unknown as Record<string, EventEmitter | undefined>;
export const liveBus: EventEmitter =
  g[globalEmitterKey] ?? (g[globalEmitterKey] = new EventEmitter());
liveBus.setMaxListeners(100);

function ensureLiveFile(): void {
  if (fs.existsSync(LIVE_FILE)) return;
  fs.mkdirSync(path.dirname(LIVE_FILE), { recursive: true });
  if (fs.existsSync(SEED_FILE)) {
    fs.copyFileSync(SEED_FILE, LIVE_FILE);
  } else {
    const empty: V20Snapshot = {
      app: "maintenance-dashboard",
      v: 1,
      saved: Date.now(),
      S: [],
      C: {},
      U: [
        {
          id: "admin",
          n: "Administrator",
          r: "admin",
          h: hashLegacyV20Password("admin", "admin123"),
        },
      ],
      uts: Date.now(),
      H: [],
    };
    fs.writeFileSync(LIVE_FILE, JSON.stringify(empty), "utf8");
  }
}

export function readSnapshot(): V20Snapshot {
  ensureLiveFile();
  const raw = fs.readFileSync(LIVE_FILE, "utf8");
  return JSON.parse(raw) as V20Snapshot;
}

export function writeSnapshot(snap: V20Snapshot, reason = "update"): void {
  ensureLiveFile();
  snap.saved = Date.now();
  fs.writeFileSync(LIVE_FILE, JSON.stringify(snap), "utf8");
  liveBus.emit("change", { reason, ts: snap.saved });
}

function buildCategoriesFromSnap(snap: V20Snapshot): DowntimeCategory[] {
  const list: DowntimeCategory[] = BASE_CAUSES.map((name, idx) => ({
    id: idx + 1,
    slug: name.toLowerCase(),
    name,
    isBase: true,
    sortOrder: idx + 1,
  }));

  const custom = Object.entries(snap.C ?? {})
    .filter(([, val]) => val && typeof val.n === "string" && !val.d)
    .sort((a, b) => (a[1].t || 0) - (b[1].t || 0) || a[1].n.localeCompare(b[1].n));

  let nextId = BASE_CAUSES.length + 1;
  for (const [slug, val] of custom) {
    if (list.some((c) => c.slug === slug.toLowerCase())) continue;
    list.push({
      id: nextId++,
      slug: slug.toLowerCase(),
      name: val.n,
      isBase: false,
      sortOrder: 100 + nextId,
    });
  }
  return list;
}

function toMachine(m: V20Machine, slotIdx: number, sortOrder: number): Machine {
  return {
    id: slotIdx + 1,
    legacySlotIndex: slotIdx,
    sortOrder,
    title: m.title || "Maintenance Dashboard",
    subtitle: m.sub || "",
    badge: m.badge || "",
    equipmentName: m.eq || `Machine ${slotIdx + 1}`,
    assetId: m.aid || "",
    equipmentType: m.etype || "",
    areaLine: m.area || "",
    criticality: m.crit || "High",
    owner: m.owner || "Maintenance & Production",
    yearLabel: m.yr || "2026",
    footerText: m.foot || "Data source: SAP",
    photoUrl: m.photo || null,
    mtbfTarget: Number(m.tm) || 280,
    mttrTarget: Number(m.tr) || 2,
    pmTarget: Number(m.tp) || 90,
    costTarget: Number(m.tc) || 35,
    oeeTarget: Number(m.to) || 65,
    oeeManual: m.oo !== undefined && m.oo !== "" && m.oo !== null ? Number(m.oo) : null,
    plannedWorkPct: Number(m.pw ?? 50),
    isAdded: Boolean(m.added || slotIdx >= 7),
    updatedAt: m.ts ? new Date(m.ts).toISOString() : new Date().toISOString(),
  };
}

function toMonthly(m: V20Machine): MonthlyMetric[] {
  const yr = parseInt(String(m.yr || "2026"), 10) || 2026;
  return MONTHS.map((_, idx) => {
    const row = m.m?.[idx] ?? [0, 0, 0, 0, 0];
    return {
      month: idx + 1,
      year: yr,
      runHrs: Number(row[0]) || 0,
      breakdownHrs: Number(row[1]) || 0,
      pmPct: Number(row[2]) || 0,
      costKeur: Number(row[3]) || 0,
      freq: Number(row[4]) || 0,
    };
  });
}

function toDowntimeEvents(
  m: V20Machine,
  machineId: number,
  categories: DowntimeCategory[]
): DowntimeEvent[] {
  const bySlug = new Map(categories.map((c) => [c.slug, c]));
  return (m.causes ?? []).map((c, idx) => {
    const catName = String(c.k ?? c.c ?? "").trim();
    const matched = bySlug.get(catName.toLowerCase()) ?? null;
    const hrs = parseFloat(String(c.b ?? c.h ?? 0)) || 0;
    const rawDate = c.d && /^\d{4}-\d{2}-\d{2}$/.test(c.d) ? c.d : null;
    return {
      id: machineId * 10000 + idx + 1,
      machineId,
      eventDate: rawDate,
      reason: c.r || "",
      categoryId: matched ? matched.id : null,
      categoryName: matched ? matched.name : catName,
      breakdownHrs: hrs,
    };
  });
}

function toActionPlans(m: V20Machine, machineId: number): ActionPlan[] {
  return (m.acts ?? []).map((a, idx) => ({
    id: machineId * 10000 + idx + 1,
    machineId,
    issueItem: a.i || "",
    actionText: a.a || "",
    owner: (a.o as ActionOwner) || "Maintenance",
    status: (a.s as ActionStatus) || "Ongoing",
    sortOrder: idx,
  }));
}

export function appendLocalAudit(
  snap: V20Snapshot,
  entry: {
    actorLoginId: string;
    actorName: string;
    actorRole: string;
    action: string;
    details: string;
    machineSlot?: number | null;
    changes?: string[] | null;
  }
): void {
  if (!snap.H) snap.H = [];
  let machineLabel = "";
  if (typeof entry.machineSlot === "number" && snap.S[entry.machineSlot]) {
    let ser = 0;
    for (let i = 0; i <= entry.machineSlot; i++) {
      if (!snap.S[i]?.del) ser++;
    }
    machineLabel = `M${ser} — ${snap.S[entry.machineSlot].eq || ""}`;
  }
  const roleLabelMap: Record<string, string> = {
    admin: "Admin",
    maint: "Maintenance",
    sup: "Supervisor",
    view: "Viewer",
  };
  snap.H.push({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    t: Date.now(),
    u: entry.actorLoginId,
    n: entry.actorName,
    r: roleLabelMap[entry.actorRole] || entry.actorRole || "—",
    a: entry.action,
    d: entry.details,
    m: machineLabel,
    c: entry.changes && entry.changes.length ? entry.changes.slice(0, 60) : null,
  });
  if (snap.H.length > 5000) snap.H = snap.H.slice(-5000);
}

export const localStore = {
  authenticate(loginId: string, password: string): UserProfile | null {
    const snap = readSnapshot();
    const id = loginId.trim().toLowerCase();
    const user = (snap.U ?? []).find((u) => u.id.toLowerCase() === id);
    const computed = hashLegacyV20Password(id, password);
    if (!user || user.h !== computed) {
      appendLocalAudit(snap, {
        actorLoginId: id || "(blank)",
        actorName: "",
        actorRole: "—",
        action: "Login failed",
        details: user ? "Wrong password" : "Unknown user ID",
      });
      writeSnapshot(snap, "audit");
      return null;
    }
    appendLocalAudit(snap, {
      actorLoginId: user.id,
      actorName: user.n,
      actorRole: user.r,
      action: "Login",
      details: "Signed in",
    });
    writeSnapshot(snap, "audit");
    return {
      id: user.id,
      loginId: user.id,
      fullName: user.n,
      role: user.r,
    };
  },

  changeOwnPassword(loginId: string, currentPassword: string, newPassword: string): boolean {
    const snap = readSnapshot();
    const user = (snap.U ?? []).find((u) => u.id.toLowerCase() === loginId.toLowerCase());
    if (!user || user.h !== hashLegacyV20Password(user.id, currentPassword)) {
      return false;
    }
    user.h = hashLegacyV20Password(user.id, newPassword);
    snap.uts = Date.now();
    appendLocalAudit(snap, {
      actorLoginId: user.id,
      actorName: user.n,
      actorRole: user.r,
      action: "Password",
      details: "Changed own password",
    });
    writeSnapshot(snap, "users");
    return true;
  },

  listCategories(): DowntimeCategory[] {
    return buildCategoriesFromSnap(readSnapshot());
  },

  addCategory(name: string, actor: UserProfile): DowntimeCategory {
    const snap = readSnapshot();
    const clean = name.trim().replace(/\s+/g, " ");
    const slug = clean.toLowerCase();
    const existing = buildCategoriesFromSnap(snap).find((c) => c.slug === slug);
    if (existing) {
      throw new Error(`Category "${existing.name}" already exists`);
    }
    if (!snap.C) snap.C = {};
    snap.C[slug] = { n: clean, t: Date.now(), d: 0 };
    appendLocalAudit(snap, {
      actorLoginId: actor.loginId,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "Category added",
      details: `Added downtime category "${clean}"`,
    });
    writeSnapshot(snap, "categories");
    return buildCategoriesFromSnap(snap).find((c) => c.slug === slug)!;
  },

  deleteCategory(categoryId: number, actor: UserProfile): void {
    const snap = readSnapshot();
    const cats = buildCategoriesFromSnap(snap);
    const target = cats.find((c) => c.id === categoryId);
    if (!target || target.isBase) {
      throw new Error("Only custom categories added by Admin can be deleted");
    }
    const usedIn: string[] = [];
    snap.S.forEach((m, idx) => {
      if (m.del) return;
      const count = (m.causes ?? []).filter(
        (e) => String(e.k ?? e.c ?? "").trim().toLowerCase() === target.slug
      ).length;
      if (count > 0) usedIn.push(`${m.eq || `Machine ${idx + 1}`} (${count})`);
    });
    if (usedIn.length > 0) {
      throw new Error(`Category is in use by: ${usedIn.join(", ")}`);
    }
    if (!snap.C) snap.C = {};
    snap.C[target.slug] = { n: target.name, t: Date.now(), d: 1 };
    appendLocalAudit(snap, {
      actorLoginId: actor.loginId,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "Category deleted",
      details: `Deleted downtime category "${target.name}"`,
    });
    writeSnapshot(snap, "categories");
  },

  listMachines(): MachineWithSummary[] {
    const snap = readSnapshot();
    const categories = buildCategoriesFromSnap(snap);
    const out: MachineWithSummary[] = [];
    let serial = 0;
    snap.S.forEach((raw, idx) => {
      if (raw.del) return;
      serial++;
      const machine = toMachine(raw, idx, serial);
      const monthly = toMonthly(raw);
      const events = toDowntimeEvents(raw, machine.id, categories);
      const summary = computeYtdSummary(machine, monthly, events, categories);
      out.push({ ...machine, summary });
    });
    return out;
  },

  getMachineDetail(machineId: number): MachineDetail | null {
    const snap = readSnapshot();
    const idx = machineId - 1;
    const raw = snap.S[idx];
    if (!raw || raw.del) return null;
    const categories = buildCategoriesFromSnap(snap);
    const machine = toMachine(raw, idx, idx + 1);
    const monthly = toMonthly(raw);
    const downtimeEvents = toDowntimeEvents(raw, machine.id, categories);
    const actionPlans = toActionPlans(raw, machine.id);
    const summary = computeYtdSummary(machine, monthly, downtimeEvents, categories);
    return {
      ...machine,
      monthly,
      downtimeEvents,
      actionPlans,
      summary,
    };
  },

  createMachine(
    input: { equipmentName: string; assetId: string },
    actor: UserProfile
  ): MachineDetail {
    const snap = readSnapshot();
    const liveCount = snap.S.filter((m) => !m.del).length + 1;
    const tpl = snap.S[0] ?? {};
    const code = input.assetId.split(" ")[0] || input.assetId;
    const rest = String(tpl.sub || "").split(" | ").slice(1).join(" | ");
    const created: V20Machine = {
      ...JSON.parse(JSON.stringify(tpl)),
      eq: input.equipmentName.trim(),
      aid: input.assetId.trim(),
      badge: `BLISTER M/C ${liveCount} - ${code}`,
      sub: `${input.equipmentName.trim()} (${code})${rest ? ` | ${rest}` : ""}`,
      area: /\d+\s*$/.test(tpl.area || "")
        ? String(tpl.area).replace(/\d+\s*$/, String(liveCount))
        : tpl.area || "",
      m: Array.from({ length: 12 }, () => [0, 0, 0, 0, 0, 0]),
      causes: [],
      acts: [],
      oo: "",
      pw: "50",
      photo: "",
      added: 1,
      ts: Date.now(),
    };
    delete created.del;
    snap.S.push(created);
    const newId = snap.S.length;
    appendLocalAudit(snap, {
      actorLoginId: actor.loginId,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "Machine added",
      details: `Added machine #${liveCount} "${created.eq}" (${created.aid})`,
      machineSlot: newId - 1,
    });
    writeSnapshot(snap, "machines");
    return this.getMachineDetail(newId)!;
  },

  updateMachine(
    machineId: number,
    patch: Partial<Machine>,
    actor: UserProfile
  ): MachineDetail | null {
    const snap = readSnapshot();
    const idx = machineId - 1;
    const raw = snap.S[idx];
    if (!raw || raw.del) return null;

    const changes: string[] = [];
    const track = (label: string, oldVal: string | number, newVal: string | number) => {
      if (String(oldVal ?? "") !== String(newVal ?? "")) {
        changes.push(`${label}: ${oldVal || "(blank)"} → ${newVal || "(blank)"}`);
      }
    };

    if (actor.role === "admin") {
      if (patch.title !== undefined) { track("Dashboard title", raw.title || "", patch.title); raw.title = patch.title; }
      if (patch.subtitle !== undefined) { track("Subtitle", raw.sub || "", patch.subtitle); raw.sub = patch.subtitle; }
      if (patch.badge !== undefined) { track("Badge text", raw.badge || "", patch.badge); raw.badge = patch.badge; }
      if (patch.equipmentName !== undefined) { track("Equipment name", raw.eq || "", patch.equipmentName); raw.eq = patch.equipmentName; }
      if (patch.assetId !== undefined) { track("Asset ID", raw.aid || "", patch.assetId); raw.aid = patch.assetId; }
      if (patch.equipmentType !== undefined) { track("Equipment type", raw.etype || "", patch.equipmentType); raw.etype = patch.equipmentType; }
      if (patch.areaLine !== undefined) { track("Area / Line", raw.area || "", patch.areaLine); raw.area = patch.areaLine; }
      if (patch.criticality !== undefined) { track("Criticality", raw.crit || "", patch.criticality); raw.crit = patch.criticality; }
      if (patch.owner !== undefined) { track("Owner", raw.owner || "", patch.owner); raw.owner = patch.owner; }
      if (patch.yearLabel !== undefined) { track("Year label", raw.yr || "", patch.yearLabel); raw.yr = patch.yearLabel; }
      if (patch.footerText !== undefined) { track("Footer", raw.foot || "", patch.footerText); raw.foot = patch.footerText; }
      if (patch.photoUrl !== undefined) { track("Machine photo", raw.photo ? "set" : "none", patch.photoUrl ? "updated" : "cleared"); raw.photo = patch.photoUrl || ""; }
      if (patch.mtbfTarget !== undefined) { track("MTBF target", raw.tm || "", patch.mtbfTarget); raw.tm = String(patch.mtbfTarget); }
      if (patch.mttrTarget !== undefined) { track("MTTR target", raw.tr || "", patch.mttrTarget); raw.tr = String(patch.mttrTarget); }
      if (patch.pmTarget !== undefined) { track("PM target", raw.tp || "", patch.pmTarget); raw.tp = String(patch.pmTarget); }
      if (patch.costTarget !== undefined) { track("Cost target", raw.tc || "", patch.costTarget); raw.tc = String(patch.costTarget); }
      if (patch.oeeTarget !== undefined) { track("OEE target", raw.to || "", patch.oeeTarget); raw.to = String(patch.oeeTarget); }
    }

    if (patch.oeeManual !== undefined) {
      const nextOo = patch.oeeManual === null ? "" : String(patch.oeeManual);
      track("OEE (manual)", raw.oo ?? "", nextOo);
      raw.oo = nextOo;
    }
    if (patch.plannedWorkPct !== undefined) {
      track("Planned work %", raw.pw ?? "", patch.plannedWorkPct);
      raw.pw = String(patch.plannedWorkPct);
    }

    raw.ts = Date.now();
    if (changes.length > 0) {
      appendLocalAudit(snap, {
        actorLoginId: actor.loginId,
        actorName: actor.fullName,
        actorRole: actor.role,
        action: "Data applied",
        details: `${changes.length} change(s)`,
        machineSlot: idx,
        changes,
      });
    }
    writeSnapshot(snap, "machines");
    return this.getMachineDetail(machineId);
  },

  deleteMachine(machineId: number, actor: UserProfile): void {
    const snap = readSnapshot();
    const idx = machineId - 1;
    const raw = snap.S[idx];
    if (!raw || raw.del) throw new Error("Machine not found");
    if (!(raw.added || idx >= 7)) {
      throw new Error("Only machines added with + Add machine can be deleted.");
    }
    appendLocalAudit(snap, {
      actorLoginId: actor.loginId,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "Machine deleted",
      details: `Deleted machine "${raw.eq}" (${raw.aid})`,
      machineSlot: idx,
    });
    raw.m = Array.from({ length: 12 }, () => [0, 0, 0, 0, 0, 0]);
    raw.causes = [];
    raw.acts = [];
    raw.photo = "";
    raw.oo = "";
    raw.del = 1;
    raw.ts = Date.now();
    writeSnapshot(snap, "machines");
  },

  upsertMonthly(
    machineId: number,
    rows: MonthlyMetric[],
    actor: UserProfile
  ): MachineDetail | null {
    const snap = readSnapshot();
    const idx = machineId - 1;
    const raw = snap.S[idx];
    if (!raw || raw.del) return null;
    if (!raw.m) raw.m = Array.from({ length: 12 }, () => [0, 0, 0, 0, 0, 0]);

    const changes: string[] = [];
    const cols = ["Run hrs", "Breakdown hrs", "PM %", "Cost k€", "Freq"];
    for (const r of rows) {
      const mIdx = r.month - 1;
      if (mIdx < 0 || mIdx > 11) continue;
      const prev = raw.m[mIdx] ?? [0, 0, 0, 0, 0, 0];
      const next = [
        Number(r.runHrs) || 0,
        Number(r.breakdownHrs) || 0,
        Number(r.pmPct) || 0,
        Number(r.costKeur) || 0,
        parseInt(String(r.freq), 10) || 0,
        parseInt(String(r.freq), 10) || 0,
      ];
      for (let j = 0; j < 5; j++) {
        if ((Number(prev[j]) || 0) !== next[j]) {
          changes.push(`${MONTHS[mIdx]} ${cols[j]}: ${Number(prev[j]) || 0} → ${next[j]}`);
        }
      }
      raw.m[mIdx] = next;
    }

    raw.ts = Date.now();
    if (changes.length > 0) {
      appendLocalAudit(snap, {
        actorLoginId: actor.loginId,
        actorName: actor.fullName,
        actorRole: actor.role,
        action: "Monthly metrics updated",
        details: `${changes.length} change(s)`,
        machineSlot: idx,
        changes,
      });
    }
    writeSnapshot(snap, "monthly");
    return this.getMachineDetail(machineId);
  },

  addDowntimeEvent(
    machineId: number,
    input: { eventDate: string | null; reason: string; categoryName: string; breakdownHrs: number },
    actor: UserProfile
  ): MachineDetail | null {
    const snap = readSnapshot();
    const idx = machineId - 1;
    const raw = snap.S[idx];
    if (!raw || raw.del) return null;
    if (!raw.causes) raw.causes = [];

    const entry: V20CauseRow = {
      d: input.eventDate || "",
      r: input.reason.trim(),
      k: input.categoryName.trim(),
      b: Number(input.breakdownHrs).toFixed(2),
    };
    raw.causes.push(entry);
    raw.ts = Date.now();
    appendLocalAudit(snap, {
      actorLoginId: actor.loginId,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "Downtime logged",
      details: `${entry.k || "-"} • ${entry.b} h`,
      machineSlot: idx,
      changes: [`Downtime added: ${entry.d || "no date"} | ${entry.r || "-"} | ${entry.k || "-"} | ${entry.b} h`],
    });
    writeSnapshot(snap, "downtime");
    return this.getMachineDetail(machineId);
  },

  updateDowntimeEvent(
    eventId: number,
    patch: { eventDate?: string | null; reason?: string; categoryName?: string; breakdownHrs?: number },
    actor: UserProfile
  ): MachineDetail | null {
    const snap = readSnapshot();
    const machineId = Math.floor(eventId / 10000);
    const evIdx = (eventId % 10000) - 1;
    const raw = snap.S[machineId - 1];
    if (!raw || raw.del || !raw.causes?.[evIdx]) return null;
    const prev = raw.causes[evIdx];
    const next: V20CauseRow = {
      d: patch.eventDate !== undefined ? patch.eventDate || "" : prev.d || "",
      r: patch.reason !== undefined ? patch.reason : prev.r || "",
      k: patch.categoryName !== undefined ? patch.categoryName : prev.k || prev.c || "",
      b: patch.breakdownHrs !== undefined ? Number(patch.breakdownHrs).toFixed(2) : String(prev.b ?? prev.h ?? 0),
    };
    raw.causes[evIdx] = next;
    raw.ts = Date.now();
    appendLocalAudit(snap, {
      actorLoginId: actor.loginId,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "Downtime updated",
      details: `Updated downtime entry`,
      machineSlot: machineId - 1,
      changes: [
        `Downtime removed: ${prev.d || "no date"} | ${prev.r || "-"} | ${prev.k || prev.c || "-"} | ${prev.b ?? prev.h ?? 0} h`,
        `Downtime added: ${next.d || "no date"} | ${next.r || "-"} | ${next.k || "-"} | ${next.b} h`,
      ],
    });
    writeSnapshot(snap, "downtime");
    return this.getMachineDetail(machineId);
  },

  deleteDowntimeEvent(eventId: number, actor: UserProfile): MachineDetail | null {
    const snap = readSnapshot();
    const machineId = Math.floor(eventId / 10000);
    const evIdx = (eventId % 10000) - 1;
    const raw = snap.S[machineId - 1];
    if (!raw || raw.del || !raw.causes?.[evIdx]) return null;
    const [removed] = raw.causes.splice(evIdx, 1);
    raw.ts = Date.now();
    appendLocalAudit(snap, {
      actorLoginId: actor.loginId,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "Downtime deleted",
      details: `Removed downtime entry`,
      machineSlot: machineId - 1,
      changes: [`Downtime removed: ${removed.d || "no date"} | ${removed.r || "-"} | ${removed.k || removed.c || "-"} | ${removed.b ?? removed.h ?? 0} h`],
    });
    writeSnapshot(snap, "downtime");
    return this.getMachineDetail(machineId);
  },

  addActionPlan(
    machineId: number,
    input: { issueItem: string; actionText: string; owner: ActionOwner; status: ActionStatus },
    actor: UserProfile
  ): MachineDetail | null {
    const snap = readSnapshot();
    const idx = machineId - 1;
    const raw = snap.S[idx];
    if (!raw || raw.del) return null;
    if (!raw.acts) raw.acts = [];
    raw.acts.push({
      i: input.issueItem.trim(),
      a: input.actionText.trim(),
      o: input.owner,
      s: input.status,
    });
    raw.ts = Date.now();
    appendLocalAudit(snap, {
      actorLoginId: actor.loginId,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "Action added",
      details: `${input.issueItem.trim()} (${input.status})`,
      machineSlot: idx,
      changes: [`Action added: ${input.issueItem} / ${input.actionText} / ${input.owner} / ${input.status}`],
    });
    writeSnapshot(snap, "actions");
    return this.getMachineDetail(machineId);
  },

  updateActionPlan(
    actionId: number,
    patch: Partial<{ issueItem: string; actionText: string; owner: ActionOwner; status: ActionStatus }>,
    actor: UserProfile
  ): MachineDetail | null {
    const snap = readSnapshot();
    const machineId = Math.floor(actionId / 10000);
    const actIdx = (actionId % 10000) - 1;
    const raw = snap.S[machineId - 1];
    if (!raw || raw.del || !raw.acts?.[actIdx]) return null;
    const prev = raw.acts[actIdx];
    const next: V20ActionRow = {
      i: patch.issueItem !== undefined ? patch.issueItem : prev.i || "",
      a: patch.actionText !== undefined ? patch.actionText : prev.a || "",
      o: patch.owner !== undefined ? patch.owner : prev.o || "Maintenance",
      s: patch.status !== undefined ? patch.status : prev.s || "Ongoing",
    };
    raw.acts[actIdx] = next;
    raw.ts = Date.now();
    appendLocalAudit(snap, {
      actorLoginId: actor.loginId,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "Action updated",
      details: `${next.i} → ${next.s}`,
      machineSlot: machineId - 1,
    });
    writeSnapshot(snap, "actions");
    return this.getMachineDetail(machineId);
  },

  deleteActionPlan(actionId: number, actor: UserProfile): MachineDetail | null {
    const snap = readSnapshot();
    const machineId = Math.floor(actionId / 10000);
    const actIdx = (actionId % 10000) - 1;
    const raw = snap.S[machineId - 1];
    if (!raw || raw.del || !raw.acts?.[actIdx]) return null;
    const [removed] = raw.acts.splice(actIdx, 1);
    raw.ts = Date.now();
    appendLocalAudit(snap, {
      actorLoginId: actor.loginId,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "Action deleted",
      details: `Removed action "${removed.i || "-"}"`,
      machineSlot: machineId - 1,
    });
    writeSnapshot(snap, "actions");
    return this.getMachineDetail(machineId);
  },

  listUsers(): UserProfile[] {
    const snap = readSnapshot();
    return (snap.U ?? []).map((u) => ({
      id: u.id,
      loginId: u.id,
      fullName: u.n,
      role: u.r,
    }));
  },

  createUser(
    input: { loginId: string; fullName: string; password: string; role: UserRole },
    actor: UserProfile
  ): UserProfile {
    const snap = readSnapshot();
    const id = input.loginId.trim().toLowerCase();
    if (!/^[a-z0-9_.-]{3,}$/.test(id)) {
      throw new Error("User ID must be at least 3 characters (letters, numbers, . _ -)");
    }
    if ((snap.U ?? []).some((u) => u.id.toLowerCase() === id)) {
      throw new Error("This user ID already exists");
    }
    if (input.password.length < 4) {
      throw new Error("Password must be at least 4 characters");
    }
    const u: V20User = {
      id,
      n: input.fullName.trim() || id,
      r: input.role,
      h: hashLegacyV20Password(id, input.password),
    };
    if (!snap.U) snap.U = [];
    snap.U.push(u);
    snap.uts = Date.now();
    appendLocalAudit(snap, {
      actorLoginId: actor.loginId,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "User admin",
      details: `Created user "${u.id}" as ${u.r}`,
    });
    writeSnapshot(snap, "users");
    return { id: u.id, loginId: u.id, fullName: u.n, role: u.r };
  },

  updateUser(
    targetId: string,
    patch: { role?: UserRole; password?: string },
    actor: UserProfile
  ): UserProfile {
    const snap = readSnapshot();
    const user = (snap.U ?? []).find((u) => u.id.toLowerCase() === targetId.toLowerCase());
    if (!user) throw new Error("User not found");
    const adminCount = (snap.U ?? []).filter((u) => u.r === "admin").length;
    if (patch.role && user.r === "admin" && patch.role !== "admin" && adminCount < 2) {
      throw new Error("At least one Admin must remain");
    }
    if (patch.role && patch.role !== user.r) {
      appendLocalAudit(snap, {
        actorLoginId: actor.loginId,
        actorName: actor.fullName,
        actorRole: actor.role,
        action: "User admin",
        details: `Level of "${user.id}": ${user.r} → ${patch.role}`,
      });
      user.r = patch.role;
    }
    if (patch.password) {
      if (patch.password.length < 4) throw new Error("Password must be at least 4 characters");
      user.h = hashLegacyV20Password(user.id, patch.password);
      appendLocalAudit(snap, {
        actorLoginId: actor.loginId,
        actorName: actor.fullName,
        actorRole: actor.role,
        action: "User admin",
        details: `Password reset for user "${user.id}"`,
      });
    }
    snap.uts = Date.now();
    writeSnapshot(snap, "users");
    return { id: user.id, loginId: user.id, fullName: user.n, role: user.r };
  },

  deleteUser(targetId: string, actor: UserProfile): void {
    const snap = readSnapshot();
    const idx = (snap.U ?? []).findIndex((u) => u.id.toLowerCase() === targetId.toLowerCase());
    if (idx < 0) throw new Error("User not found");
    const user = snap.U![idx];
    if (user.id.toLowerCase() === actor.loginId.toLowerCase()) {
      throw new Error("You cannot delete your own active account");
    }
    const adminCount = (snap.U ?? []).filter((u) => u.r === "admin").length;
    if (user.r === "admin" && adminCount < 2) {
      throw new Error("At least one Admin must remain");
    }
    snap.U!.splice(idx, 1);
    snap.uts = Date.now();
    appendLocalAudit(snap, {
      actorLoginId: actor.loginId,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "User admin",
      details: `Deleted user "${user.id}" (${user.r})`,
    });
    writeSnapshot(snap, "users");
  },

  listAuditLogs(filters?: {
    user?: string;
    action?: string;
    machineLabel?: string;
    q?: string;
  }): AuditLogEntry[] {
    const snap = readSnapshot();
    const q = (filters?.q || "").trim().toLowerCase();
    return (snap.H ?? [])
      .slice()
      .sort((a, b) => b.t - a.t)
      .filter((e) => {
        if (filters?.user && e.u !== filters.user) return false;
        if (filters?.action && e.a !== filters.action) return false;
        if (filters?.machineLabel && e.m !== filters.machineLabel) return false;
        if (q) {
          const hay = `${e.u} ${e.n} ${e.a} ${e.m} ${e.d} ${(e.c ?? []).join(" ")}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((e) => ({
        id: e.id,
        occurredAt: new Date(e.t).toISOString(),
        actorLoginId: e.u,
        actorName: e.n,
        actorRole: e.r,
        action: e.a,
        details: e.d,
        machineId: null,
        machineLabel: e.m,
        changes: e.c,
      }));
  },

  exportV20Snapshot(includeUsersAndHistory: boolean): V20Snapshot {
    const snap = readSnapshot();
    if (includeUsersAndHistory) return snap;
    return {
      app: snap.app,
      v: snap.v,
      saved: snap.saved,
      S: snap.S,
      C: snap.C,
    };
  },

  importV20Snapshot(incoming: V20Snapshot, actor: UserProfile): { updatedMachines: number } {
    if (!incoming || !Array.isArray(incoming.S) || incoming.S.length === 0) {
      throw new Error("That file is not a valid dashboard data file.");
    }
    const snap = readSnapshot();
    if (incoming.C && typeof incoming.C === "object") {
      if (!snap.C) snap.C = {};
      for (const [slug, val] of Object.entries(incoming.C)) {
        if (val && typeof val.n === "string" && (!snap.C[slug] || (val.t || 0) > (snap.C[slug].t || 0))) {
          snap.C[slug] = { n: val.n, t: val.t || Date.now(), d: val.d ? 1 : 0 };
        }
      }
    }
    if (Array.isArray(incoming.U) && incoming.U.length > 0 && (incoming.uts || 0) > (snap.uts || 0)) {
      snap.U = incoming.U;
      snap.uts = incoming.uts;
    }
    if (Array.isArray(incoming.H) && incoming.H.length > 0) {
      if (!snap.H) snap.H = [];
      const seen = new Set(snap.H.map((h) => h.id));
      for (const h of incoming.H) {
        if (h?.id && !seen.has(h.id)) {
          snap.H.push(h);
          seen.add(h.id);
        }
      }
      snap.H.sort((a, b) => a.t - b.t);
      if (snap.H.length > 5000) snap.H = snap.H.slice(-5000);
    }
    let updatedMachines = 0;
    incoming.S.forEach((r, i) => {
      if (!r || !Array.isArray(r.m) || r.m.length === 0) return;
      if (i >= snap.S.length) {
        snap.S.push(r);
        updatedMachines++;
      } else if ((r.ts || 0) > (snap.S[i]?.ts || 0)) {
        snap.S[i] = r;
        updatedMachines++;
      }
    });
    appendLocalAudit(snap, {
      actorLoginId: actor.loginId,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "Import",
      details: `Imported ${updatedMachines} machine(s) from JSON snapshot`,
    });
    writeSnapshot(snap, "import");
    return { updatedMachines };
  },
};
