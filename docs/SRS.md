# Software Requirements Specification (SRS)
**Project:** Maintenance Dashboard — Live Editorial Bento Platform (V21)  
**Version:** 1.0  
**Date:** 2026-12-07  
**Baseline Reference:** `Maintenance_Dashboard_V20.html` & `Data File 20.json`

---

## 1. Introduction

### 1.1 Purpose
This document defines the functional, non-functional, business-logic, and security requirements for upgrading the local single-file **Maintenance Dashboard Generator (V20)** into a **live, real-time, multi-user web application** using a **Modern Editorial Bento UI** design pattern.

### 1.2 Scope
The system enables pharmaceutical/packaging plant maintenance and production teams to:
- Track equipment reliability KPIs (**OEE**, **MTBF**, **MTTR**, **PM Adherence**, **Maintenance Cost**, **Downtime**, **Breakdowns**).
- Input monthly operational metrics, breakdown events, and corrective action plans cleanly without cluttering the executive display.
- Synchronize updates **live in real time** across multiple PCs and mobile devices without manual JSON file sharing.
- Enforce strict 4-tier Role-Based Access Control (**Admin**, **Maintenance**, **Supervisor**, **Viewer**).
- Export management-ready **PNG reports**, multi-sheet **Excel (`.xlsx`) workbooks**, **CSV audit logs**, and **V20-compatible JSON backups**.
- Migrate 100% of existing data from `Data File 20.json` (machines, base64 photos, custom causes, users, and audit history).

---

## 2. User Roles & Permission Matrix (RBAC)

Exact parity with V20's `PERM` model, upgraded from client-side checks to **server + database (RLS) enforcement**:

| Capability / Action | `admin` (Admin) | `maint` (Maintenance) | `sup` (Supervisor) | `view` (Viewer) |
|---|:---:|:---:|:---:|:---:|
| Sign in & change own password | Yes | Yes | No | No |
| View Overview, Analytics, Fleet Bento dashboards | Yes | Yes | Yes | Yes |
| Generate & download Dashboard PNG | Yes | Yes | Yes | No |
| View Data Sheet & download Excel (`.xlsx`) | Yes | Yes | Yes | No |
| Edit Monthly Data (`Run hrs`, `Freq`, `BD hrs`, `PM %`, `Cost`) | Yes | Yes | No | No |
| Add Downtime Log entries & Action Plan rows | Yes | Yes | No | No |
| Edit Action Plan rows & `OEE (manual)` / `Planned Work %` | Yes | Yes | No | No |
| Delete Downtime Log rows & Action Plan rows | Yes | No | No | No |
| Edit Machine Info (Title, Asset ID, Area, Photo, etc.) | Yes | No | No | No |
| Edit KPI Targets (`MTBF`, `MTTR`, `PM`, `Cost`, `OEE`) | Yes | No | No | No |
| Add / Soft-Delete Machines | Yes | No | No | No |
| Add / Delete Custom Downtime Categories | Yes | No | No | No |
| Manage User IDs, Roles & Password Resets | Yes | No | No | No |
| View Audit History & Download History CSV | Yes | No | No | No |
| Import / Export V20 JSON Snapshot | Yes | Export only | Export only | No |

---

## 3. Functional Requirements

### 3.1 Authentication & User Management (`FR-AUTH`)
- **FR-AUTH-01**: Users sign in using a **User ID** (case-insensitive, e.g., `admin`, `14395`, `25555`, `test1`) and **Password** (minimum 4 characters for legacy accounts, minimum 8 recommended for new accounts).
- **FR-AUTH-02**: Legacy V20 accounts imported from `Data File 20.json` (which store SHA-256 hashes of `mdash|<lowercase_id>|<password>`) **must authenticate seamlessly on first login** and automatically upgrade to Supabase Auth cryptographic hashing without forcing immediate password resets.
- **FR-AUTH-03**: Admins can create users (`^[a-z0-9_.-]{3,}$`), change roles, reset passwords, and delete users—while preventing self-deletion or demoting/deleting the last remaining `admin`.
- **FR-AUTH-04**: If an Admin removes or changes a user's role while signed in, the user's active session reflects the change immediately (or forces logout if deleted).

### 3.2 Machine Fleet Management (`FR-MACH`)
- **FR-MACH-01**: Support multi-machine datasets (11 active machines + 8 historical soft-deleted slots from `Data File 20.json`).
- **FR-MACH-02**: Each machine stores metadata (`title`, `subtitle`, `badge`, `equipment_name`, `asset_id`, `equipment_type`, `area_line`, `criticality`, `owner`, `year_label`, `footer_text`), optional machine photo (stored in object storage, max 560px optimized preview), and KPI targets (`tm`, `tr`, `tp`, `tc`, `to`, `oo`, `pw`).
- **FR-MACH-03**: Admins can add new machines (auto-numbering and templating defaults) and soft-delete added machines (`deleted_at` timestamp; core original machines protected unless explicitly unlocked by Admin).

### 3.3 Monthly Performance & KPI Calculation Engine (`FR-KPI`)
All calculations must match V20's exact formulas so existing reports remain consistent:
- **FR-KPI-01 (Effective Frequency `ef`)**:
  $$\text{ef}(\text{run}, \text{bh}, f) = \begin{cases} f & \text{if } f > 0 \\ 1 & \text{if } f = 0 \text{ and } (\text{run} > 0 \text{ or } \text{bh} > 0) \\ 0 & \text{otherwise} \end{cases}$$
- **FR-KPI-02 (Monthly & YTD MTBF / MTTR)**:
  - $\text{MTBF}_{\text{month}} = \text{run} / \text{ef}$ (rounded to 1 decimal in UI, 2 decimals in chart series)
  - $\text{MTTR}_{\text{month}} = \text{bh} / \text{ef}$ (rounded to 2 decimals)
  - $\text{MTBF}_{\text{YTD}} = \frac{\sum \text{run}}{\sum \text{ef}}$
  - $\text{MTTR}_{\text{YTD}} = \frac{\sum \text{bh}}{\sum \text{ef}}$
- **FR-KPI-03 (Active Month Filter)**: A month $i \in [1..12]$ is considered active if any of `run_hrs`, `breakdown_hrs`, `pm_pct`, `cost_keur`, or `freq` is non-zero. `Cost Avg` and `PM Avg` divide by the count $n$ of active months ($n \ge 1$).
- **FR-KPI-04 (OEE Formula)**:
  - If manual `oo` is set, use `oo`.
  - Otherwise auto-calculate:
    $$\text{OEE}_{\text{auto}} = \text{round}_2\left(\frac{\text{MTBF}_{\text{YTD}}}{\text{MTBF}_{\text{YTD}} + \text{MTTR}_{\text{YTD}}} \times 0.88 \times 0.98 \times 100\right)$$
- **FR-KPI-05 (Status Thresholds)**:
  - **Higher-is-better** (`OEE`, `MTBF`, `PM`): `On Track` if $v \ge t$; `Watch` if $v \ge 0.8 \cdot t$; else `Action`.
  - **Lower-is-better** (`MTTR`, `Cost`): `On Track` if $v \le t$; `Watch` if $v \le 1.25 \cdot t$; else `Action`.
  - **Total Downtime**: `On Track` if $\text{tot} = 0$; else `Action`.
  - **Breakdowns**: `On Track` if $\text{bd} \le 2n$; else `Watch`.
- **FR-KPI-06 (Planned vs. Emergency Work)**:
  - $\text{Emergency Work (\%)} = 100 - \text{Planned Work (\%)}$.

### 3.4 Downtime Log & Auto-Calculated Causes (`FR-DT`)
- **FR-DT-01**: Users with edit permission log individual downtime events (`date`, `reason`, `category`, `breakdown_hrs`).
- **FR-DT-02**: Downtime categories consist of 14 fixed `BASE` categories plus Admin-managed custom categories (`downtime_categories`).
- **FR-DT-03**: **Downtime by Cause** is always auto-calculated (never manually edited) by summing `breakdown_hrs` grouped by category, sorted descending by hours, with `% of Total` and `Cumulative %` (Pareto).
- **FR-DT-04**: Admins cannot delete a custom category if it is referenced by any active machine's downtime log.

### 3.5 Action Focus & Plan (`FR-ACT`)
- **FR-ACT-01**: Track corrective actions per machine with `Issue / Item`, `Action`, `Owner` (`Maintenance`, `Production`, `Procurement`, `Engineering`), and `Status` (`Ongoing`, `Planned`, `On Time`).

### 3.6 Live Bento Display & Frictionless Input (`FR-UX`)
- **FR-UX-01**: Default views (**Overview**, **Analytics**, **Fleet**) must render as a clean, read-only **Editorial Bento Grid** with zero permanent raw input clutter.
- **FR-UX-02**: Data input is provided via:
  1. **Quick Slide-Over Drawers** (`+ Log Downtime`, `+ Add Action`, `Edit Machine/Targets`) accessible directly from Overview/Analytics.
  2. **Dedicated `Data Entry` View** (spreadsheet-style 12-month matrix, downtime log manager, action manager) visible only to `admin` and `maint`.
- **FR-UX-03**: Any change saved by one user updates all other connected browsers **live within 1 second** via Realtime WebSockets, with an explicit live sync indicator (`Live • Synced`).

### 3.7 Exports, Reports & Audit History (`FR-EXP`)
- **FR-EXP-01**: **PNG Export**: One-click high-DPI PNG generation of the active machine dashboard (supports both Bento Snapshot and A4/900px Management Report layout).
- **FR-EXP-02**: **Excel (`.xlsx`) Export**: Generates a multi-sheet `.xlsx` workbook containing a `Summary` sheet (all active machines, frozen panes) plus one sheet per active machine (Info, Targets, Monthly + YTD, Downtime Log, Downtime by Cause, Action Plan).
- **FR-EXP-03**: **Audit History**: Every login, logout, failed login, machine add/delete, category add/delete, user change, and field-level diff (`old -> new`) is recorded in `audit_logs` and filterable by User, Action, Machine, and Search Query, with UTF-8 BOM CSV export.
- **FR-EXP-04**: **V20 JSON Compatibility**: Admins can import a V20 `.json` file (`Data File 20.json`) or export a full V20-compatible `.json` snapshot for offline backup.

---

## 4. Non-Functional Requirements

- **NFR-01 (Real-Time Sync)**: Database mutations propagate to connected clients in $< 1\text{s}$ under normal network conditions.
- **NFR-02 (Security)**: All API routes and database tables enforce server-side authentication and Postgres Row-Level Security (RLS). No sensitive hashes or admin-only audit logs are exposed to `view` or `sup` roles.
- **NFR-03 (Performance)**: Initial Overview load $< 1.5\text{s}$; switching between the 11+ machines $< 150\text{ms}$ via client caching + optimistic updates.
- **NFR-04 (Responsiveness)**: Adapts cleanly across Desktop (`1440px+` Bento grid + right rail), Laptop (`1024px–1280px`), and Mobile (`< 768px`, bottom nav replacing floating side rail).
- **NFR-05 (Data Integrity)**: Numeric metrics stored as exact `numeric` types in Postgres (no floating-point drift on hours or costs).
