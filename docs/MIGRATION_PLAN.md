# V20 to Live Platform Migration Plan
**Source Dataset:** [Data File 20.json](../Data%20File%2020.json)  
**Target Schema:** [supabase/migrations/001_initial_schema.sql](../supabase/migrations/001_initial_schema.sql)

---

## 1. Source Inventory (`Data File 20.json`)

| JSON Key | Contents | Count | Target Destination |
|---|---|---|---|
| `S` | Machine array (metadata, targets, `m[12]`, `photo`, `causes`, `acts`, `del`, `ts`) | 19 slots (**11 active**, 8 soft-deleted) | `public.machines`, `public.machine_monthly_metrics`, `public.downtime_events`, `public.action_plans`, Supabase Storage `machine-photos` |
| `C` | Custom downtime categories (`{ slug: { n, t, d } }`) | 6 custom categories | `public.downtime_categories` (`is_base = false`) |
| `U` | User accounts (`{ id, n, r, h }`) | 10 users (`4 admin`, `4 maint`, `1 sup`, `1 view`) | `auth.users` + `public.profiles` |
| `H` | Activity history log (`{ id, t, u, n, r, a, d, m, c }`) | 215 entries | `public.audit_logs` |

---

## 2. Field-by-Field Mapping

### 2.1 Users (`U[]` → `auth.users` + `public.profiles`)
- `u.id` → `profiles.login_id` (lowercased) and `auth.users.email = "${u.id.toLowerCase()}@maint.local"`
- `u.n` → `profiles.full_name`
- `u.r` → `profiles.role` (`admin` | `maint` | `sup` | `view`)
- `u.h` → `profiles.legacy_sha256_hash` (cleared automatically upon user's first successful login via `/api/auth/login`)

### 2.2 Downtime Categories (`C` → `public.downtime_categories`)
- The 14 `BASE` categories are seeded in `001_initial_schema.sql` with `is_base = true`.
- Each key in `C` (`scrapper damage`, `metal detector`, `dosing unit`, `electrical`, `capping`, `weight checker`) is inserted with `slug = key`, `name = C[key].n`, `is_base = false`, `deleted_at = C[key].d ? now() : null`.

### 2.3 Machines (`S[i]` → `public.machines` + Storage)
- `legacy_slot_index = i`, `sort_order = i`
- Metadata: `title`, `sub -> subtitle`, `badge`, `eq -> equipment_name`, `aid -> asset_id`, `etype -> equipment_type`, `area -> area_line`, `crit -> criticality`, `owner`, `yr -> year_label`, `foot -> footer_text`
- Targets: `tm -> mtbf_target`, `tr -> mttr_target`, `tp -> pm_target`, `tc -> cost_target`, `to -> oee_target`, `oo -> oee_manual` (null if `""`), `pw -> planned_work_pct`
- Soft delete: if `S[i].del === 1`, set `deleted_at = to_timestamp(S[i].ts / 1000)` (or `now()`).
- **Machine Photos (`S[i].photo`)**:
  - 7 machines contain `data:image/jpeg;base64,...` strings.
  - Seed script strips the `data:image/jpeg;base64,` header, decodes binary JPEG bytes, uploads to `machine-photos/machines/slot-${i}.jpg`, and stores the storage path in `machines.photo_path`.

### 2.4 Monthly Metrics (`S[i].m[0..11]` → `public.machine_monthly_metrics`)
- For each month index `mIdx = 0..11`:
  - `year = parseInt(S[i].yr, 10) || 2026`
  - `month = mIdx + 1`
  - `run_hrs = Number(row[0]) || 0`
  - `breakdown_hrs = Number(row[1]) || 0`
  - `pm_pct = Number(row[2]) || 0`
  - `cost_keur = Number(row[3]) || 0`
  - `freq = parseInt(row[4], 10) || 0`

### 2.5 Downtime Events (`S[i].causes[]` → `public.downtime_events`)
- `event_date = /^\d{4}-\d{2}-\d{2}$/.test(c.d) ? c.d : null`
- `reason = c.r || ''`
- `category_id`: lookup `downtime_categories.id` by `lower(trim(c.k || c.c || ''))`; **nullable** (preserves the 1 uncategorized historical entry in `Data File 20.json`).
- `breakdown_hrs = parseFloat(c.b ?? c.h) || 0`

### 2.6 Action Plans (`S[i].acts[]` → `public.action_plans`)
- `issue_item = a.i`, `action_text = a.a`, `owner = a.o`, `status = a.s`, `sort_order = idx`

### 2.7 Audit Logs (`H[]` → `public.audit_logs`)
- `legacy_event_id = h.id` (prevents duplicate imports)
- `occurred_at = to_timestamp(h.t / 1000)`
- `actor_login_id = h.u`, `actor_name = h.n`, `actor_role = h.r`
- `action = h.a`, `details = h.d`, `machine_label = h.m`
- `changes = h.c` (JSONB array or null)

---

## 3. Cutover Checklist

1. Create Supabase project and run `supabase/migrations/001_initial_schema.sql`.
2. Configure `.env.local` using `.env.example`.
3. Run idempotent seed script against `Data File 20.json` to populate `auth.users`, `profiles`, `machines`, `machine-photos` bucket, `machine_monthly_metrics`, `downtime_categories`, `downtime_events`, `action_plans`, and `audit_logs`.
4. Verify `v_machine_ytd_summary` numbers match `Maintenance_Dashboard_V20.html` Data Sheet Summary across all 11 active machines.
5. Verify login with existing IDs (`admin`, `14395`, `25555`, `test1`, `test2`).
