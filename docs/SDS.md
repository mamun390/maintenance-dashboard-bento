# Software Design Specification (SDS)
**Project:** Maintenance Dashboard — Live Editorial Bento Platform (V21)  
**Version:** 1.0  
**Date:** 2026-12-07

---

## 1. System Architecture Overview

The application uses a **Next.js (App Router) + Supabase + Vercel** architecture, replacing V20's local-only `localStorage` + File System Access API model with a centralized PostgreSQL database, Supabase Storage, and Realtime WebSocket subscriptions.

```mermaid
flowchart LR
    U["Browser Clients (Admin / Maint / Sup / Viewer)"] -->|"HTTPS (App Router & REST)"| NX["Next.js App & API Routes (Vercel)"]
    U <-->|"WSS (Supabase Realtime)"| SB_RT["Supabase Realtime"]
    NX -->|"SQL + JWT + RLS"| SB_DB["Supabase PostgreSQL"]
    NX -->|"Photo Upload/Signed URLs"| SB_ST["Supabase Storage (machine-photos)"]
    SB_DB -->|"WAL Changes"| SB_RT
    V20["Legacy Data File 20.json"] -->|"One-time Seed / Import API"| NX
```

### Architectural Principles
1. **Single Source of Truth**: Pure KPI calculation functions (`computeMonthlyKpis`, `computeYtdSummary`, `computeCausePareto`, `computeStatusBadge`) live in a shared TypeScript module (`lib/kpi-engine.ts`) used by both the React UI and the Excel/JSON export routes.
2. **Defense-in-Depth RBAC**: Role permissions are enforced in three places:
   - UI navigation & action visibility (hiding edit controls for `sup`/`view`)
   - Next.js API Route Handlers (verifying session role before mutation)
   - PostgreSQL Row-Level Security (`RLS`) policies via `private.current_user_role()`
3. **Zero-Clutter Display + Live Input Separation**: Display views (`Overview`, `Analytics`, `Fleet`) never render raw HTML form grids; input happens via quick slide-over drawers or the dedicated `Data Entry` view, synced optimistically and broadcast via Supabase Realtime.

---

## 2. Solving the Input-vs-Display Design Problem

### 2.1 Why V20 Felt Cluttered
V20 rendered all inputs (`Machine`, `Monthly Data`, `Downtime Log`, `Downtime by Cause`, `Action Focus`, `Targets`) in a scrolling left column permanently next to a fixed 900px preview.

### 2.2 V21 Two-Mode Reactive Design
```mermaid
flowchart TD
    D["Display Views (Overview / Analytics / Fleet)"] -->|"+ Log Downtime / + Add Action"| DR["Slide-Over Quick Drawer"]
    D -->|"Sidebar: Data Entry (Admin/Maint)"| DE["Dedicated Tabbed Data Entry Matrix"]
    DR -->|"Optimistic Update + API Save"| ST["Client State Store"]
    DE -->|"Debounced Auto-Save (500ms) / Explicit Save"| ST
    ST -->|"Postgres Write"| DB["Supabase DB"]
    DB -->|"Realtime Broadcast (<1s)"| ALL["All Connected Browsers Update Live"]
```

1. **Quick Slide-Over Drawers** (for fast daily floor logging):
   - Operators/Engineers viewing **Overview** click `+ Log Downtime` (lime CTA pill) → a 420px glassmorphic right drawer slides out with `Date`, `Reason`, `Category` (searchable + `+ New Category` for Admin), and `Breakdown Hours`. Saving immediately recalculates KPIs, Pareto bars, and Key Takeaways.
2. **Dedicated `Data Entry` View** (for end-of-month bulk entry):
   - Accessible from the floating left icon rail (only rendered for `admin` and `maint`).
   - Organized into 4 clean tabs so only one focused dataset is on screen at a time:
     - **Monthly Matrix**: Spreadsheet-style editable cells (`Run hrs`, `Freq`, `BD hrs`, `PM %`, `Cost k€`) with live read-only `MTBF` and `MTTR` chips + YTD summary footer.
     - **Downtime Log & Causes**: Event log table paired side-by-side with the live auto-calculated `Downtime by Cause` breakdown.
     - **Action Focus & Plan**: Editable action rows with Owner & Status pill selectors.
     - **Machine Info & Targets** *(Admin only)*: Metadata fields, photo drag-and-drop uploader, and KPI targets.
3. **Live Sync Status Pill**:
   - Bottom-left/top-right status pill replaces V20's bottom `#nbar`: shows `● Live • Synced`, `● Saving…`, or `● Updated by <User>` when another PC pushes a change.

---

## 3. Data & State Flow

### 3.1 Client State & Optimistic Updates
- **Initial Hydration**: On login, the app fetches active `machines`, `downtime_categories`, and the selected machine's `monthly_metrics`, `downtime_events`, and `action_plans`.
- **Machine Switching**: Switching machines in the quick switcher or Fleet view fetches (or reads from SWR/TanStack Query cache) in `<150ms`.
- **Realtime Subscriptions**:
  - Subscribes to Postgres Changes on `machines`, `machine_monthly_metrics`, `downtime_events`, `action_plans`, `downtime_categories`, and `profiles` (for session role/deletion checks).
  - On incoming `INSERT` / `UPDATE` / `DELETE`, invalidates or patches the local query cache and flashes a subtle toast (`"Updated by MD AHSANUL HAQUE — Blister Machine 1"`).

### 3.2 Conflict Resolution & Audit Diffing
- Every machine mutation compares previous vs. new state (mirroring V20's `diffS` / `setDiff` logic) on the server before writing a structured row into `audit_logs` (`actor_login_id`, `action`, `machine_id`, `changes` JSONB array).
- Concurrent edits on different machines never collide; concurrent edits on different downtime events or action rows are row-isolated in Postgres (unlike V20's monolithic JSON blob overwrite).

---

## 4. Authentication & Legacy Password Upgrade Flow

V20 identifies users by short **User IDs** (`admin`, `14395`, `25555`, `test1`) rather than email addresses, storing `sha256("mdash|" + lower(id) + "|" + pw)`.

To preserve every user's existing ID and password seamlessly:
1. Each user in `auth.users` uses a synthetic internal email `<login_id>@maint.local` (never shown in UI).
2. `public.profiles` stores `login_id` (unique, lowercase), `full_name`, `role`, and `legacy_sha256_hash` (nullable).
3. **Login Flow (`POST /api/auth/login`)**:
   - Look up `profile` by `login_id`.
   - If `legacy_sha256_hash` is non-null: compute `sha256("mdash|" + login_id + "|" + password)` on the server.
     - If it matches: use Supabase Admin API (`auth.admin.updateUserById`) to set the user's real Supabase Auth password to the entered password, clear `legacy_sha256_hash = null`, and immediately sign them in via `signInWithPassword`!
   - If `legacy_sha256_hash` is null: authenticate directly with `supabase.auth.signInWithPassword`.
4. Result: All 10 existing users from `Data File 20.json` sign in with their exact same IDs and passwords on Day 1, and every account transparently upgrades to bcrypt-backed Supabase Auth JWTs.

---

## 5. Export & Reporting Engine

1. **High-DPI PNG Export**:
   - Provides two modes in a compact export menu:
     - **Bento Card Snapshot**: Captures the modern Overview/Analytics Bento canvas at 2x scale (`html-to-image` / `html2canvas`).
     - **Classic Management Report (900px)**: Renders a hidden/print-optimized single-page report matching V20's crisp 1-page layout for executive slides and WhatsApp/email sharing.
2. **Multi-Sheet Excel (`.xlsx`) Export (`GET /api/export/xlsx`)**:
   - Uses `exceljs` (or V20's deterministic XML structure) to build the exact workbook structure:
     - Sheet 1: `Summary` (frozen top 2 rows + first 2 columns, all 24 columns from V20's `SH`).
     - Sheets 2..N: One sheet per active machine (`Info`, `Targets`, `Monthly + YTD`, `Downtime Log`, `Downtime by Cause`, `Action Focus & Plan`).
3. **V20 JSON Snapshot (`GET /api/export/json` & `POST /api/import/json`)**:
   - Reconstructs `{ app: "maintenance-dashboard", v: 1, saved, S, C, U, uts, H }` for full backward-compatible backup or re-import.

---

## 6. Proposed Project Directory Structure

```text
├── app/
│   ├── (auth)/login/page.tsx
│   ├── (dashboard)/
│   │   ├── layout.tsx              # Floating Dark Icon Rail + Top Utility Bar
│   │   ├── page.tsx                # Overview Bento View
│   │   ├── analytics/page.tsx      # Trends & Pareto Analytics View
│   │   ├── data-entry/page.tsx     # Tabbed Monthly/Downtime/Action Editor
│   │   ├── fleet/page.tsx          # All Machines Bento Grid
│   │   ├── data-sheet/page.tsx     # Summary & Machine Tables + .xlsx Export
│   │   └── admin/page.tsx          # Roles, Users & Audit Log
│   └── api/                        # Next.js Route Handlers (see API_DESIGN.md)
├── components/
│   ├── bento/                      # HeroBanner, KpiCard, TrendChart, DonutTickCard
│   ├── drawers/                    # LogDowntimeDrawer, AddActionDrawer, EditTargetsDrawer
│   └── layout/                     # FloatingIconRail, RightUtilityRail, SyncBadge
├── lib/
│   ├── kpi-engine.ts               # Pure V20-parity math & status calculations
│   ├── supabase/                   # Client, Server, Admin Supabase clients
│   └── xlsx-builder.ts             # Multi-sheet Excel workbook generator
├── supabase/migrations/
│   └── 001_initial_schema.sql      # Postgres tables, views, triggers, RLS
└── docs/                           # SRS, SDS, UI/UX, DB, API, Migration docs
```
