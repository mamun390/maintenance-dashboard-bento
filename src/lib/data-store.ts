import { createClient } from "@supabase/supabase-js";
import { hashLegacyV20Password } from "./auth-crypto";
import { computeYtdSummary, MONTHS } from "./kpi-engine";
import { localStore, type V20Snapshot } from "./local-store";
import { getSupabaseAdmin, isSupabaseConfigured } from "./supabase/server";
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

function mapDbMachine(row: Record<string, unknown>, supabaseUrl?: string): Machine {
  const photoPath = (row.photo_path as string | null) ?? null;
  const photoUrl =
    photoPath && supabaseUrl && !photoPath.startsWith("data:") && !photoPath.startsWith("http")
      ? `${supabaseUrl}/storage/v1/object/public/machine-photos/${photoPath}`
      : photoPath;

  return {
    id: Number(row.id),
    legacySlotIndex:
      row.legacy_slot_index !== null && row.legacy_slot_index !== undefined
        ? Number(row.legacy_slot_index)
        : null,
    sortOrder: Number(row.sort_order ?? 0),
    title: String(row.title ?? "Maintenance Dashboard"),
    subtitle: String(row.subtitle ?? ""),
    badge: String(row.badge ?? ""),
    equipmentName: String(row.equipment_name ?? ""),
    assetId: String(row.asset_id ?? ""),
    equipmentType: String(row.equipment_type ?? ""),
    areaLine: String(row.area_line ?? ""),
    criticality: String(row.criticality ?? "High"),
    owner: String(row.owner ?? ""),
    yearLabel: String(row.year_label ?? "2026"),
    footerText: String(row.footer_text ?? "Data source: SAP"),
    photoUrl,
    mtbfTarget: Number(row.mtbf_target ?? 280),
    mttrTarget: Number(row.mttr_target ?? 2),
    pmTarget: Number(row.pm_target ?? 90),
    costTarget: Number(row.cost_target ?? 35),
    oeeTarget: Number(row.oee_target ?? 65),
    oeeManual:
      row.oee_manual !== null && row.oee_manual !== undefined ? Number(row.oee_manual) : null,
    plannedWorkPct: Number(row.planned_work_pct ?? 50),
    isAdded: Boolean(row.is_added),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function internalEmailFor(loginId: string): string {
  const domain = process.env.AUTH_INTERNAL_EMAIL_DOMAIN || "maint.local";
  return `${loginId.trim().toLowerCase()}@${domain}`;
}

async function sbAudit(
  actor: UserProfile,
  action: string,
  details: string,
  machineId?: number | null,
  machineLabel?: string,
  changes?: string[] | null
) {
  const sb = getSupabaseAdmin();
  await sb.from("audit_logs").insert({
    actor_id: actor.id,
    actor_login_id: actor.loginId,
    actor_name: actor.fullName,
    actor_role: actor.role,
    action,
    details,
    machine_id: machineId ?? null,
    machine_label: machineLabel ?? "",
    changes: changes && changes.length ? changes : null,
  });
}

export const dataStore = {
  mode(): "supabase" | "local" {
    return isSupabaseConfigured() ? "supabase" : "local";
  },

  async authenticate(loginId: string, password: string): Promise<UserProfile | null> {
    if (!isSupabaseConfigured()) {
      return localStore.authenticate(loginId, password);
    }
    const sb = getSupabaseAdmin();
    const id = loginId.trim().toLowerCase();
    const { data: profile } = await sb
      .from("profiles")
      .select("id, login_id, full_name, role, legacy_sha256_hash")
      .eq("login_id", id)
      .maybeSingle();

    if (!profile) {
      await sb.from("audit_logs").insert({
        actor_login_id: id || "(blank)",
        actor_name: "",
        actor_role: "—",
        action: "Login failed",
        details: "Unknown user ID",
      });
      return null;
    }

    if (profile.legacy_sha256_hash) {
      const legacyHash = hashLegacyV20Password(id, password);
      if (legacyHash !== profile.legacy_sha256_hash) {
        await sb.from("audit_logs").insert({
          actor_id: profile.id,
          actor_login_id: profile.login_id,
          actor_name: profile.full_name,
          actor_role: profile.role,
          action: "Login failed",
          details: "Wrong password",
        });
        return null;
      }
      if (password.length >= 6) {
        const { error: upErr } = await sb.auth.admin.updateUserById(profile.id, { password });
        if (!upErr) {
          await sb.from("profiles").update({ legacy_sha256_hash: null }).eq("id", profile.id);
        }
      }
    } else {
      const anon = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      const { error } = await anon.auth.signInWithPassword({
        email: internalEmailFor(id),
        password,
      });
      if (error) {
        await sb.from("audit_logs").insert({
          actor_id: profile.id,
          actor_login_id: profile.login_id,
          actor_name: profile.full_name,
          actor_role: profile.role,
          action: "Login failed",
          details: "Wrong password",
        });
        return null;
      }
    }

    const user: UserProfile = {
      id: profile.id,
      loginId: profile.login_id,
      fullName: profile.full_name,
      role: profile.role as UserRole,
    };
    await sbAudit(user, "Login", "Signed in");
    return user;
  },

  async changeOwnPassword(
    actor: UserProfile,
    currentPassword: string,
    newPassword: string
  ): Promise<boolean> {
    if (!isSupabaseConfigured()) {
      return localStore.changeOwnPassword(actor.loginId, currentPassword, newPassword);
    }
    const verified = await this.authenticate(actor.loginId, currentPassword);
    if (!verified) return false;
    const sb = getSupabaseAdmin();
    if (newPassword.length >= 6) {
      const { error: upErr } = await sb.auth.admin.updateUserById(actor.id, { password: newPassword });
      if (upErr) throw new Error(upErr.message);
      await sb.from("profiles").update({ legacy_sha256_hash: null }).eq("id", actor.id);
    } else {
      await sb
        .from("profiles")
        .update({ legacy_sha256_hash: hashLegacyV20Password(actor.loginId, newPassword) })
        .eq("id", actor.id);
    }
    await sbAudit(actor, "Password", "Changed own password");
    return true;
  },

  async listCategories(): Promise<DowntimeCategory[]> {
    if (!isSupabaseConfigured()) return localStore.listCategories();
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("downtime_categories")
      .select("id, slug, name, is_base, sort_order")
      .is("deleted_at", null)
      .order("is_base", { ascending: false })
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: Number(r.id),
      slug: String(r.slug),
      name: String(r.name),
      isBase: Boolean(r.is_base),
      sortOrder: Number(r.sort_order),
    }));
  },

  async addCategory(name: string, actor: UserProfile): Promise<DowntimeCategory> {
    if (!isSupabaseConfigured()) return localStore.addCategory(name, actor);
    const sb = getSupabaseAdmin();
    const clean = name.trim().replace(/\s+/g, " ");
    const slug = clean.toLowerCase();
    const { data, error } = await sb
      .from("downtime_categories")
      .insert({ slug, name: clean, is_base: false, created_by: actor.id })
      .select("id, slug, name, is_base, sort_order")
      .single();
    if (error) throw new Error(error.message);
    await sbAudit(actor, "Category added", `Added downtime category "${clean}"`);
    return {
      id: Number(data.id),
      slug: String(data.slug),
      name: String(data.name),
      isBase: Boolean(data.is_base),
      sortOrder: Number(data.sort_order),
    };
  },

  async deleteCategory(categoryId: number, actor: UserProfile): Promise<void> {
    if (!isSupabaseConfigured()) return localStore.deleteCategory(categoryId, actor);
    const sb = getSupabaseAdmin();
    const { data: cat } = await sb
      .from("downtime_categories")
      .select("id, name, is_base")
      .eq("id", categoryId)
      .single();
    if (!cat || cat.is_base) {
      throw new Error("Only custom categories added by Admin can be deleted");
    }
    const { count } = await sb
      .from("downtime_events")
      .select("id", { count: "exact", head: true })
      .eq("category_id", categoryId);
    if ((count ?? 0) > 0) {
      throw new Error(`Category is used in ${count} downtime log entries`);
    }
    await sb
      .from("downtime_categories")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", categoryId);
    await sbAudit(actor, "Category deleted", `Deleted downtime category "${cat.name}"`);
  },

  async listMachines(): Promise<MachineWithSummary[]> {
    if (!isSupabaseConfigured()) return localStore.listMachines();
    const sb = getSupabaseAdmin();
    const categories = await this.listCategories();
    const { data: mRows, error } = await sb
      .from("machines")
      .select("*")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true });
    if (error) throw error;
    const [{ data: mmRows }, { data: dtRows }] = await Promise.all([
      sb.from("machine_monthly_metrics").select("*"),
      sb.from("downtime_events").select("*"),
    ]);

    const catMap = new Map(categories.map((c) => [c.id, c.name]));
    return (mRows ?? []).map((row) => {
      const m = mapDbMachine(row, process.env.NEXT_PUBLIC_SUPABASE_URL);
      const monthly: MonthlyMetric[] = (mmRows ?? [])
        .filter((r) => Number(r.machine_id) === m.id)
        .map((r) => ({
          month: Number(r.month),
          year: Number(r.year),
          runHrs: Number(r.run_hrs),
          breakdownHrs: Number(r.breakdown_hrs),
          pmPct: Number(r.pm_pct),
          costKeur: Number(r.cost_keur),
          freq: Number(r.freq),
        }));
      const events: DowntimeEvent[] = (dtRows ?? [])
        .filter((r) => Number(r.machine_id) === m.id)
        .map((r) => ({
          id: Number(r.id),
          machineId: m.id,
          eventDate: (r.event_date as string | null) ?? null,
          reason: String(r.reason ?? ""),
          categoryId: r.category_id ? Number(r.category_id) : null,
          categoryName: r.category_id ? catMap.get(Number(r.category_id)) ?? "" : "",
          breakdownHrs: Number(r.breakdown_hrs ?? 0),
        }));
      return {
        ...m,
        summary: computeYtdSummary(m, monthly, events, categories),
      };
    });
  },

  async getMachineDetail(machineId: number): Promise<MachineDetail | null> {
    if (!isSupabaseConfigured()) return localStore.getMachineDetail(machineId);
    const sb = getSupabaseAdmin();
    const { data: row } = await sb
      .from("machines")
      .select("*")
      .eq("id", machineId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!row) return null;

    const categories = await this.listCategories();
    const catMap = new Map(categories.map((c) => [c.id, c.name]));
    const [{ data: mmRows }, { data: dtRows }, { data: actRows }] = await Promise.all([
      sb.from("machine_monthly_metrics").select("*").eq("machine_id", machineId).order("month"),
      sb
        .from("downtime_events")
        .select("*")
        .eq("machine_id", machineId)
        .order("event_date", { ascending: false })
        .order("id", { ascending: false }),
      sb.from("action_plans").select("*").eq("machine_id", machineId).order("sort_order").order("id"),
    ]);

    const machine = mapDbMachine(row, process.env.NEXT_PUBLIC_SUPABASE_URL);
    const monthly: MonthlyMetric[] = (mmRows ?? []).map((r) => ({
      month: Number(r.month),
      year: Number(r.year),
      runHrs: Number(r.run_hrs),
      breakdownHrs: Number(r.breakdown_hrs),
      pmPct: Number(r.pm_pct),
      costKeur: Number(r.cost_keur),
      freq: Number(r.freq),
    }));
    const downtimeEvents: DowntimeEvent[] = (dtRows ?? []).map((r) => ({
      id: Number(r.id),
      machineId,
      eventDate: (r.event_date as string | null) ?? null,
      reason: String(r.reason ?? ""),
      categoryId: r.category_id ? Number(r.category_id) : null,
      categoryName: r.category_id ? catMap.get(Number(r.category_id)) ?? "" : "",
      breakdownHrs: Number(r.breakdown_hrs ?? 0),
    }));
    const actionPlans: ActionPlan[] = (actRows ?? []).map((r) => ({
      id: Number(r.id),
      machineId,
      issueItem: String(r.issue_item ?? ""),
      actionText: String(r.action_text ?? ""),
      owner: String(r.owner ?? "Maintenance") as ActionOwner,
      status: String(r.status ?? "Ongoing") as ActionStatus,
      sortOrder: Number(r.sort_order ?? 0),
    }));

    return {
      ...machine,
      monthly,
      downtimeEvents,
      actionPlans,
      summary: computeYtdSummary(machine, monthly, downtimeEvents, categories),
    };
  },

  async createMachine(
    input: { equipmentName: string; assetId: string },
    actor: UserProfile
  ): Promise<MachineDetail> {
    if (!isSupabaseConfigured()) return localStore.createMachine(input, actor);
    const sb = getSupabaseAdmin();
    const existing = await this.listMachines();
    const k = existing.length + 1;
    const code = input.assetId.split(" ")[0] || input.assetId;
    const { data, error } = await sb
      .from("machines")
      .insert({
        sort_order: k,
        equipment_name: input.equipmentName.trim(),
        asset_id: input.assetId.trim(),
        badge: `BLISTER M/C ${k} - ${code}`,
        subtitle: `${input.equipmentName.trim()} (${code}) | Performance Review (2026)`,
        is_added: true,
        created_by: actor.id,
        updated_by: actor.id,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const machineId = Number(data.id);
    const blankRows = MONTHS.map((_, idx) => ({
      machine_id: machineId,
      year: 2026,
      month: idx + 1,
      run_hrs: 0,
      breakdown_hrs: 0,
      pm_pct: 0,
      cost_keur: 0,
      freq: 0,
      updated_by: actor.id,
    }));
    await sb.from("machine_monthly_metrics").insert(blankRows);
    await sbAudit(actor, "Machine added", `Added machine "${input.equipmentName}"`, machineId);
    return (await this.getMachineDetail(machineId))!;
  },

  async updateMachine(
    machineId: number,
    patch: Partial<Machine>,
    actor: UserProfile
  ): Promise<MachineDetail | null> {
    if (!isSupabaseConfigured()) return localStore.updateMachine(machineId, patch, actor);
    const sb = getSupabaseAdmin();
    const updatePayload: Record<string, unknown> = { updated_by: actor.id };
    if (actor.role === "admin") {
      if (patch.title !== undefined) updatePayload.title = patch.title;
      if (patch.subtitle !== undefined) updatePayload.subtitle = patch.subtitle;
      if (patch.badge !== undefined) updatePayload.badge = patch.badge;
      if (patch.equipmentName !== undefined) updatePayload.equipment_name = patch.equipmentName;
      if (patch.assetId !== undefined) updatePayload.asset_id = patch.assetId;
      if (patch.equipmentType !== undefined) updatePayload.equipment_type = patch.equipmentType;
      if (patch.areaLine !== undefined) updatePayload.area_line = patch.areaLine;
      if (patch.criticality !== undefined) updatePayload.criticality = patch.criticality;
      if (patch.owner !== undefined) updatePayload.owner = patch.owner;
      if (patch.yearLabel !== undefined) updatePayload.year_label = patch.yearLabel;
      if (patch.footerText !== undefined) updatePayload.footer_text = patch.footerText;
      if (patch.photoUrl !== undefined) {
        if (!patch.photoUrl) {
          updatePayload.photo_path = null;
        } else if (patch.photoUrl.startsWith("data:image/")) {
          const match = patch.photoUrl.match(/^data:image\/(\w+);base64,(.+)$/);
          if (match) {
            const ext = match[1] === "jpeg" ? "jpg" : match[1];
            const buf = Buffer.from(match[2], "base64");
            const storagePath = `machines/machine-${machineId}-${Date.now()}.${ext}`;
            const { error: upErr } = await sb.storage
              .from("machine-photos")
              .upload(storagePath, buf, { contentType: `image/${match[1]}`, upsert: true });
            if (upErr) throw new Error(upErr.message);
            updatePayload.photo_path = storagePath;
          }
        } else {
          updatePayload.photo_path = patch.photoUrl;
        }
      }
      if (patch.mtbfTarget !== undefined) updatePayload.mtbf_target = patch.mtbfTarget;
      if (patch.mttrTarget !== undefined) updatePayload.mttr_target = patch.mttrTarget;
      if (patch.pmTarget !== undefined) updatePayload.pm_target = patch.pmTarget;
      if (patch.costTarget !== undefined) updatePayload.cost_target = patch.costTarget;
      if (patch.oeeTarget !== undefined) updatePayload.oee_target = patch.oeeTarget;
    }
    if (patch.oeeManual !== undefined) updatePayload.oee_manual = patch.oeeManual;
    if (patch.plannedWorkPct !== undefined) updatePayload.planned_work_pct = patch.plannedWorkPct;

    await sb.from("machines").update(updatePayload).eq("id", machineId);
    await sbAudit(actor, "Data applied", "Updated machine settings", machineId);
    return this.getMachineDetail(machineId);
  },

  async deleteMachine(machineId: number, actor: UserProfile): Promise<void> {
    if (!isSupabaseConfigured()) return localStore.deleteMachine(machineId, actor);
    const sb = getSupabaseAdmin();
    const { data: m } = await sb
      .from("machines")
      .select("id, equipment_name, is_added")
      .eq("id", machineId)
      .single();
    if (!m) throw new Error("Machine not found");
    if (!m.is_added) throw new Error("Only added machines can be deleted");
    await sb.from("machines").update({ deleted_at: new Date().toISOString() }).eq("id", machineId);
    await sbAudit(actor, "Machine deleted", `Deleted machine "${m.equipment_name}"`, machineId);
  },

  async upsertMonthly(
    machineId: number,
    rows: MonthlyMetric[],
    actor: UserProfile
  ): Promise<MachineDetail | null> {
    if (!isSupabaseConfigured()) return localStore.upsertMonthly(machineId, rows, actor);
    const sb = getSupabaseAdmin();
    const payload = rows.map((r) => ({
      machine_id: machineId,
      year: r.year || 2026,
      month: r.month,
      run_hrs: r.runHrs,
      breakdown_hrs: r.breakdownHrs,
      pm_pct: r.pmPct,
      cost_keur: r.costKeur,
      freq: r.freq,
      updated_by: actor.id,
    }));
    const { error } = await sb
      .from("machine_monthly_metrics")
      .upsert(payload, { onConflict: "machine_id,year,month" });
    if (error) throw new Error(error.message);
    await sbAudit(actor, "Monthly metrics updated", `Updated ${rows.length} month(s)`, machineId);
    return this.getMachineDetail(machineId);
  },

  async addDowntimeEvent(
    machineId: number,
    input: { eventDate: string | null; reason: string; categoryName: string; breakdownHrs: number },
    actor: UserProfile
  ): Promise<MachineDetail | null> {
    if (!isSupabaseConfigured()) return localStore.addDowntimeEvent(machineId, input, actor);
    const sb = getSupabaseAdmin();
    const cats = await this.listCategories();
    const cat = cats.find((c) => c.slug === input.categoryName.trim().toLowerCase()) ?? null;
    const { error } = await sb.from("downtime_events").insert({
      machine_id: machineId,
      event_date: input.eventDate || null,
      reason: input.reason.trim(),
      category_id: cat ? cat.id : null,
      breakdown_hrs: input.breakdownHrs,
      created_by: actor.id,
      updated_by: actor.id,
    });
    if (error) throw new Error(error.message);
    await sbAudit(actor, "Downtime logged", `${input.categoryName || "-"} • ${input.breakdownHrs} h`, machineId);
    return this.getMachineDetail(machineId);
  },

  async updateDowntimeEvent(
    eventId: number,
    patch: { eventDate?: string | null; reason?: string; categoryName?: string; breakdownHrs?: number },
    actor: UserProfile
  ): Promise<MachineDetail | null> {
    if (!isSupabaseConfigured()) return localStore.updateDowntimeEvent(eventId, patch, actor);
    const sb = getSupabaseAdmin();
    const { data: prev } = await sb.from("downtime_events").select("machine_id").eq("id", eventId).single();
    if (!prev) return null;
    const updatePayload: Record<string, unknown> = { updated_by: actor.id };
    if (patch.eventDate !== undefined) updatePayload.event_date = patch.eventDate || null;
    if (patch.reason !== undefined) updatePayload.reason = patch.reason;
    if (patch.breakdownHrs !== undefined) updatePayload.breakdown_hrs = patch.breakdownHrs;
    if (patch.categoryName !== undefined) {
      const cats = await this.listCategories();
      const cat = cats.find((c) => c.slug === patch.categoryName!.trim().toLowerCase()) ?? null;
      updatePayload.category_id = cat ? cat.id : null;
    }
    await sb.from("downtime_events").update(updatePayload).eq("id", eventId);
    await sbAudit(actor, "Downtime updated", `Updated event #${eventId}`, Number(prev.machine_id));
    return this.getMachineDetail(Number(prev.machine_id));
  },

  async deleteDowntimeEvent(eventId: number, actor: UserProfile): Promise<MachineDetail | null> {
    if (!isSupabaseConfigured()) return localStore.deleteDowntimeEvent(eventId, actor);
    const sb = getSupabaseAdmin();
    const { data: prev } = await sb.from("downtime_events").select("machine_id").eq("id", eventId).single();
    if (!prev) return null;
    await sb.from("downtime_events").delete().eq("id", eventId);
    await sbAudit(actor, "Downtime deleted", `Deleted event #${eventId}`, Number(prev.machine_id));
    return this.getMachineDetail(Number(prev.machine_id));
  },

  async addActionPlan(
    machineId: number,
    input: { issueItem: string; actionText: string; owner: ActionOwner; status: ActionStatus },
    actor: UserProfile
  ): Promise<MachineDetail | null> {
    if (!isSupabaseConfigured()) return localStore.addActionPlan(machineId, input, actor);
    const sb = getSupabaseAdmin();
    await sb.from("action_plans").insert({
      machine_id: machineId,
      issue_item: input.issueItem,
      action_text: input.actionText,
      owner: input.owner,
      status: input.status,
      created_by: actor.id,
      updated_by: actor.id,
    });
    await sbAudit(actor, "Action added", `${input.issueItem} (${input.status})`, machineId);
    return this.getMachineDetail(machineId);
  },

  async updateActionPlan(
    actionId: number,
    patch: Partial<{ issueItem: string; actionText: string; owner: ActionOwner; status: ActionStatus }>,
    actor: UserProfile
  ): Promise<MachineDetail | null> {
    if (!isSupabaseConfigured()) return localStore.updateActionPlan(actionId, patch, actor);
    const sb = getSupabaseAdmin();
    const { data: prev } = await sb.from("action_plans").select("machine_id").eq("id", actionId).single();
    if (!prev) return null;
    const upd: Record<string, unknown> = { updated_by: actor.id };
    if (patch.issueItem !== undefined) upd.issue_item = patch.issueItem;
    if (patch.actionText !== undefined) upd.action_text = patch.actionText;
    if (patch.owner !== undefined) upd.owner = patch.owner;
    if (patch.status !== undefined) upd.status = patch.status;
    await sb.from("action_plans").update(upd).eq("id", actionId);
    await sbAudit(actor, "Action updated", `Updated action #${actionId}`, Number(prev.machine_id));
    return this.getMachineDetail(Number(prev.machine_id));
  },

  async deleteActionPlan(actionId: number, actor: UserProfile): Promise<MachineDetail | null> {
    if (!isSupabaseConfigured()) return localStore.deleteActionPlan(actionId, actor);
    const sb = getSupabaseAdmin();
    const { data: prev } = await sb.from("action_plans").select("machine_id").eq("id", actionId).single();
    if (!prev) return null;
    await sb.from("action_plans").delete().eq("id", actionId);
    await sbAudit(actor, "Action deleted", `Deleted action #${actionId}`, Number(prev.machine_id));
    return this.getMachineDetail(Number(prev.machine_id));
  },

  async listUsers(): Promise<UserProfile[]> {
    if (!isSupabaseConfigured()) return localStore.listUsers();
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("profiles")
      .select("id, login_id, full_name, role, created_at")
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((u) => ({
      id: String(u.id),
      loginId: String(u.login_id),
      fullName: String(u.full_name),
      role: u.role as UserRole,
      createdAt: String(u.created_at),
    }));
  },

  async createUser(
    input: { loginId: string; fullName: string; password: string; role: UserRole },
    actor: UserProfile
  ): Promise<UserProfile> {
    if (!isSupabaseConfigured()) return localStore.createUser(input, actor);
    const sb = getSupabaseAdmin();
    const id = input.loginId.trim().toLowerCase();
    const useLegacyShortPw = input.password.length < 6;
    const authPassword = useLegacyShortPw
      ? `tmp_${Math.random().toString(36).slice(2)}${Date.now()}`
      : input.password;
    const { data: created, error } = await sb.auth.admin.createUser({
      email: internalEmailFor(id),
      password: authPassword,
      email_confirm: true,
    });
    if (error || !created.user) throw new Error(error?.message || "Failed to create auth user");
    const { error: profErr } = await sb.from("profiles").insert({
      id: created.user.id,
      login_id: id,
      full_name: input.fullName.trim() || id,
      role: input.role,
      legacy_sha256_hash: useLegacyShortPw ? hashLegacyV20Password(id, input.password) : null,
    });
    if (profErr) throw new Error(profErr.message);
    await sbAudit(actor, "User admin", `Created user "${id}" as ${input.role}`);
    return { id: created.user.id, loginId: id, fullName: input.fullName.trim() || id, role: input.role };
  },

  async updateUser(
    targetId: string,
    patch: { role?: UserRole; password?: string },
    actor: UserProfile
  ): Promise<UserProfile> {
    if (!isSupabaseConfigured()) return localStore.updateUser(targetId, patch, actor);
    const sb = getSupabaseAdmin();
    const { data: target } = await sb.from("profiles").select("*").eq("id", targetId).single();
    if (!target) throw new Error("User not found");
    if (patch.role) {
      await sb.from("profiles").update({ role: patch.role }).eq("id", targetId);
      await sbAudit(actor, "User admin", `Level of "${target.login_id}": ${target.role} → ${patch.role}`);
    }
    if (patch.password) {
      if (patch.password.length >= 6) {
        const { error: upErr } = await sb.auth.admin.updateUserById(targetId, { password: patch.password });
        if (upErr) throw new Error(upErr.message);
        await sb.from("profiles").update({ legacy_sha256_hash: null }).eq("id", targetId);
      } else {
        await sb
          .from("profiles")
          .update({ legacy_sha256_hash: hashLegacyV20Password(String(target.login_id), patch.password) })
          .eq("id", targetId);
      }
      await sbAudit(actor, "User admin", `Password reset for "${target.login_id}"`);
    }
    return {
      id: String(target.id),
      loginId: String(target.login_id),
      fullName: String(target.full_name),
      role: (patch.role ?? target.role) as UserRole,
    };
  },

  async deleteUser(targetId: string, actor: UserProfile): Promise<void> {
    if (!isSupabaseConfigured()) return localStore.deleteUser(targetId, actor);
    if (targetId === actor.id) throw new Error("Cannot delete your own active account");
    const sb = getSupabaseAdmin();
    const { data: target } = await sb.from("profiles").select("login_id, role").eq("id", targetId).single();
    if (!target) throw new Error("User not found");
    await sb.auth.admin.deleteUser(targetId);
    await sbAudit(actor, "User admin", `Deleted user "${target.login_id}" (${target.role})`);
  },

  async listAuditLogs(filters?: {
    user?: string;
    action?: string;
    machineLabel?: string;
    q?: string;
  }): Promise<AuditLogEntry[]> {
    if (!isSupabaseConfigured()) return localStore.listAuditLogs(filters);
    const sb = getSupabaseAdmin();
    let query = sb
      .from("audit_logs")
      .select("*")
      .order("occurred_at", { ascending: false })
      .limit(500);
    if (filters?.user) query = query.eq("actor_login_id", filters.user);
    if (filters?.action) query = query.eq("action", filters.action);
    if (filters?.machineLabel) query = query.eq("machine_label", filters.machineLabel);
    const { data, error } = await query;
    if (error) throw error;
    const q = (filters?.q || "").trim().toLowerCase();
    return (data ?? [])
      .map((e) => ({
        id: Number(e.id),
        occurredAt: String(e.occurred_at),
        actorLoginId: String(e.actor_login_id),
        actorName: String(e.actor_name ?? ""),
        actorRole: String(e.actor_role ?? ""),
        action: String(e.action),
        details: String(e.details ?? ""),
        machineId: e.machine_id ? Number(e.machine_id) : null,
        machineLabel: String(e.machine_label ?? ""),
        changes: Array.isArray(e.changes) ? (e.changes as string[]) : null,
      }))
      .filter((e) => {
        if (!q) return true;
        const hay = `${e.actorLoginId} ${e.actorName} ${e.action} ${e.machineLabel} ${e.details} ${(e.changes ?? []).join(" ")}`.toLowerCase();
        return hay.includes(q);
      });
  },

  async listAllMachineDetails(): Promise<MachineDetail[]> {
    const list = await this.listMachines();
    const details = await Promise.all(list.map((m) => this.getMachineDetail(m.id)));
    return details.filter((d): d is MachineDetail => Boolean(d));
  },

  async exportV20Snapshot(includeUsersAndHistory: boolean): Promise<V20Snapshot> {
    if (!isSupabaseConfigured()) {
      return localStore.exportV20Snapshot(includeUsersAndHistory);
    }
    const details = await this.listAllMachineDetails();
    const cats = await this.listCategories();
    const C: V20Snapshot["C"] = {};
    for (const c of cats) {
      if (!c.isBase) C[c.slug] = { n: c.name, t: Date.now(), d: 0 };
    }
    return {
      app: "maintenance-dashboard",
      v: 1,
      saved: Date.now(),
      S: details.map((d) => ({
        title: d.title,
        sub: d.subtitle,
        badge: d.badge,
        eq: d.equipmentName,
        aid: d.assetId,
        etype: d.equipmentType,
        area: d.areaLine,
        crit: d.criticality,
        owner: d.owner,
        yr: d.yearLabel,
        foot: d.footerText,
        tm: String(d.mtbfTarget),
        tr: String(d.mttrTarget),
        tp: String(d.pmTarget),
        tc: String(d.costTarget),
        to: String(d.oeeTarget),
        oo: d.oeeManual !== null ? String(d.oeeManual) : "",
        pw: String(d.plannedWorkPct),
        m: d.monthly.map((r) => [r.runHrs, r.breakdownHrs, r.pmPct, r.costKeur, r.freq, r.freq]),
        photo: d.photoUrl || "",
        causes: d.downtimeEvents.map((e) => ({
          d: e.eventDate || "",
          r: e.reason,
          k: e.categoryName,
          b: e.breakdownHrs.toFixed(2),
        })),
        acts: d.actionPlans.map((a) => ({
          i: a.issueItem,
          a: a.actionText,
          o: a.owner,
          s: a.status,
        })),
        ts: new Date(d.updatedAt).getTime(),
      })),
      C,
    };
  },

  async importV20Snapshot(
    incoming: V20Snapshot,
    actor: UserProfile
  ): Promise<{ updatedMachines: number }> {
    if (!isSupabaseConfigured()) {
      return localStore.importV20Snapshot(incoming, actor);
    }
    if (!incoming || !Array.isArray(incoming.S) || incoming.S.length === 0) {
      throw new Error("That file is not a valid dashboard data file.");
    }
    const sb = getSupabaseAdmin();
    if (incoming.C && typeof incoming.C === "object") {
      for (const [slug, val] of Object.entries(incoming.C)) {
        if (!val || typeof val.n !== "string") continue;
        await sb.from("downtime_categories").upsert(
          {
            slug: slug.toLowerCase().trim(),
            name: val.n.trim(),
            is_base: false,
            deleted_at: val.d ? new Date().toISOString() : null,
          },
          { onConflict: "slug" }
        );
      }
    }
    const cats = await this.listCategories();
    const catBySlug = new Map(cats.map((c) => [c.slug, c.id]));

    let updatedMachines = 0;
    for (let i = 0; i < incoming.S.length; i++) {
      const r = incoming.S[i];
      if (!r || !Array.isArray(r.m) || r.m.length === 0) continue;
      const { data: existing } = await sb
        .from("machines")
        .select("id, updated_at")
        .eq("legacy_slot_index", i)
        .maybeSingle();

      const existingTs = existing?.updated_at ? new Date(existing.updated_at).getTime() : 0;
      if (existing && (r.ts || 0) <= existingTs) continue;

      let photoPath: string | null = null;
      if (r.photo && r.photo.startsWith("data:image/")) {
        const match = r.photo.match(/^data:image\/(\w+);base64,(.+)$/);
        if (match) {
          const ext = match[1] === "jpeg" ? "jpg" : match[1];
          const buf = Buffer.from(match[2], "base64");
          const storagePath = `machines/slot-${i}.${ext}`;
          await sb.storage
            .from("machine-photos")
            .upload(storagePath, buf, { contentType: `image/${match[1]}`, upsert: true });
          photoPath = storagePath;
        }
      }

      const { data: mRow } = await sb
        .from("machines")
        .upsert(
          {
            legacy_slot_index: i,
            sort_order: i,
            title: r.title || "Maintenance Dashboard",
            subtitle: r.sub || "",
            badge: r.badge || "",
            equipment_name: r.eq || `Machine ${i + 1}`,
            asset_id: r.aid || "",
            equipment_type: r.etype || "",
            area_line: r.area || "",
            criticality: r.crit || "High",
            owner: r.owner || "",
            year_label: r.yr || "2026",
            footer_text: r.foot || "Data source: SAP",
            photo_path: photoPath,
            mtbf_target: Number(r.tm) || 280,
            mttr_target: Number(r.tr) || 2,
            pm_target: Number(r.tp) || 90,
            cost_target: Number(r.tc) || 35,
            oee_target: Number(r.to) || 65,
            oee_manual: r.oo !== undefined && r.oo !== "" && r.oo !== null ? Number(r.oo) : null,
            planned_work_pct: Number(r.pw ?? 50),
            is_added: Boolean(r.added || i >= 7),
            deleted_at: r.del ? new Date(r.ts || Date.now()).toISOString() : null,
            updated_by: actor.id,
          },
          { onConflict: "legacy_slot_index" }
        )
        .select("id")
        .single();
      if (!mRow) continue;
      const machineId = Number(mRow.id);
      const yr = parseInt(r.yr || "2026", 10) || 2026;
      await sb.from("machine_monthly_metrics").upsert(
        r.m.slice(0, 12).map((row, mIdx) => ({
          machine_id: machineId,
          year: yr,
          month: mIdx + 1,
          run_hrs: Number(row[0]) || 0,
          breakdown_hrs: Number(row[1]) || 0,
          pm_pct: Number(row[2]) || 0,
          cost_keur: Number(row[3]) || 0,
          freq: parseInt(String(row[4]), 10) || 0,
          updated_by: actor.id,
        })),
        { onConflict: "machine_id,year,month" }
      );
      await sb.from("downtime_events").delete().eq("machine_id", machineId);
      if (r.causes?.length) {
        await sb.from("downtime_events").insert(
          r.causes.map((c) => {
            const slug = String(c.k || c.c || "").trim().toLowerCase();
            return {
              machine_id: machineId,
              event_date: c.d && /^\d{4}-\d{2}-\d{2}$/.test(c.d) ? c.d : null,
              reason: c.r || "",
              category_id: slug ? catBySlug.get(slug) ?? null : null,
              breakdown_hrs: parseFloat(String(c.b ?? c.h ?? 0)) || 0,
              updated_by: actor.id,
            };
          })
        );
      }
      await sb.from("action_plans").delete().eq("machine_id", machineId);
      if (r.acts?.length) {
        await sb.from("action_plans").insert(
          r.acts.map((a, idx) => ({
            machine_id: machineId,
            issue_item: a.i || "",
            action_text: a.a || "",
            owner: a.o || "Maintenance",
            status: a.s || "Ongoing",
            sort_order: idx,
            updated_by: actor.id,
          }))
        );
      }
      updatedMachines++;
    }
    await sbAudit(actor, "Import", `Imported ${updatedMachines} machine(s) from JSON snapshot`);
    return { updatedMachines };
  },
};
