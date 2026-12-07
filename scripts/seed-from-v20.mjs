import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DATA_PATH = process.env.V20_DATA_FILE_PATH || path.join(process.cwd(), "Data File 20.json");
const DOMAIN = process.env.AUTH_INTERNAL_EMAIL_DOMAIN || "maint.local";

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.");
  process.exit(1);
}

const sb = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const raw = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
  console.log(`Loaded ${DATA_PATH}: ${raw.S?.length || 0} machines, ${raw.U?.length || 0} users, ${raw.H?.length || 0} logs`);

  // 1. Seed Users
  const userMap = new Map();
  for (const u of raw.U || []) {
    const loginId = String(u.id).trim().toLowerCase();
    const email = `${loginId}@${DOMAIN}`;
    let userId;
    const { data: existingProfile } = await sb
      .from("profiles")
      .select("id")
      .eq("login_id", loginId)
      .maybeSingle();

    if (existingProfile) {
      userId = existingProfile.id;
    } else {
      const { data: created, error } = await sb.auth.admin.createUser({
        email,
        password: `tmp_${Math.random().toString(36).slice(2)}`,
        email_confirm: true,
      });
      if (error && !error.message.includes("already")) {
        throw error;
      }
      if (created?.user) {
        userId = created.user.id;
      } else {
        const { data: list, error: lErr } = await sb.auth.admin.listUsers();
        if (lErr) throw lErr;
        userId = list.users.find((x) => x.email === email)?.id;
      }
      if (!userId) throw new Error(`Could not resolve auth user id for ${loginId}`);
      const { error: pErr } = await sb.from("profiles").upsert({
        id: userId,
        login_id: loginId,
        full_name: u.n || loginId,
        role: u.r || "view",
        legacy_sha256_hash: u.h,
      });
      if (pErr) throw pErr;
    }
    userMap.set(loginId, userId);
  }
  console.log(`Synced ${userMap.size} user profiles.`);

  // 2. Seed Custom Categories
  for (const [slug, val] of Object.entries(raw.C || {})) {
    if (!val || typeof val.n !== "string") continue;
    const { error: cErr } = await sb.from("downtime_categories").upsert(
      {
        slug: slug.toLowerCase().trim(),
        name: val.n.trim(),
        is_base: false,
        deleted_at: val.d ? new Date().toISOString() : null,
      },
      { onConflict: "slug" }
    );
    if (cErr) throw cErr;
  }
  const { data: allCats, error: catListErr } = await sb
    .from("downtime_categories")
    .select("id, slug");
  if (catListErr) throw catListErr;
  const catIdBySlug = new Map((allCats || []).map((c) => [c.slug, c.id]));
  console.log(`Synced ${catIdBySlug.size} downtime categories.`);

  // 3. Seed Machines, Photos, Monthly, Causes, Actions
  const machineIdBySlot = new Map();
  for (let i = 0; i < (raw.S || []).length; i++) {
    const m = raw.S[i];
    let photoPath = null;
    if (m.photo && m.photo.startsWith("data:image/")) {
      const match = m.photo.match(/^data:image\/(\w+);base64,(.+)$/);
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

    const { data: machineRow, error: mErr } = await sb
      .from("machines")
      .upsert(
        {
          legacy_slot_index: i,
          sort_order: i,
          title: m.title || "Maintenance Dashboard",
          subtitle: m.sub || "",
          badge: m.badge || "",
          equipment_name: m.eq || `Machine ${i + 1}`,
          asset_id: m.aid || "",
          equipment_type: m.etype || "",
          area_line: m.area || "",
          criticality: m.crit || "High",
          owner: m.owner || "",
          year_label: m.yr || "2026",
          footer_text: m.foot || "Data source: SAP",
          photo_path: photoPath,
          mtbf_target: Number(m.tm) || 280,
          mttr_target: Number(m.tr) || 2,
          pm_target: Number(m.tp) || 90,
          cost_target: Number(m.tc) || 35,
          oee_target: Number(m.to) || 65,
          oee_manual: m.oo !== undefined && m.oo !== "" && m.oo !== null ? Number(m.oo) : null,
          planned_work_pct: Number(m.pw ?? 50),
          is_added: Boolean(m.added || i >= 7),
          deleted_at: m.del ? new Date(m.ts || Date.now()).toISOString() : null,
        },
        { onConflict: "legacy_slot_index" }
      )
      .select("id")
      .single();
    if (mErr) throw mErr;
    const machineId = machineRow.id;
    machineIdBySlot.set(i, machineId);

    const year = parseInt(m.yr || "2026", 10) || 2026;
    const monthlyRows = (m.m || []).slice(0, 12).map((r, mIdx) => ({
      machine_id: machineId,
      year,
      month: mIdx + 1,
      run_hrs: Number(r[0]) || 0,
      breakdown_hrs: Number(r[1]) || 0,
      pm_pct: Number(r[2]) || 0,
      cost_keur: Number(r[3]) || 0,
      freq: parseInt(r[4], 10) || 0,
    }));
    if (monthlyRows.length > 0) {
      await sb
        .from("machine_monthly_metrics")
        .upsert(monthlyRows, { onConflict: "machine_id,year,month" });
    }

    // Idempotent child replacement on seed
    await sb.from("downtime_events").delete().eq("machine_id", machineId);
    const dtRows = (m.causes || []).map((c) => {
      const slug = String(c.k || c.c || "").trim().toLowerCase();
      return {
        machine_id: machineId,
        event_date: c.d && /^\d{4}-\d{2}-\d{2}$/.test(c.d) ? c.d : null,
        reason: c.r || "",
        category_id: slug ? catIdBySlug.get(slug) || null : null,
        breakdown_hrs: parseFloat(c.b ?? c.h ?? 0) || 0,
      };
    });
    if (dtRows.length > 0) await sb.from("downtime_events").insert(dtRows);

    await sb.from("action_plans").delete().eq("machine_id", machineId);
    const actRows = (m.acts || []).map((a, idx) => ({
      machine_id: machineId,
      issue_item: a.i || "",
      action_text: a.a || "",
      owner: a.o || "Maintenance",
      status: a.s || "Ongoing",
      sort_order: idx,
    }));
    if (actRows.length > 0) await sb.from("action_plans").insert(actRows);
  }
  console.log(`Synced ${machineIdBySlot.size} machine slots.`);

  // 4. Seed Audit History
  const histRows = (raw.H || []).map((h) => ({
    legacy_event_id: h.id,
    occurred_at: new Date(h.t || Date.now()).toISOString(),
    actor_id: userMap.get(String(h.u || "").toLowerCase()) || null,
    actor_login_id: String(h.u || "-"),
    actor_name: String(h.n || ""),
    actor_role: String(h.r || "—"),
    action: String(h.a || ""),
    details: String(h.d || ""),
    machine_label: String(h.m || ""),
    changes: h.c || null,
  }));
  if (histRows.length > 0) {
    const { error: hErr } = await sb
      .from("audit_logs")
      .upsert(histRows, { onConflict: "legacy_event_id" });
    if (hErr) throw hErr;
  }
  console.log(`Synced ${histRows.length} audit log records. Done!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
