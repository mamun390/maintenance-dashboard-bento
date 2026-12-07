# Maintenance Dashboard — Live Editorial Bento Platform (V21+)

A real-time, role-based industrial equipment maintenance & OEE analytics platform evolved from `Maintenance_Dashboard_V20.html` and `Data File 20.json`. It combines a **Modern Editorial Glassmorphic Bento UI** (inspired by modern SaaS dashboards) with **frictionless maintenance data entry**, **live multi-user Postgres/Realtime sync**, and **zero-loss migration** of existing V20 machine data, photos, users, and audit logs.

---

## Documentation Index

| Document | Path | Purpose |
|---|---|---|
| **Software Requirements Specification (SRS)** | [docs/SRS.md](docs/SRS.md) | Functional & non-functional requirements, RBAC permission matrix, exact KPI/OEE formulas, and acceptance criteria. |
| **Software Design Specification (SDS)** | [docs/SDS.md](docs/SDS.md) | System architecture, Input-vs-Display UX resolution, real-time sync flow, state model, security, and export engines. |
| **UI/UX & Bento Design System** | [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md) | Visual design tokens, floating icon rail, 5 core Bento views, 3 input workflows, and responsive layouts. |
| **Database Schema (Documentation)** | [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | Entity-Relationship diagram, table definitions, SQL views, RLS policies, and indexing strategy. |
| **Database Schema (SQL Migration)** | [supabase/migrations/001_initial_schema.sql](supabase/migrations/001_initial_schema.sql) | Production-ready PostgreSQL / Supabase DDL, `private` RLS helpers, triggers, views, and Realtime publication. |
| **API Design Specification** | [docs/API_DESIGN.md](docs/API_DESIGN.md) | REST endpoints, request/response contracts, Realtime WebSocket channels, and error standards. |
| **OpenAPI 3.1 Specification** | [docs/openapi.yaml](docs/openapi.yaml) | Machine-readable OpenAPI schema for all backend routes. |
| **V20 → Live Migration Plan** | [docs/MIGRATION_PLAN.md](docs/MIGRATION_PLAN.md) | Exact field-by-field mapping from `Data File 20.json`, image extraction, and seamless SHA-256 password migration. |

---

## Target Technology Stack

- **Frontend**: Next.js (App Router, TypeScript), Tailwind CSS, Framer Motion, Lucide React
- **Backend / Database / Realtime / Storage**: Supabase (PostgreSQL, Row-Level Security, Realtime WebSockets, Storage for machine photos)
- **Hosting**: Vercel (Edge/Node Route Handlers + CI/CD)
- **Exports**: Client/Server `.xlsx` multi-sheet workbook generator, high-DPI PNG report capture, CSV audit export, and V20-compatible JSON snapshot export/import

---

## Legacy Files Preserved in Workspace

- `Maintenance_Dashboard_V20.html` — Original single-file Maintenance Dashboard Generator (source of truth for formulas and RBAC behavior).
- `Data File 20.json` — Production dataset (19 machine slots / 11 active, 6 custom downtime categories, 10 user accounts, 215 audit history entries).
