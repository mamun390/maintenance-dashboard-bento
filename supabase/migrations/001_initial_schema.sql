-- =============================================================================
-- Maintenance Dashboard V21 — Initial Supabase PostgreSQL Schema
-- Follows Supabase Postgres Best Practices:
--   - bigint generated always as identity for operational tables
--   - text instead of varchar(n), timestamptz instead of timestamp
--   - numeric(12,2) / numeric(6,2) for exact hours, percentages, and costs
--   - Explicit indexes on all foreign keys and RLS filter columns
--   - Private security-definer helper for RLS role checks (cached per query)
--   - Row-Level Security enabled & forced on all public tables
-- =============================================================================

-- Private schema for security-definer helpers (never exposed via PostgREST)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Profiles (maps Supabase auth.users to V20 login_id & RBAC role)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  login_id text not null,
  full_name text not null,
  role text not null check (role in ('admin', 'maint', 'sup', 'view')),
  legacy_sha256_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_login_id_lower check (login_id = lower(login_id)),
  constraint profiles_login_id_format check (login_id ~ '^[a-z0-9_.-]{3,}$')
);

create unique index profiles_login_id_uidx on public.profiles (login_id);
create index profiles_role_idx on public.profiles (role);

-- Helper: returns the authenticated caller's role in one indexed lookup
create or replace function private.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role
  from public.profiles
  where id = (select auth.uid())
  limit 1;
$$;

revoke execute on function private.current_user_role() from public, anon, authenticated;

-- Helper: automatic updated_at timestamp trigger
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.set_updated_at() from public, anon, authenticated;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. Machines (Equipment registry + metadata + targets + photo path)
-- -----------------------------------------------------------------------------
create table public.machines (
  id bigint generated always as identity primary key,
  legacy_slot_index integer unique,
  sort_order integer not null default 0,
  title text not null default 'Maintenance Dashboard',
  subtitle text not null default '',
  badge text not null default '',
  equipment_name text not null,
  asset_id text not null,
  equipment_type text not null default '',
  area_line text not null default '',
  criticality text not null default 'High',
  owner text not null default 'Maintenance & Production',
  year_label text not null default '2026',
  footer_text text not null default 'Data source: SAP',
  photo_path text,
  -- KPI Targets & Work Ratio
  mtbf_target numeric(10,2) not null default 280 check (mtbf_target >= 0),
  mttr_target numeric(10,2) not null default 2 check (mttr_target >= 0),
  pm_target numeric(6,2) not null default 90 check (pm_target >= 0 and pm_target <= 100),
  cost_target numeric(12,2) not null default 35 check (cost_target >= 0),
  oee_target numeric(6,2) not null default 65 check (oee_target >= 0 and oee_target <= 100),
  oee_manual numeric(6,2) check (oee_manual is null or (oee_manual >= 0 and oee_manual <= 100)),
  planned_work_pct numeric(6,2) not null default 50 check (planned_work_pct >= 0 and planned_work_pct <= 100),
  is_added boolean not null default false,
  deleted_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index machines_active_sort_idx on public.machines (sort_order, id) where deleted_at is null;
create index machines_created_by_idx on public.machines (created_by);
create index machines_updated_by_idx on public.machines (updated_by);

create trigger machines_set_updated_at
  before update on public.machines
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Machine Monthly Metrics (12 months per machine/year)
-- -----------------------------------------------------------------------------
create table public.machine_monthly_metrics (
  id bigint generated always as identity primary key,
  machine_id bigint not null references public.machines (id) on delete cascade,
  year integer not null default 2026 check (year between 2000 and 2100),
  month smallint not null check (month between 1 and 12),
  run_hrs numeric(10,2) not null default 0 check (run_hrs >= 0),
  breakdown_hrs numeric(10,2) not null default 0 check (breakdown_hrs >= 0),
  pm_pct numeric(6,2) not null default 0 check (pm_pct >= 0 and pm_pct <= 100),
  cost_keur numeric(12,2) not null default 0 check (cost_keur >= 0),
  freq integer not null default 0 check (freq >= 0),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint machine_monthly_unique unique (machine_id, year, month)
);

create index machine_monthly_machine_year_idx on public.machine_monthly_metrics (machine_id, year, month);
create index machine_monthly_updated_by_idx on public.machine_monthly_metrics (updated_by);

create trigger machine_monthly_set_updated_at
  before update on public.machine_monthly_metrics
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Downtime Categories (14 fixed BASE causes + Admin custom causes)
-- -----------------------------------------------------------------------------
create table public.downtime_categories (
  id bigint generated always as identity primary key,
  slug text not null unique,
  name text not null,
  is_base boolean not null default false,
  sort_order integer not null default 100,
  deleted_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint downtime_categories_slug_lower check (slug = lower(trim(slug))),
  constraint downtime_categories_name_len check (char_length(trim(name)) between 1 and 40)
);

create index downtime_categories_active_idx on public.downtime_categories (is_base desc, sort_order, name) where deleted_at is null;
create index downtime_categories_created_by_idx on public.downtime_categories (created_by);

create trigger downtime_categories_set_updated_at
  before update on public.downtime_categories
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Downtime Events (Breakdown log rows per machine)
-- -----------------------------------------------------------------------------
create table public.downtime_events (
  id bigint generated always as identity primary key,
  machine_id bigint not null references public.machines (id) on delete cascade,
  event_date date,
  reason text not null default '',
  category_id bigint references public.downtime_categories (id) on delete restrict,
  breakdown_hrs numeric(10,2) not null default 0 check (breakdown_hrs >= 0),
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index downtime_events_machine_date_idx on public.downtime_events (machine_id, event_date desc, id desc);
create index downtime_events_category_idx on public.downtime_events (category_id);
create index downtime_events_created_by_idx on public.downtime_events (created_by);
create index downtime_events_updated_by_idx on public.downtime_events (updated_by);

create trigger downtime_events_set_updated_at
  before update on public.downtime_events
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. Action Plans (Corrective action items per machine)
-- -----------------------------------------------------------------------------
create table public.action_plans (
  id bigint generated always as identity primary key,
  machine_id bigint not null references public.machines (id) on delete cascade,
  issue_item text not null,
  action_text text not null default '',
  owner text not null default 'Maintenance' check (owner in ('Maintenance', 'Production', 'Procurement', 'Engineering')),
  status text not null default 'Ongoing' check (status in ('Ongoing', 'Planned', 'On Time')),
  sort_order integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index action_plans_machine_sort_idx on public.action_plans (machine_id, sort_order, id);
create index action_plans_created_by_idx on public.action_plans (created_by);
create index action_plans_updated_by_idx on public.action_plans (updated_by);

create trigger action_plans_set_updated_at
  before update on public.action_plans
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. Audit Logs (Immutable activity & field-diff history, Admin-only read)
-- -----------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  legacy_event_id text unique,
  occurred_at timestamptz not null default now(),
  actor_id uuid references public.profiles (id) on delete set null,
  actor_login_id text not null,
  actor_name text not null default '',
  actor_role text not null default '—',
  action text not null,
  details text not null default '',
  machine_id bigint references public.machines (id) on delete set null,
  machine_label text not null default '',
  changes jsonb
);

create index audit_logs_occurred_at_idx on public.audit_logs (occurred_at desc);
create index audit_logs_actor_login_idx on public.audit_logs (actor_login_id, occurred_at desc);
create index audit_logs_action_idx on public.audit_logs (action, occurred_at desc);
create index audit_logs_machine_id_idx on public.audit_logs (machine_id) where machine_id is not null;
create index audit_logs_actor_id_idx on public.audit_logs (actor_id) where actor_id is not null;

-- -----------------------------------------------------------------------------
-- 8. Calculated SQL View: Machine YTD Summary (exact V20 formula parity)
-- -----------------------------------------------------------------------------
create or replace view public.v_machine_ytd_summary
with (security_invoker = true) as
with active_months as (
  select
    mm.machine_id,
    mm.year,
    mm.run_hrs,
    mm.breakdown_hrs,
    mm.pm_pct,
    mm.cost_keur,
    mm.freq,
    case
      when mm.freq > 0 then mm.freq
      when mm.run_hrs > 0 or mm.breakdown_hrs > 0 then 1
      else 0
    end as ef
  from public.machine_monthly_metrics mm
  where mm.run_hrs <> 0
     or mm.breakdown_hrs <> 0
     or mm.pm_pct <> 0
     or mm.cost_keur <> 0
     or mm.freq <> 0
),
monthly_agg as (
  select
    machine_id,
    count(*) as active_month_count,
    coalesce(sum(run_hrs), 0) as sum_run_hrs,
    coalesce(sum(breakdown_hrs), 0) as sum_breakdown_hrs,
    coalesce(sum(ef), 0) as sum_ef,
    coalesce(sum(freq), 0) as total_breakdowns,
    coalesce(avg(pm_pct), 0) as avg_pm_pct,
    coalesce(avg(cost_keur), 0) as avg_cost_keur
  from active_months
  group by machine_id
),
downtime_agg as (
  select
    de.machine_id,
    coalesce(sum(de.breakdown_hrs), 0) as total_downtime_hrs
  from public.downtime_events de
  join public.downtime_categories dc on dc.id = de.category_id
  where dc.deleted_at is null
  group by de.machine_id
)
select
  m.id as machine_id,
  m.equipment_name,
  m.asset_id,
  m.area_line,
  m.criticality,
  m.owner,
  m.year_label,
  coalesce(ma.active_month_count, 0) as active_month_count,
  round(coalesce(ma.sum_run_hrs, 0), 2) as run_hrs_ytd,
  round(coalesce(ma.sum_breakdown_hrs, 0), 2) as breakdown_hrs_ytd,
  coalesce(ma.total_breakdowns, 0) as breakdowns_count,
  case when coalesce(ma.sum_ef, 0) > 0 then round(ma.sum_run_hrs / ma.sum_ef, 1) else 0 end as mtbf_avg,
  case when coalesce(ma.sum_ef, 0) > 0 then round(ma.sum_breakdown_hrs / ma.sum_ef, 2) else 0 end as mttr_avg,
  round(coalesce(ma.avg_pm_pct, 0), 1) as pm_avg,
  round(coalesce(ma.avg_cost_keur, 0), 1) as cost_avg,
  round(coalesce(da.total_downtime_hrs, 0), 2) as total_downtime_hrs,
  coalesce(
    m.oee_manual,
    case
      when coalesce(ma.active_month_count, 0) > 0 and coalesce(ma.sum_ef, 0) > 0 then
        round(
          (
            (ma.sum_run_hrs / ma.sum_ef) /
            nullif((ma.sum_run_hrs / ma.sum_ef) + (ma.sum_breakdown_hrs / ma.sum_ef), 0)
          ) * 0.88 * 0.98 * 100,
          2
        )
      else 0
    end
  ) as oee_pct,
  m.planned_work_pct,
  (100 - m.planned_work_pct) as emergency_work_pct,
  m.updated_at as last_saved_at
from public.machines m
left join monthly_agg ma on ma.machine_id = m.id
left join downtime_agg da on da.machine_id = m.id
where m.deleted_at is null;

-- -----------------------------------------------------------------------------
-- 9. Seed 14 Fixed BASE Downtime Categories
-- -----------------------------------------------------------------------------
insert into public.downtime_categories (slug, name, is_base, sort_order) values
  ('sealing', 'Sealing', true, 1),
  ('eyemark roller', 'Eyemark Roller', true, 2),
  ('punching station', 'Punching Station', true, 3),
  ('feeder', 'Feeder', true, 4),
  ('camera', 'Camera', true, 5),
  ('forming station', 'Forming Station', true, 6),
  ('perforation', 'Perforation', true, 7),
  ('embossing', 'Embossing', true, 8),
  ('compressed air line', 'Compressed Air Line', true, 9),
  ('lifter', 'Lifter', true, 10),
  ('discharge wheel', 'Discharge Wheel', true, 11),
  ('mechanical', 'Mechanical', true, 12),
  ('pusher blade problem', 'pusher Blade problem', true, 13),
  ('printing problem', 'Printing problem', true, 14)
on conflict (slug) do nothing;

-- -----------------------------------------------------------------------------
-- 10. Row-Level Security (RLS) Policies
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.profiles force row level security;

alter table public.machines enable row level security;
alter table public.machines force row level security;

alter table public.machine_monthly_metrics enable row level security;
alter table public.machine_monthly_metrics force row level security;

alter table public.downtime_categories enable row level security;
alter table public.downtime_categories force row level security;

alter table public.downtime_events enable row level security;
alter table public.downtime_events force row level security;

alter table public.action_plans enable row level security;
alter table public.action_plans force row level security;

alter table public.audit_logs enable row level security;
alter table public.audit_logs force row level security;

-- PROFILES: Users see their own profile; Admins see & manage all profiles
create policy profiles_select_own_or_admin on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.current_user_role()) = 'admin');

create policy profiles_admin_insert on public.profiles
  for insert to authenticated
  with check ((select private.current_user_role()) = 'admin');

create policy profiles_admin_update on public.profiles
  for update to authenticated
  using ((select private.current_user_role()) = 'admin')
  with check ((select private.current_user_role()) = 'admin');

create policy profiles_admin_delete on public.profiles
  for delete to authenticated
  using ((select private.current_user_role()) = 'admin');

-- MACHINES: All signed-in roles can read active machines;
-- Admin can insert/delete and update any field;
-- Maint can update ONLY oee_manual & planned_work_pct (enforced via trigger/API).
create policy machines_select_authenticated on public.machines
  for select to authenticated
  using (deleted_at is null or (select private.current_user_role()) = 'admin');

create policy machines_insert_admin on public.machines
  for insert to authenticated
  with check ((select private.current_user_role()) = 'admin');

create policy machines_update_admin_or_maint on public.machines
  for update to authenticated
  using ((select private.current_user_role()) in ('admin', 'maint'))
  with check ((select private.current_user_role()) in ('admin', 'maint'));

create policy machines_delete_admin on public.machines
  for delete to authenticated
  using ((select private.current_user_role()) = 'admin');

-- Guard trigger: prevent 'maint' from altering Admin-locked machine metadata/targets
create or replace function private.guard_machine_locked_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_role text;
begin
  if auth.uid() is null then
    return new;
  end if;
  select role into caller_role from public.profiles where id = (select auth.uid());
  if caller_role <> 'admin' then
    if new.title is distinct from old.title
       or new.subtitle is distinct from old.subtitle
       or new.badge is distinct from old.badge
       or new.equipment_name is distinct from old.equipment_name
       or new.asset_id is distinct from old.asset_id
       or new.equipment_type is distinct from old.equipment_type
       or new.area_line is distinct from old.area_line
       or new.criticality is distinct from old.criticality
       or new.owner is distinct from old.owner
       or new.year_label is distinct from old.year_label
       or new.footer_text is distinct from old.footer_text
       or new.photo_path is distinct from old.photo_path
       or new.mtbf_target is distinct from old.mtbf_target
       or new.mttr_target is distinct from old.mttr_target
       or new.pm_target is distinct from old.pm_target
       or new.cost_target is distinct from old.cost_target
       or new.oee_target is distinct from old.oee_target
       or new.deleted_at is distinct from old.deleted_at then
      raise exception 'Only Admin can modify locked machine info or KPI targets';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function private.guard_machine_locked_fields() from public, anon, authenticated;

create trigger machines_guard_locked_fields
  before update on public.machines
  for each row execute function private.guard_machine_locked_fields();

-- MACHINE MONTHLY METRICS: All read; Admin & Maint insert/update; Admin delete
create policy monthly_select_all on public.machine_monthly_metrics
  for select to authenticated using (true);

create policy monthly_insert_edit on public.machine_monthly_metrics
  for insert to authenticated
  with check ((select private.current_user_role()) in ('admin', 'maint'));

create policy monthly_update_edit on public.machine_monthly_metrics
  for update to authenticated
  using ((select private.current_user_role()) in ('admin', 'maint'))
  with check ((select private.current_user_role()) in ('admin', 'maint'));

create policy monthly_delete_admin on public.machine_monthly_metrics
  for delete to authenticated
  using ((select private.current_user_role()) = 'admin');

-- DOWNTIME CATEGORIES: All read; Admin-only insert/update/delete
create policy categories_select_all on public.downtime_categories
  for select to authenticated using (true);

create policy categories_admin_write on public.downtime_categories
  for all to authenticated
  using ((select private.current_user_role()) = 'admin')
  with check ((select private.current_user_role()) = 'admin');

-- DOWNTIME EVENTS: All read; Admin & Maint insert/update; Admin-only delete
create policy downtime_select_all on public.downtime_events
  for select to authenticated using (true);

create policy downtime_insert_edit on public.downtime_events
  for insert to authenticated
  with check ((select private.current_user_role()) in ('admin', 'maint'));

create policy downtime_update_edit on public.downtime_events
  for update to authenticated
  using ((select private.current_user_role()) in ('admin', 'maint'))
  with check ((select private.current_user_role()) in ('admin', 'maint'));

create policy downtime_delete_admin on public.downtime_events
  for delete to authenticated
  using ((select private.current_user_role()) = 'admin');

-- ACTION PLANS: All read; Admin & Maint insert/update; Admin-only delete
create policy actions_select_all on public.action_plans
  for select to authenticated using (true);

create policy actions_insert_edit on public.action_plans
  for insert to authenticated
  with check ((select private.current_user_role()) in ('admin', 'maint'));

create policy actions_update_edit on public.action_plans
  for update to authenticated
  using ((select private.current_user_role()) in ('admin', 'maint'))
  with check ((select private.current_user_role()) in ('admin', 'maint'));

create policy actions_delete_admin on public.action_plans
  for delete to authenticated
  using ((select private.current_user_role()) = 'admin');

-- AUDIT LOGS: Admin-only read; authenticated users can append via API/triggers
create policy audit_select_admin on public.audit_logs
  for select to authenticated
  using ((select private.current_user_role()) = 'admin');

create policy audit_insert_authenticated on public.audit_logs
  for insert to authenticated
  with check (actor_id = (select auth.uid()) or (select private.current_user_role()) = 'admin');

-- -----------------------------------------------------------------------------
-- 11. Supabase Realtime Publication & Storage Bucket
-- -----------------------------------------------------------------------------
alter publication supabase_realtime add table
  public.machines,
  public.machine_monthly_metrics,
  public.downtime_categories,
  public.downtime_events,
  public.action_plans,
  public.profiles;

insert into storage.buckets (id, name, public)
values ('machine-photos', 'machine-photos', true)
on conflict (id) do nothing;

create policy machine_photos_public_read on storage.objects
  for select to public
  using (bucket_id = 'machine-photos');

create policy machine_photos_admin_write on storage.objects
  for insert to authenticated
  with check (bucket_id = 'machine-photos' and (select private.current_user_role()) = 'admin');

create policy machine_photos_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'machine-photos' and (select private.current_user_role()) = 'admin');

create policy machine_photos_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'machine-photos' and (select private.current_user_role()) = 'admin');
