# API Design Specification
**Base URL:** `/api` (Next.js App Router Route Handlers)  
**Auth Mechanism:** Supabase Auth HTTP-only Session Cookies / Bearer JWT  
**Content-Type:** `application/json` (except binary exports `.xlsx`, `.csv`, `multipart/form-data`)

---

## 1. Conventions & Error Format

All JSON errors follow a uniform envelope:
```json
{
  "error": {
    "code": "FORBIDDEN_ROLE",
    "message": "Only Admin can modify locked machine targets.",
    "details": null
  }
}
```
Standard HTTP status codes: `200 OK`, `201 Created`, `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `409 Conflict`, `500 Internal Server Error`.

---

## 2. Authentication & Session Endpoints

| Method | Path | Roles | Description |
|---|---|---|---|
| `POST` | `/api/auth/login` | Public | Signs in with `{ loginId, password }`. Transparently verifies & upgrades legacy V20 `sha256` passwords on first login. Logs `Login` or `Login failed` to `audit_logs`. |
| `POST` | `/api/auth/logout` | Authenticated | Logs `Logout` event and revokes Supabase session cookies. |
| `GET` | `/api/auth/me` | Authenticated | Returns `{ id, loginId, fullName, role }` for the active user. |
| `POST` | `/api/auth/password` | `admin`, `maint` | Changes caller's own password after verifying `currentPassword`. |

### `POST /api/auth/login` Request & Response
```json
// Request
{ "loginId": "14395", "password": "••••••" }

// 200 Response
{
  "user": {
    "id": "uuid",
    "loginId": "14395",
    "fullName": "MD AHSANUL HAQUE",
    "role": "admin"
  },
  "migratedFromLegacyHash": true
}
```

---

## 3. Machines & Fleet Endpoints

| Method | Path | Roles | Description |
|---|---|---|---|
| `GET` | `/api/machines` | All | Lists all active machines (`deleted_at is null`) joined with `v_machine_ytd_summary` KPIs + signed/public `photoUrl`. |
| `POST` | `/api/machines` | `admin` | Creates a new machine + seeds 12 empty monthly rows for `yearLabel`. Logs `Machine added`. |
| `GET` | `/api/machines/[id]` | All | Full machine payload: metadata, targets, 12 monthly rows, downtime events, auto-calculated cause Pareto, and action plans. |
| `PATCH` | `/api/machines/[id]` | `admin`, `maint` | Updates machine fields (`maint` restricted to `oeeManual` & `plannedWorkPct`; `admin` can update all fields). Logs field-level diff to `audit_logs`. |
| `DELETE` | `/api/machines/[id]` | `admin` | Soft-deletes added machine (`is_added = true`), clears operational rows, sets `deleted_at = now()`, logs `Machine deleted`. |
| `POST` | `/api/machines/[id]/photo` | `admin` | Accepts `multipart/form-data` (`file`), uploads compressed JPEG/PNG to Supabase Storage `machine-photos`, updates `photo_path`. |

---

## 4. Live Data Entry Endpoints (Monthly, Downtime, Actions)

| Method | Path | Roles | Description |
|---|---|---|---|
| `PUT` | `/api/machines/[id]/monthly` | `admin`, `maint` | Upserts 1 to 12 monthly metric rows (`year`, `month`, `runHrs`, `breakdownHrs`, `freq`, `pmPct`, `costKeur`). Logs field-level diff (`"Jan Run hrs: 468 → 480"`). |
| `POST` | `/api/machines/[id]/downtime` | `admin`, `maint` | Adds a single downtime event `{ eventDate, reason, categoryId, breakdownHrs }`. Used by the `+ Log Downtime` slide-over drawer & Data Entry tab. |
| `PATCH` | `/api/downtime/[eventId]` | `admin`, `maint` | Edits an existing downtime event row and records diff. |
| `DELETE` | `/api/downtime/[eventId]` | `admin` | Deletes a downtime event row (restricted to `admin`). |
| `POST` | `/api/machines/[id]/actions` | `admin`, `maint` | Adds an Action Focus & Plan row `{ issueItem, actionText, owner, status }`. |
| `PATCH` | `/api/actions/[actionId]` | `admin`, `maint` | Updates an action row (e.g., status change `Ongoing → On Time`). |
| `DELETE` | `/api/actions/[actionId]` | `admin` | Deletes an action row (`admin` only). |

---

## 5. Downtime Categories Endpoints

| Method | Path | Roles | Description |
|---|---|---|---|
| `GET` | `/api/categories` | All | Lists all active categories (`14` base + custom) ordered by `is_base desc, sort_order, name`. |
| `POST` | `/api/categories` | `admin` | Adds a custom downtime category (1–40 chars, case-insensitive uniqueness). Logs `Category added`. |
| `DELETE` | `/api/categories/[id]` | `admin` | Soft-deletes a custom category **only if** `is_base = false` and 0 active `downtime_events` reference it (returns `409 Conflict` with affected machine names otherwise). |

---

## 6. User Administration & Audit Endpoints (`admin` only)

| Method | Path | Roles | Description |
|---|---|---|---|
| `GET` | `/api/users` | `admin` | Lists all user profiles (`id`, `loginId`, `fullName`, `role`, `createdAt`). Never returns password hashes. |
| `POST` | `/api/users` | `admin` | Creates auth user + profile (`loginId`, `fullName`, `password`, `role`). |
| `PATCH` | `/api/users/[id]` | `admin` | Updates `role` or resets `password` (blocks demoting the last `admin`). |
| `DELETE` | `/api/users/[id]` | `admin` | Deletes user from `auth.users` & `profiles` (blocks self-delete and last `admin`). |
| `GET` | `/api/audit` | `admin` | Paginated, filterable activity log (`?user=&action=&machineId=&q=&limit=100&offset=0`). |
| `GET` | `/api/audit/csv` | `admin` | Downloads UTF-8 BOM CSV matching V20's `maintenance-history-YYYY-MM-DD.csv` format. |

---

## 7. Exports & V20 Snapshot Sync

| Method | Path | Roles | Description |
|---|---|---|---|
| `GET` | `/api/export/xlsx` | `admin`, `maint`, `sup` | Streams multi-sheet `.xlsx` (`Summary` + one sheet per active machine). |
| `GET` | `/api/export/json` | `admin`, `maint`, `sup` | Downloads V20-compatible JSON snapshot (`U` & `H` included only when caller is `admin`). |
| `POST` | `/api/import/json` | `admin` | Accepts a V20 `.json` payload, merges machines newer than DB timestamps, custom categories, users, and audit logs. |

---

## 8. Supabase Realtime WebSocket Channels

Client subscribes on dashboard mount to channel `maint-live-sync`:
- **Tables watched**: `machines`, `machine_monthly_metrics`, `downtime_events`, `action_plans`, `downtime_categories`, `profiles` (filtered to current `auth.uid()` for session revocation).
- **UI Reaction**:
  - `machines` / `machine_monthly_metrics` / `downtime_events` / `action_plans` → Optimistically refreshes the active machine query and Fleet summary, displaying `"● Live • Updated just now"`.
  - `profiles` (`DELETE` or `role` change on self) → Immediately updates RBAC permissions or signs out removed account.
