# Database Schema Documentation
**Engine:** PostgreSQL 15+ (Supabase)  
**Migration File:** [supabase/migrations/001_initial_schema.sql](../supabase/migrations/001_initial_schema.sql)

---

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1:1 identity"
    PROFILES ||--o{ MACHINES : "created/updated"
    PROFILES ||--o{ AUDIT_LOGS : "actor"
    MACHINES ||--o{ MACHINE_MONTHLY_METRICS : "12 months / year"
    MACHINES ||--o{ DOWNTIME_EVENTS : "logs"
    MACHINES ||--o{ ACTION_PLANS : "corrective actions"
    MACHINES ||--o{ AUDIT_LOGS : "subject"
    DOWNTIME_CATEGORIES ||--o{ DOWNTIME_EVENTS : "categorizes"

    PROFILES {
        uuid id PK
        text login_id UK
        text full_name
        text role
        text legacy_sha256_hash
    }
    MACHINES {
        bigint id PK
        int legacy_slot_index UK
        text equipment_name
        text asset_id
        text photo_path
        numeric mtbf_target
        numeric mttr_target
        numeric pm_target
        numeric cost_target
        numeric oee_target
        numeric oee_manual
        numeric planned_work_pct
        timestamptz deleted_at
    }
    MACHINE_MONTHLY_METRICS {
        bigint id PK
        bigint machine_id FK
        int year
        smallint month
        numeric run_hrs
        numeric breakdown_hrs
        numeric pm_pct
        numeric cost_keur
        int freq
    }
    DOWNTIME_CATEGORIES {
        bigint id PK
        text slug UK
        text name
        boolean is_base
        timestamptz deleted_at
    }
    DOWNTIME_EVENTS {
        bigint id PK
        bigint machine_id FK
        date event_date
        text reason
        bigint category_id FK
        numeric breakdown_hrs
    }
    ACTION_PLANS {
        bigint id PK
        bigint machine_id FK
        text issue_item
        text action_text
        text owner
        text status
    }
    AUDIT_LOGS {
        bigint id PK
        text legacy_event_id UK
        timestamptz occurred_at
        text actor_login_id
        text action
        bigint machine_id FK
        jsonb changes
    }
```

---

## 2. Table Design & Best Practices Applied

1. **Primary Keys & Types**:
   - Operational tables (`machines`, `machine_monthly_metrics`, `downtime_categories`, `downtime_events`, `action_plans`, `audit_logs`) use `bigint generated always as identity` to eliminate index fragmentation.
   - `profiles` uses `uuid` 1:1 with Supabase `auth.users(id)`.
   - All numeric reliability metrics (`run_hrs`, `breakdown_hrs`, `cost_keur`, `pm_pct`, targets) use `numeric` for exact decimal arithmetic.
   - All timestamps use `timestamptz` (UTC).

2. **Indexing Strategy**:
   - Every foreign key (`machine_id`, `category_id`, `created_by`, `updated_by`, `actor_id`) has an explicit B-tree index.
   - Partial index `machines_active_sort_idx` (`where deleted_at is null`) accelerates the active 11-machine queries.
   - `audit_logs_occurred_at_idx` (`desc`) + filtered indexes support fast pagination and CSV exports across hundreds/thousands of events.

3. **Calculated SQL View (`public.v_machine_ytd_summary`)**:
   - Aggregates active months, `ef` (`freq > 0 ? freq : (run > 0 || bh > 0 ? 1 : 0)`), `MTBF`, `MTTR`, `PM avg`, `Cost avg`, `Total Downtime`, and `OEE` with `security_invoker = true`.

4. **Row-Level Security (RLS) & Field Guard**:
   - All tables enable and **force** RLS (`force row level security`).
   - Role lookups use `private.current_user_role()` (`security definer`, `set search_path = ''`, public execution revoked), wrapped in `(select private.current_user_role())` so Postgres evaluates it once per statement rather than per row.
   - Trigger `private.guard_machine_locked_fields()` enforces at the database layer that `maint` users can update `oee_manual` and `planned_work_pct` without mutating locked Admin fields (`asset_id`, `photo_path`, KPI targets, `deleted_at`).
   - **Important Edge Case**: `downtime_events.category_id` and `event_date` are nullable to accommodate historical V20 records (1 legacy entry in `Data File 20.json` has an uncategorized cause).
