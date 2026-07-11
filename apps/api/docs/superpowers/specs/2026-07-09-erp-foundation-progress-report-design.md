# ERP Foundation Progress Report + Inventory Phase-2 Planning — Design

## Status
Approved by user 2026-07-09. Proceeding to implementation plan.

## Context

User (project lead, backend) needs a report document to show to their manager
("atasan"). Frontend is built in parallel by Reffy. Scope:

1. Progress report: what's been done in the "Foundation" phase (BE, production
   grade), how long it took, and the dev workflow (design → build → test →
   manual test).
2. Forward-looking plan for the next module, "Inventory" — specifically the
   part not yet built: stock quantity tracking. Includes a short PRD and a
   timeline estimate.
3. Output as a single PDF file.

This is a reporting/planning deliverable, not a backend implementation task.
No code under `api/src/modules/**` is written as part of this spec. The
Inventory Phase-2 PRD section below is intentionally high-level (goals, scope,
model sketch, endpoint list) — it is **not** an implementation-ready design.
When Stock Ledger + Movement work actually starts, it needs its own
brainstorming session that loads `docs/conventions/sop-design-rules.md` and
the `backend-*` skills per the project's Backend SOP, with a full SOP
Compliance section. This doc does not attempt to satisfy that gate.

## Research findings (from repo, 2026-07-09)

- Git history range: `2026-06-13` (Hono foundation + Paseto auth) →
  `2026-07-09` (latest fixes), pulled from `dev` after user's merge.
- `prisma/schema.prisma` has no `Stock`/`StockMovement`/`StockBalance` models.
  Current "Inventory" module (`src/modules/application/inventory/{rm,fg}`) is
  master-data CRUD + CSV import/export + sheet-sync only — no quantity
  tracking exists yet.
- 84 `*.test.ts` files under `src/` — `bun test` is the testing baseline.
- 1 Postman collection in-repo, kept in sync per module (see commit
  `dd34285`, "outlet: module contract + postman + warehouse contract sync")
  — this is the manual-testing artifact.
- 34 design specs exist under `docs/superpowers/specs/`, one per module/
  feature, confirming the actual workflow: brainstorm → spec → plan →
  implement → `bun test` → manual test via Postman.

## Decisions (from brainstorming Q&A)

| Question | Decision |
|---|---|
| Inventory phase-2 scope | Stock Ledger + Movement (stock-in/out, transfer, adjustment/opname, movement history). Batch/expiry and reorder-alert are out of scope, deferred to phase 3+. |
| FE (Reffy) detail level | One short paragraph, no per-screen breakdown — report author only has BE visibility. |
| Report time range | 2026-06-13 → 2026-07-09, taken directly from git history. No pre-commit planning time added. |
| Report visual format | Table (Modul \| Fitur \| Status \| Effort) per phase. No gantt chart. |
| PRD depth | High-level only: goals, in/out scope, model sketch, endpoint list, timeline. Full technical spec deferred to a separate design cycle before implementation. |
| Inventory phase-2 timeline | Self-estimated from comparable completed modules, not an externally imposed deadline. |

## Document structure

1. **Cover** — title, date, recipient (manager)
2. **Ringkasan Eksekutif** — 1 paragraph, overall status
3. **Modul Foundation yang Selesai** — table by phase, with effort
4. **Development Workflow** — brainstorm → spec → plan → implement (backend-*
   skills) → `bun test` → manual test (Postman)
5. **Rencana Lanjutan: Inventory Phase 2** — PRD + timeline
6. **Penutup / next steps**

### Section 3 content — module table (grouped by delivery phase)

| Fase | Modul | Fitur Utama | Rentang | Estimasi Effort |
|---|---|---|---|---|
| Infra & Auth | Hono foundation, Auth (Paseto) | Server setup, token-based auth | 06-13 | ~1 hari |
| RBAC & User Foundation | Division/Position/Permission (slug-immutable), User/Account (incl. admin reset password), Activity Log, Master data (Unit, FG/RM Category, Size, Exchange Rate), Me self-service + S3 upload | Role/permission engine, audit trail, master reference data | 06-16 → 06-19 | ~4 hari |
| Warehouse & Outlet | CRUD, soft-delete exclusion, outlet-warehouse link | Lokasi fisik & struktur gudang/outlet | 07-07 → 07-08 | ~2 hari |
| Supplier (+ Fragrance) | CRUD, CSV import/export, sheet-sync, supplier-code alignment | Data supplier & fragrance lifecycle penuh | 06-27 → 07-04 | ~1.5 minggu |
| Inventory RM/FG | CRUD, CSV import/export, sheet-sync redesign, import-session ownership binding | Data raw material & finish good lifecycle penuh | 06-25 → 07-09 | ~2 minggu |
| **Total** | | | **06-13 → 07-09** | **~3.5–4 minggu (27 hari kalender)** |

Note (avoid reader confusion): per-module effort ≠ sum-of-days. Total row uses
full calendar span (06-13 → 07-09); per-module rows use each module's own git
activity window, and windows overlap/have gaps (e.g. some modules paused while
others were worked on). Report text states this explicitly.

FE paragraph (section 3, appended): satu paragraf singkat, kerja paralel oleh
Reffy mengikuti tiap modul BE di atas — tanpa breakdown per layar.

### Section 4 content — workflow narrative

Evidence-based, drawn from actual repo artifacts (not idealized):
brainstorming → written design spec (`docs/superpowers/specs/`, 34 files to
date) → implementation plan → build using `backend-*` skill set (schema/DTO,
service, controller/routes, type-safety, import-pipeline/export-csv where
relevant) → automated test (`bun test`, 84 test files) → manual/contract test
via Postman collection kept in sync per module.

### Section 5 content — Inventory Phase 2 PRD (high-level)

- **Goal**: real-time stock quantity visibility per warehouse/outlet for RM
  and FG.
- **In scope**: stock balance query, stock-in, stock-out, transfer between
  warehouse/outlet, adjustment (opname), movement history/audit.
- **Out of scope (deferred)**: batch/lot + expiry (FIFO/FEFO), low-stock
  alert/reorder point — both depend on the ledger existing first.
- **Model sketch** (illustrative, not final): `StockBalance` (current qty per
  item × location), `StockMovement` (IN / OUT / TRANSFER / ADJUSTMENT, with
  reference to RM/FG and actor), referencing existing `RawMaterial` /
  `FinishGood` / `Warehouse` / `Outlet`.
- **Endpoint sketch**: get stock balance (by item/location), post movement,
  transfer, adjustment/opname, movement history.
- **Timeline estimate**: ~2–2.5 minggu, benchmarked against RM/FG import
  (~1.5–2 minggu for comparable model+business-rule complexity); ledger adds
  more state-transition rules so estimated slightly higher.

## Output artifact

- Single PDF, Bahasa Indonesia, formal tone, addressed to "Atasan".
- Build path: write content as a styled HTML file (print CSS), convert via
  installed `Google Chrome.app` in headless mode
  (`--headless --print-to-pdf`). No new project dependency — one-off shell
  step, not part of the app's runtime or `package.json`.
- Final file delivered to user; not committed to the repo (it's a one-off
  report artifact, not project source).

## Open items for implementation plan

- Exact output file name/location (default: scratchpad or a path the user
  specifies — confirm at plan time).
- Confirm Chrome headless print produces acceptable table/page-break
  rendering; adjust CSS `@media print` rules if tables split awkwardly.
