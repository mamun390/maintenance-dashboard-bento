export type UserRole = "admin" | "maint" | "sup" | "view";

export type ActionOwner = "Maintenance" | "Production" | "Procurement" | "Engineering";
export type ActionStatus = "Ongoing" | "Planned" | "On Time";

export interface UserProfile {
  id: string;
  loginId: string;
  fullName: string;
  role: UserRole;
  createdAt?: string;
}

export interface MonthlyMetric {
  month: number; // 1..12
  year: number;
  runHrs: number;
  breakdownHrs: number;
  pmPct: number;
  costKeur: number;
  freq: number;
}

export interface DowntimeCategory {
  id: number;
  slug: string;
  name: string;
  isBase: boolean;
  sortOrder: number;
}

export interface DowntimeEvent {
  id: number;
  machineId: number;
  eventDate: string | null; // YYYY-MM-DD or null
  reason: string;
  categoryId: number | null;
  categoryName: string;
  breakdownHrs: number;
  createdAt?: string;
}

export interface ActionPlan {
  id: number;
  machineId: number;
  issueItem: string;
  actionText: string;
  owner: ActionOwner;
  status: ActionStatus;
  sortOrder: number;
}

export interface Machine {
  id: number;
  legacySlotIndex: number | null;
  sortOrder: number;
  title: string;
  subtitle: string;
  badge: string;
  equipmentName: string;
  assetId: string;
  equipmentType: string;
  areaLine: string;
  criticality: string;
  owner: string;
  yearLabel: string;
  footerText: string;
  photoUrl: string | null;
  mtbfTarget: number;
  mttrTarget: number;
  pmTarget: number;
  costTarget: number;
  oeeTarget: number;
  oeeManual: number | null;
  plannedWorkPct: number;
  isAdded: boolean;
  updatedAt: string;
}

export interface MachineYtdSummary {
  machineId: number;
  activeMonthCount: number;
  runHrsYtd: number;
  breakdownHrsYtd: number;
  breakdownsCount: number;
  mtbfAvg: number;
  mttrAvg: number;
  pmAvg: number;
  costAvg: number;
  totalDowntimeHrs: number;
  oeePct: number;
  plannedWorkPct: number;
  emergencyWorkPct: number;
}

export interface MachineWithSummary extends Machine {
  summary: MachineYtdSummary;
}

export interface MachineDetail extends Machine {
  monthly: MonthlyMetric[];
  downtimeEvents: DowntimeEvent[];
  actionPlans: ActionPlan[];
  summary: MachineYtdSummary;
}

export interface CauseParetoItem {
  categoryId: number | null;
  name: string;
  hours: number;
  pctOfTotal: number;
  cumulativePct: number;
}

export type KpiStatusLabel = "On Track" | "Watch" | "Action";

export interface KpiBadge {
  label: KpiStatusLabel;
  color: string;
  tone: "ok" | "warn" | "action";
}

export interface AuditLogEntry {
  id: string | number;
  occurredAt: string;
  actorLoginId: string;
  actorName: string;
  actorRole: string;
  action: string;
  details: string;
  machineId: number | null;
  machineLabel: string;
  changes: string[] | null;
}
