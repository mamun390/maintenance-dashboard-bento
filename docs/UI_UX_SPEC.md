# UI/UX & Editorial Bento Design System Specification
**Project:** Maintenance Dashboard — Live Editorial Bento Platform (V21)  
**Design Inspiration:** "Admin Dashboard V15" (Modern Editorial Glassmorphic Bento UI)

---

## 1. Visual Design Tokens

### 1.1 Color Palette
| Token | Hex / Value | Usage |
|---|---|---|
| `--bg-canvas` | `#F4F5FA` | Primary page canvas with subtle pastel radial washes (`rgba(199,210,254,0.28)` violet & `rgba(209,250,229,0.22)` mint) |
| `--surface-card` | `rgba(255, 255, 255, 0.88)` | Standard Bento cards (`backdrop-filter: blur(12px)`, `1px solid rgba(15, 23, 42, 0.06)`) |
| `--surface-dark` | `#14112E` → `#1B1638` | Floating left icon rail, Hero equipment banner, Key Takeaways contrast card, active role card |
| `--accent-lime` | `#C7E84A` (hover `#D4F24E`) | High-priority CTAs (`+ Log Downtime`, `+ Add Machine`, `Save & Sync`) with `#14112E` text |
| `--accent-indigo` | `#6366F1` / `#7C74E4` | Primary trend lines, area gradient fills, active tabs |
| `--accent-teal` | `#5CB8A6` | Positive secondary series, Planned Work bar/arc |
| `--text-primary` | `#181826` | Headings, KPI figures, primary labels |
| `--text-muted` | `#6E7185` | Subtitles, axis labels, table headers, timestamps |
| `--status-ok` | `#16A34A` / bg `#DCFCE7` | `On Track` / `On Time` badges |
| `--status-warn` | `#D97706` / bg `#FEF3C7` | `Watch` / `Planned` badges |
| `--status-action` | `#DC2626` / bg `#FEE2E2` | `Action` / Emergency Work / High-downtime alert badges |

### 1.2 Typography & Elevation
- **Primary Sans**: `Plus Jakarta Sans` (fallback `Inter`, `system-ui`). All metrics use `font-variant-numeric: tabular-nums`.
- **Editorial Serif Accent**: `Instrument Serif` (italic) used selectively inside dark hero headlines (e.g., *"Blister Machine 1 is running **great**"* or *"Needs **attention**"*).
- **Radius & Shadows**:
  - Cards: `border-radius: 20px` (`rounded-2xl` / `rounded-3xl`)
  - Pills / Buttons: `9999px`
  - Ambient Shadow: `0 8px 30px rgba(20, 17, 46, 0.04)`
  - Motion: Subtle staggered card entrance + hover lift (`translateY(-3px)` / Framer Motion `whileHover={{ y: -4 }}`).

---

## 2. Persistent Navigation Shell

### 2.1 Floating Dark Icon Rail (Desktop Left)
- Width: `72px`, margin `16px`, `border-radius: 28px`, background `#14112E`.
- Top: Stylized `"M"` (Maintenance) monogram badge.
- Icon Stack (with right-pointing dark pill tooltips on hover; active route gets bright white circle `#FFFFFF` with `#14112E` icon):
  1. `LayoutDashboard` → **Overview** (All roles)
  2. `LineChart` → **Analytics** (All roles)
  3. `TableProperties` → **Data Entry** (`admin`, `maint` only)
  4. `Cpu` → **Fleet** (All roles)
  5. `FileSpreadsheet` → **Data Sheet** (`admin`, `maint`, `sup`)
  6. `ShieldCheck` → **Users & Audit** (`admin` only)
- Bottom Utility Icons: **Change Password** (`admin`, `maint`), **User Avatar + Role Badge**, **Sign Out**.
- **Mobile (< 768px)**: Collapses into a fixed bottom floating dark pill bar.

### 2.2 Top Header Bar
- Left: Page Title + Active Machine Selector dropdown pill (`1. Blister Machine 1 (Hoonga)`) + `● Live • Synced` pulse indicator.
- Right: Role-aware quick actions (`+ Log Downtime` lime pill, `Export PNG`, `Download .xlsx`).

---

## 3. Core Views Wireframes

### 3.1 Overview View (Default Bento Home)
```text
+----+-------------------------------------------------------+----------------------+
|    | [DARK HERO BANNER #14112E]                            | [RIGHT UTILITY RAIL] |
|    |  Badge: BLISTER M/C 1 - SLPBM001 | Criticality: High  |                      |
| M  |  "Blister Machine 1 is running *on track* (2026)"     | Quick Switcher       |
|    |  [Machine Photo]   [+ Log Downtime] [Export PNG]      |  ● Blister M/C 1     |
| () |-------------------------------------------------------|  ○ Blister M/C 2     |
| () | [OEE]  [MTBF]  [MTTR]  [Cost]  [Downtime]  [BDs]      |  ○ Blister M/C 3 ... |
| () |-------------------------------------------------------|----------------------|
| () | [Planned vs Emergency]  | [DARK: Key Takeaways]       | Recent Downtime Log  |
| () |  83% |||||||||||||||..  |  • Sealing + Forming = 54%  |  • 10/30 Punch 1.52h |
| () |  Planned 83% / Emerg 17%|  • MTTR & Cost status       |  • 10/29 Wheel 3.00h |
|    |-------------------------+-----------------------------|  • 10/18 Punch 3.17h |
|    | [Action Focus & Plan Card (Top Active Items)]         |  [View All / + Add]  |
+----+-------------------------------------------------------+----------------------+
```

### 3.2 Analytics View
- **Top Filter Row**: Period selector pills (`YTD`, `Q1`, `Q2`, `Q3`, `Q4`, `Active Months`) + target toggle.
- **Middle 2x2 Bento Grid**:
  1. **MTBF Trend (hrs)**: Smooth indigo curve + vertical lavender gradient fill + dashed target line (`280 hrs`).
  2. **MTTR Trend (hrs)**: Smooth coral/amber curve + dashed target (`≤ 2 hrs`).
  3. **PM Adherence (%)**: Smooth teal curve + dashed target (`≥ 100%`).
  4. **Maintenance Cost (k€)**: Smooth violet curve + dashed target (`≤ 35 k€`).
- **Bottom 2-Column Row**:
  - Left: **Top Downtime Causes (Pareto)** with color-coded horizontal bars, hours, `% of total`, and `Cumulative %`.
  - Right: **Asset Metadata & OEE Breakdown** card.

### 3.3 Data Entry View (`admin` & `maint` only)
- Clean tabbed container inside a single wide Bento card (no side-by-side preview needed because live changes reflect instantly and a compact `"Preview Overview ↗"` pill switches back anytime):
  - **Tab 1 — Monthly Performance**: Clean 12-row table (`Jan`–`Dec`) + `YTD` footer. Editable inputs: `Run hrs`, `Freq (0=1)`, `BD hrs`, `PM %`, `Cost k€`. Auto-calculated live cells: `MTBF` (green) & `MTTR` (orange).
  - **Tab 2 — Downtime Log & Auto-Causes**: Split 65% / 35% — left table to add/edit/delete *(Admin)* breakdown rows (`Date`, `Reason`, `Category`, `B. Hour`); right panel showing live auto-summed **Downtime by Cause** + Admin `+ Add Category` button.
  - **Tab 3 — Action Focus & Plan**: Clean row list (`Issue`, `Action`, `Owner`, `Status` pills).
  - **Tab 4 — Machine Info & Targets** *(Admin only; read-only for Maintenance)*.

### 3.4 Fleet View
- 3-column / 4-column Bento grid of all 11 active machines:
  - Machine photo thumbnail (or clean SVG placeholder if no photo), Equipment Name, Asset ID, `OEE %`, `MTBF`, `Total Downtime`, and Status pill.
  - Clicking any card selects that machine and opens its Overview.
  - Admin sees `+ Add Machine` lime pill in header and `Delete` on added machines.

### 3.5 Users, Roles & Audit Log View (`admin` only)
- **Top Split (Master-Detail Role Matrix)**:
  - Left: Selectable Role cards (`Admin`, `Maintenance`, `Supervisor`, `Viewer`) — selected card highlights in `#14112E`.
  - Right: Permission capability checklist showing exact access level for the selected role.
- **Middle**: User Directory table (`User ID`, `Name`, `Role` dropdown, `Reset Password`, `Delete`) + `+ Create User` drawer.
- **Bottom**: Searchable **Audit Log Feed** with filters (`User`, `Action`, `Machine`, `Search`), expandable field-diff pills (`old → new`), and `Download CSV` button.

---

## 4. Slide-Over Quick Input Drawers

1. **`+ Log Downtime` Drawer** (420px wide, right-anchored):
   - Machine badge (locked to active machine)
   - Date picker (defaults to today)
   - Reason text input
   - Category select (14 base + custom causes; `+ Add Category` inline option for Admin)
   - Breakdown Hours numeric input
   - Footer: `Cancel` + `Save Entry` (lime CTA) → immediately inserts row, recalculates Pareto/KPIs, logs audit diff, and broadcasts via Realtime.
2. **`+ Add Action` Drawer**:
   - Issue / Item, Action description, Owner select, Status pill selector.
3. **`Edit Targets / Machine Info` Drawer** *(Admin only)*:
   - Grouped clean inputs for Targets (`MTBF`, `MTTR`, `PM %`, `Cost`, `OEE target`, `OEE manual`, `Planned Work %`) and Machine Info + Photo upload.
