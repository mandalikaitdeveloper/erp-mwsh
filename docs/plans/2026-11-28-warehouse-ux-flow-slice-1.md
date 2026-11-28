# Plan: warehouse ux-flow, slice 1 (master and supply)

Date: 2026-11-28 · Branch: `feature/warehouse-ui-flow` (flow §2.0) · Tier: Full
Modules: [warehouse/ux-flow](../modules/warehouse/ux-flow/README.md) (also [supply](../modules/warehouse/supply/README.md); outlet module code, legacy docs `apps/api/docs/application/outlet/`)

## Change brief

- What: Daftar Gudang gets the operational columns, name sort, and supply and transfer counts (BR1,
  BR2, BR5). Detail Gudang keeps only "Hapus" in the header and edits each piece of data in one section
  of the tab Informasi, with a clearer form (BR3, BR4, BR6). "Dipasok dari" becomes read only (BR7).
  "Outlet yang Disuplai" becomes editable from Detail Gudang through a new endpoint (BR8–BR12).
- Scope change (user R5, during the build, 2026-11-28): the Outlet form stops editing its supplying Warehouses.
  "Tambah Outlet" picks one required "Gudang Pemasok Utama"; the Outlet shows its suppliers read only; "Jadikan utama"
  in the Detail Gudang dialog sets priority 1 (BR8 revised, BR23–BR25, AC30–AC33; tasks T23–T27).
- Why: the live walkthrough of 2026-11-28 (README → Problem and impact) and the user answers R1–R2.
- Docs: [ui.md](../modules/warehouse/ux-flow/ui.md) (Daftar Gudang, Detail Gudang header, tab
  Informasi, Dialog Ubah Data Gudang, tab Jaringan Pasokan, Dialog Ubah Outlet yang Disuplai),
  [api.md](../modules/warehouse/ux-flow/api.md) C1–C3, [flow.md](../modules/warehouse/ux-flow/flow.md)
  → Outlet supply save and Lock order, [data.md](../modules/warehouse/ux-flow/data.md).
- No schema change: the inspected model is `OutletWarehouse` (`apps/api/prisma/schema.prisma`, primary key
  `(outlet_id, warehouse_id)`, `priority`); `data.md` → Constraints explains why no index is added.
- Non-goals: slice 2 (BR13–BR22: Peran Gudang, "Perlu Tindakan Saya", stepper, tab Stock Opname) gets
  its own plan and PR after this one. No change of the transfer or opname server flow.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. Solo: one holder in every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-28), ui.md requirements written | ARC |
| ARC | Mikael Aditya N | T4–T6, T17–T18 | Start bundle approved; contract SHA with the shared gate green; records committed | BE, FE; after T17: QA |
| BE | Mikael Aditya N | T7–T11 | be tasks in the ledger, affected tests and API type check green, security evidence, CODE track review APPROVED, merged | ARC (records) |
| FE | Mikael Aditya N | T12–T16 | fe tasks in the ledger, affected tests and web type check green, security evidence, CODE track review APPROVED, merged | ARC (records) |
| QA | Mikael Aditya N | T19–T22 | CODE branch review APPROVED, QA report PASS (live QA in the Orca browser), sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/warehouse/ux-flow/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-28 (commit `7f816dd97`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR1–BR12 has an AC, rejecting rules have a negative AC, every ui.md element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Design commits `962817b88`, `715a1e89d`; DESIGN review APPROVED r2; next ARC | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/warehouse/warehouse.schema.ts`, `packages/shared/src/warehouse/warehouse.outlet-supply.schema.test.ts` (new), `packages/shared/src/warehouse/warehouse.supply-summary.schema.test.ts` (new) | `backend-endpoint`, `backend-testing` | H01, H06, H07 | One contract-lock commit, no migration (see N1). `cd packages/shared && bun test src/warehouse/warehouse.outlet-supply.schema.test.ts src/warehouse/warehouse.supply-summary.schema.test.ts` (fails first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist, every endpoint has a consumer (ui.md), every AC1–AC14 maps to a Verification | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in Execution Context; next BE and FE | T4, T5 |
| T7 | be | BE | endpoint | `apps/api/src/modules/application/warehouse/warehouse.service.ts`, `warehouse.controller.ts`, `apps/api/src/test/warehouse/warehouse.supply-summary.routes.test.ts` (new) | `backend-endpoint`, `backend-database`, `backend-testing` | H06, D09, S05, A04 | `bun run --cwd apps/api test src/test/warehouse/warehouse.supply-summary.routes.test.ts` (fails first): AC2 counts, AC3 no `active_transfer_count` without `warehouse:transfer:read`, a scoped reader sees partner counts, one query batch per page (N2); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/warehouse/outlet-supply/outlet-supply.{schema,service,controller,route}.ts` (new), `apps/api/src/modules/application/warehouse/warehouse.route.ts` (mount), `apps/api/src/test/warehouse/outlet-supply/outlet-supply.routes.test.ts` (new), `apps/api/src/test/warehouse/outlet-supply/outlet-supply.service.test.ts` (new) | `backend-endpoint`, `backend-auth`, `backend-database`, `backend-testing` | S01, S02, S05, D03, D12, D14, A02, A04 | `bun run --cwd apps/api test src/test/warehouse/outlet-supply/` (fails first): 401; 403 without `outlet:update` (AC13) and with `warehouse:read:<slug>` (AB1); 404 outside scope; 422 duplicate slug; 400 for a non-FG or trashed Warehouse, a missing Outlet, a last supplier (AC11), a twenty-first supplier (AC12); AC10 priorities after add and remove; AC14 cases (a) and (b) and AB4 as held-lock races with no deadlock (N3); the activity log row; `bun run --cwd apps/api typecheck` | T6 |
| T9 | be | BE | shared contract, service | `packages/shared/src/warehouse/warehouse.schema.ts`, `packages/shared/src/warehouse/warehouse.supply.schema.test.ts`, `apps/api/src/modules/application/warehouse/warehouse.service.ts`, `apps/api/src/test/warehouse/warehouse.supply.routes.test.ts`, `apps/api/src/test/warehouse/warehouse.supply.service.test.ts`, `apps/api/src/test/warehouse/warehouse.supply.activity.test.ts` | `backend-endpoint`, `backend-testing` | H06, L246, L216 | Runs on `feature/warehouse-ui-flow` after the be and fe merges (N4). Each test of the removed field moves to `supplies_to_warehouse_slugs` with the same assertion; AC9: a request with `supplied_from_warehouse_slugs` answers 200 and changes no relation (fails first). `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test src/test/warehouse/`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T8, T14 |
| T23 | contract | ARC | shared contract | `packages/shared/src/outlet/outlet.schema.ts`, `packages/shared/src/outlet/outlet.schema.test.ts` (new or extended), `packages/shared/src/warehouse/warehouse.schema.ts`, `packages/shared/src/warehouse/warehouse.outlet-supply.schema.test.ts`, `packages/shared/src/inventory/request-number-boundaries.test.ts` | `backend-endpoint`, `backend-testing` | H01, H06, H07 | Additive lock (N7): `cd packages/shared && bun test src/outlet src/warehouse/warehouse.outlet-supply.schema.test.ts` (fails first); `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (heap 8 GB) | T9 |
| T24 | be | BE | endpoint | `apps/api/src/modules/application/outlet/outlet.service.ts`, `outlet.route.ts`, `outlet.schema.ts`, `apps/api/src/test/outlet/` (`outlet.routes.test.ts`, `outlet.service.test.ts`, `outlet.schema.test.ts`), `apps/api/src/test/warehouse/warehouse.service.test.ts`, `apps/api/src/test/warehouse/warehouse.supply.service.test.ts` | `backend-endpoint`, `backend-testing` | H06, S01, S02, D03 | `bun run --cwd apps/api test src/test/outlet/` (fails first): AC30 create with `primary_warehouse_slug` (priority 1; 400 RM, trashed, missing; 422 none), AC31 update keeps the rows and strips `supply_warehouse_slugs`; every existing supply test of the Outlet update moves to the create path or to Detail Gudang with the same rule; `bun run --cwd apps/api test src/test/warehouse/`; API typecheck (heap) | T23 |
| T25 | be | BE | service | `apps/api/src/modules/application/warehouse/outlet-supply/outlet-supply.service.ts`, `apps/api/src/test/warehouse/outlet-supply/` | `backend-endpoint`, `backend-database`, `backend-testing` | D12, D14, H06 | `bun run --cwd apps/api test src/test/warehouse/outlet-supply/` (fails first): AC33 "Jadikan utama" order, AC33 422 when not in `outlet_slugs`, AC14 (a) with an Outlet update holding the lock; API typecheck (heap) | T23 |
| T26 | fe | FE | form, ui | `apps/web/src/features/outlet/components/outlet-form-dialog.tsx`, `apps/web/src/features/outlet/components/detail.tsx`, `apps/web/src/features/outlet/components/supply-warehouse-picker.tsx` (remove when unused), `apps/web/src/features/outlet/outlet.schema.ts`, `apps/web/src/test/outlet/` | `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-F04, DS-O02, FS01, FA02 | `bun run --cwd apps/web test:ui src/test/outlet` and `test:logic src/test/outlet` (fail first): AC30 one required select on Tambah, AC31 no supplier field on Ubah, AC32 read-only list with links (text without `warehouse:read`) and the muted line, in the detail and in the Ubah dialog; `bun run --cwd apps/web typecheck` | T23 |
| T27 | fe | FE | form, ui | `apps/web/src/features/warehouse/outlet-supply/components/outlet-supply-dialog.tsx`, `apps/web/src/test/warehouse/outlet-supply/` | `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-B01, DS-W01, FS01 | `bun run --cwd apps/web test:ui src/test/warehouse/outlet-supply/` (fails first): AC33 "Jadikan utama" sends `primary_outlet_slugs`, hidden at priority 1; the new helper text; `bun run --cwd apps/web typecheck`; L230 check of the dialog rows | T23 |
| T28 | be | BE | shared contract | `packages/shared/src/outlet/outlet.schema.ts` (drop `supply_warehouse_slugs` from the create request), its tests | `backend-endpoint` | H06, L246, L216 | Runs after T24 and T26 merge (N8): `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (heap); `bun run --cwd apps/api test src/test/outlet/` | T24, T26 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; evidence file `docs/reviews/2026-11-28-warehouse-ux-flow-slice-1-be-security.md` (re-review for T24, T25, T28); ledger row `self-review BE` | T7, T8, T24, T25, T28 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | CODE track review APPROVED (codex gpt-6-luna medium); merged into `feature/warehouse-ui-flow`; next ARC | T10 |
| T12 | fe | FE | ui, route | `apps/web/src/features/warehouse/components/index.tsx`, `components/table/columns.tsx`, `components/table/row-actions.tsx`, `apps/web/src/features/warehouse/use.warehouse.ts`, `apps/web/src/app/(application)/warehouse/index.tsx`, `apps/web/src/test/warehouse/components/warehouse-list.test.tsx` (new or extended), `apps/web/src/test/warehouse/use.warehouse.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-route`, `frontend-testing` | DS-G02, DS-G03, DS-G04, DS-G06, FD04 | `bun run --cwd apps/web test:ui src/test/warehouse/components/warehouse-list.test.tsx` (fails first): AC1 order and hidden columns (N5), AC2 rendered counts, AC3 no Transfer aktif column, AC6 row menu without "Ubah Gudang"; `bun run --cwd apps/web test:logic src/test/warehouse/use.warehouse.test.tsx` (default sort name asc); `bun run --cwd apps/web typecheck` | T6 |
| T13 | fe | FE | ui, form | `apps/web/src/features/warehouse/components/detail.tsx`, `components/detail-header.tsx`, `components/warehouse-info-section.tsx`, `components/warehouse-form-dialog.tsx`, `apps/web/src/test/warehouse/components/` (detail header, info section, form dialog tests) | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-F04, DS-O01, DS-O02, DS-B01, DS-W01, FS01 | `bun run --cwd apps/web test:ui src/test/warehouse/components/` (fails first): AC4 header without "Ubah", "Toleransi SO" without link, one "Ubah" per Informasi section; AC5 no "Ubah" for a reader; AC7 empty address and coordinates show no sample value, Tipe as checkboxes, Peran Stok as radios with the effect line; `bun run --cwd apps/web typecheck` | T6 |
| T14 | fe | FE | api-client, form, ui | `apps/web/src/features/warehouse/outlet-supply/outlet-supply.service.ts`, `outlet-supply.queries.ts`, `use.outlet-supply.ts`, `components/outlet-supply-dialog.tsx` (all new), `apps/web/src/features/warehouse/components/warehouse-network-section.tsx`, `components/warehouse-supply-dialog.tsx`, `apps/web/src/features/warehouse/warehouse.schema.ts`, `apps/web/src/features/warehouse/use.warehouse.ts`, `apps/web/src/test/warehouse/outlet-supply/` (new: service, hook, dialog tests), `apps/web/src/test/warehouse/components/warehouse-network-section.test.tsx`, `apps/web/src/test/warehouse/warehouse.schema.test.ts` | `frontend-api-client`, `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FA02, FQ02, FS01, FT02, DS-O02, DS-M01 | `bun run --cwd apps/web test:logic src/test/warehouse/outlet-supply/outlet-supply.service.test.ts src/test/warehouse/outlet-supply/use.outlet-supply.test.tsx` (fails first, exact `apiFetch` call list); `bun run --cwd apps/web test:ui src/test/warehouse/outlet-supply/ src/test/warehouse/components/warehouse-network-section.test.tsx`: AC8 no "Ubah" on "Dipasok dari" and the muted line, AC10 dialog sends `outlet_slugs`, AC11 400 at the field, AC12 no "Ubah" for an RM Warehouse, AC13 hidden without `outlet:update`; the form no longer sends `supplied_from_warehouse_slugs`; `bun run --cwd apps/web typecheck`; `bun run check:parity` (warnings only); each ui.md `Elements` row of these screens and each permission matrix line checked against the components (L230) | T6 |
| T15 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; evidence file `docs/reviews/2026-11-28-warehouse-ux-flow-slice-1-fe-security.md` (re-review for T26, T27); ledger row `self-review FE` | T12, T13, T14, T26, T27 |
| T16 | fe | FE | hand-off | – | none (hand-off) | – | CODE track review APPROVED (codex gpt-6-luna medium); merged into `feature/warehouse-ui-flow`; next ARC | T15 |
| T17 | docs | ARC | docs | `docs/modules/warehouse/ux-flow/`, `docs/product-context.md` (Dipasok dari line: the Outlet supply is edited in Detail Gudang) (BR1–BR12, BR23–BR25, AC1–AC14, AC30–AC33 `implemented`), `docs/modules/warehouse/supply/README.md` and `ui.md` (BR3 change, "Dipasok dari" read only), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (new endpoint; field removed) | `module-documentation` | – | links resolve; slice 1 statuses `implemented`, slice 2 stays `planned`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T9, T11, T16, T28 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA | T17 |
| T19 | qa | QA | black box | `docs/qa/2026-11-28-warehouse-ux-flow-slice-1.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC14 and AC30–AC33 with negative, boundary, and permission cases; live QA in the Orca browser split pane on the local `flamboyan_whui` database; every row PASS | T18 |
| T20 | qa | QA | white box | same file → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR12 and BR23–BR25 with `path:line` and its test; both evidence files PASS; CODE branch review APPROVED | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round APPROVED | T19, T20 |
| T22 | qa | QA | hand-off | same file → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop | T21 |

Notes (decisions a skill template cannot show):

- N1 (T4): additive only (L212). `ResponseWarehouseSchema` gains an optional `supply_summary` object
  (`supplied_from_count`, `supplies_to_count`, `outlet_count`, optional `active_transfer_count`; integers ≥ 0).
  New `RequestWarehouseOutletSupplySchema` (`outlet_slugs`: 0–500 trimmed slugs, no duplicate, message
  "Outlet tidak boleh duplikat") and its DTO type. `UpdateWarehouseSchema` keeps
  `supplied_from_warehouse_slugs` until T9 (L246: both tracks consume it today).
- N2 (T7): present code `apps/api/src/modules/application/warehouse/warehouse.service.ts` list → add one
  `groupBy` per source (`warehouse_supplies` by supplier, by receiver; `outlet_warehouses` by warehouse with a
  not-deleted Outlet; `stock_transfers` by source and by destination with status not in `COMPLETED`,
  `CANCELLED`) for the ids of the page, then map. The controller passes whether the actor holds
  `warehouse:transfer:read` (or is a system position); without it the transfer queries do not run.
- N3 (T8): lock order of `flow.md` → Lock order: Warehouse `FOR SHARE`, then the touched Outlet rows
  `FOR UPDATE` in sorted id order (one statement), then read the rows of those Outlets, then rewrite each
  touched Outlet (`deleteMany` + `createMany`, priority = position + 1, old order = priority, Warehouse
  name, slug). The service writes `outlet_warehouses` with its own queries; it imports nothing from
  `modules/application/outlet/` (A02, archunit S1). Held-lock tests hold the Outlet row lock in a separate
  transaction to force the order.
- N4 (T9): T9 runs after the O7 merge of both tracks, on the feature branch, as a fix dispatch to the be
  owner. T14 removes every web use of `supplied_from_warehouse_slugs` first, so the shared removal
  type-checks in both apps.
- N5 (T12): `DataTable` takes the default visibility from `externalState.columnVisibility` as the initial
  local-storage value (`apps/web/src/components/ui/table/data.tsx:146-150`). Pass
  `{ address: false, created_at: false, updated_at: false }`; no change to the shared table component. A
  saved setting keeps its choice (ui.md).
- N6 (T14): the Outlet options read goes through `outlet-supply.service.ts` (`GET /api/app/outlet?take=500`);
  no import of `features/outlet/*.service.ts` (no cross-feature service import). The button needs
  `warehouse:read`, `warehouse:update`, and `outlet:update` (`hasAll`), and the options need `outlet:read`.

- N7 (T23): additive first (L212, L246). `RequestOutletSchema` gains `primary_warehouse_slug` (trimmed slug); during the
  migration window the create accepts either field, and exactly one of them is required (refine). Add
  `UpdateOutletSchema` = `RequestOutletSchema` without `primary_warehouse_slug` and without `supply_warehouse_slugs`,
  `.partial()`; the update route (`apps/api/src/modules/application/outlet/outlet.route.ts:54`, today
  `RequestOutletSchema.partial()`) switches to it in T24. `RequestWarehouseOutletSupplySchema` gains optional
  `primary_outlet_slugs` (no duplicate; each in `outlet_slugs`, refine, 422 "Outlet utama harus termasuk outlet yang dipilih").
- N8 (T28): after T24 and T26 merge, drop `supply_warehouse_slugs` from `RequestOutletSchema` and the either-or refine; then
  `primary_warehouse_slug` is required. Fix `packages/shared/src/inventory/request-number-boundaries.test.ts:36` in T23 already.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet (ARC) | `feature/warehouse-ui-flow` | `packages/shared/src/warehouse/`; T23: also `packages/shared/src/outlet/` and `packages/shared/src/inventory/request-number-boundaries.test.ts` | `apps/web/`, `apps/api/src/`, `apps/api/prisma/` |
| be | claude:haiku (BE) | `feature/warehouse-ui-flow-be` | `apps/api/src/modules/application/warehouse/` (master service and controller, `outlet-supply/`, the mount in `warehouse.route.ts`), `apps/api/src/test/warehouse/`; T24: `apps/api/src/modules/application/outlet/` (service, route, schema) and `apps/api/src/test/outlet/`; after the merges (T9, T28): `packages/shared/src/warehouse/warehouse.schema.ts`, `warehouse.supply.schema.test.ts`, `packages/shared/src/outlet/outlet.schema.ts` and its tests | `apps/web/`, `apps/api/prisma/` |
| fe | claude:haiku (FE) | `feature/warehouse-ui-flow-fe` | `apps/web/src/features/warehouse/` (components, `outlet-supply/`, `warehouse.schema.ts`, `use.warehouse.ts`), `apps/web/src/app/(application)/warehouse/index.tsx`, `apps/web/src/test/warehouse/`; T26: `apps/web/src/features/outlet/` (form dialog, detail, picker, form schema) and `apps/web/src/test/outlet/` | `apps/api/`, `packages/`, `apps/web/src/components/ui/` |
| docs | orchestrator (ARC) | `feature/warehouse-ui-flow`, after the merges | `docs/modules/warehouse/ux-flow/`, `docs/modules/warehouse/supply/`, `docs/prd/README.md`, the Postman collection, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator session (QA) | `feature/warehouse-ui-flow`, after the records commit | `docs/qa/2026-11-28-warehouse-ux-flow-slice-1.md`, its review records, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No §6.3 wiring file changes: no new top-level route in `app.routes.ts`, no new web route (the route tree
does not change), no new permission key.

## Execution Context

- Plan approved: user, 2026-11-28 (start bundle: design and plan slice 1, executors kept, ask-list commands approved for the session)
- Execution mode: 1 (Full execution)
- Transport: orca
- Orchestrator: claude:claude-opus-5-5 (this session)
- Doc author: claude:claude-opus-5-5
- Doc reviewer: codex:gpt-6-luna, effort high
- Main executor (contract): claude:sonnet
- Parallel executors: be = claude:haiku; fe = claude:haiku (user choice 2026-11-28; risk noted: Haiku FE 2026-10-19 wrote placeholder tests; the orchestrator reads every test file)
- Code reviewer: codex:gpt-6-luna, effort medium; fallback agy:gemini-4-hydrogen-high (probe in O3)
- Review cap: 5 per stage (Full)
- Finish: push + draft PR + CI check (CI is blocked by billing since 2026-11-11; read the annotation first)
- GitHub tracking: yes
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N
- QA report: `docs/qa/2026-11-28-warehouse-ux-flow-slice-1.md` (README → Acceptance criteria → QA scope, slice 1: black box AC1–AC14 and AC30–AC33, white box BR1–BR12 and BR23–BR25)
- Contract SHA: f46cf7c17
- Fork SHA (track worktrees start here): f46cf7c17
- Base commit: 34135283c (`origin/main` merge base 78446c4c7)
- Environment per track:

  | Owner | Worktree | Dev database | Test database | Redis | Command scope |
  |---|---|---|---|---|---|
  | contract | `Fix-UI-Flow-Warehouse` (feature) | – | – | – | shared tests, typecheck |
  | be | `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/warehouse-ui-flow-be` | `flamboyan_whui_be` | `flamboyan_whui_be_test` | 127.0.0.1:6391, dev 6, test 5 (both 0 keys at assign) | scoped `bun run --cwd apps/api test src/test/warehouse/...` only |
  | fe | `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/warehouse-ui-flow-fe` | – | – | – | Vitest only |
  | QA live | feature worktree | `flamboyan_whui` (seeded) | – | 127.0.0.1:6391 db 0 | `bun run dev` on 3000/3001 |

## GitHub

- Milestone: #45
- Issues: contract #521, be #522, fe #523, docs #524, qa #525
- Branch cleanup: ask after merge (repo keeps merged branches, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| roster | – | claude:claude-opus-5-5 | – | `start-feature` step 4, orchestrator O0 | – | transport orca (Orca 1.4.279); CLIs claude 2.1.326, codex 0.172.0, agy 1.5.18, opencode 2.4.2 |
| self-review SA | – | claude:claude-opus-5-5 | 7f816dd97 | `feature-discovery` Definition of Ready, `feature-design` part A | – | every BR has an AC; rejecting rules have negative ACs; every ui.md element names its source |
| DESIGN r1 | – | codex:gpt-6-luna high | 962817b88 | Orca worker, review worktree | 0 | REVISE: F1 high (lock order), F2 medium (AC14); both accepted, fixed in 715a1e89d; `docs/reviews/2026-11-28-warehouse-ux-flow-design-r1.md` |
| DESIGN r2 | – | codex:gpt-6-luna high | 715a1e89d | Orca worker, delta | 0 | APPROVED (restated verdict line); `docs/reviews/2026-11-28-warehouse-ux-flow-design-r2.md` |
| design change | – | claude:claude-opus-5-5 | 5e76364d0 → (plan commit) | – | – | `UNIQUE (outlet_id, priority)` dropped: `apps/api/src/test/integration/outlet.routes.test.ts:79-82` proves the equal-priority tie-break of `apps/api/src/modules/integration/outlet/outlet.service.ts:14`; reviewed in the PLAN review as a design delta |
| PLAN r1 | – | codex:gpt-6-luna high | 6619757e6 | Orca worker, plan + design delta | 0 | REVISE: F1 high (QA scope vs README); accepted, README QA scope split per slice; `docs/reviews/2026-11-28-warehouse-ux-flow-slice-1-plan-r1.md` |
| PLAN r2 | – | codex:gpt-6-luna high | ea40f3bc3 | Orca worker, delta | 0 | APPROVED; `docs/reviews/2026-11-28-warehouse-ux-flow-slice-1-plan-r2.md` |
| self-review ARC | – | claude:claude-opus-5-5 | ea40f3bc3 | `feature-plan` Checklist | – | every task has Owner, REQUIRED SKILL, Rules, Verification; groups in hand-off order with self-review and hand-off rows; QA group has BB, WB, sign-off; AC1–AC14 and BR1–BR12 map to Verifications; no path owned by two tracks; no fe task before T6; Execution mode PENDING |
| O3 probe | – | claude:sonnet (Orca 1.4.279, Claude 2.1.326) | 1a4b513d8 | worker smoke spec, throwaway branch | 0 | pass: file, `bun --version` 1.4.5, `git status`, `pg_isready`, `redis-cli ping`, two commits, `worker_done` |
| O3 probe | – | claude:haiku (Orca 1.4.279, Claude 2.1.326) | 1a4b513d8 | worker smoke spec, throwaway branch | 0 | pass: same checks, two commits, `worker_done` |
| O3 probe | – | antigravity:gemini-4-hydrogen-high (Orca 1.4.279, AGY 1.5.18) | ea40f3bc3 | read-only reviewer spec in the review worktree | 0 | pass: parsable `Verdict:` line in `worker_done`; review worktree `git status` empty before and after |
| contract | T4 | claude:sonnet | 34135283c → f46cf7c17 | `bun test` 2 schema files; shared gate; `check:parity`; turbo typecheck api+web | 0 | RED export not found, GREEN 12 pass; orchestrator rerun 12 pass; note: the worker piped its RED run (L110), GREEN unpiped; issue #521 T4 ticked |
| impl | T12 | claude:haiku | f46cf7c17 → d4f5abe96 | test:ui warehouse-list; test:logic use.warehouse; typecheck; conventions; verify-greps; check:arch | 0 | RED 5/12 and 2/6 fail, GREEN 12/12 and 6/6; orchestrator rerun 12/12, 6/6; tests assert rendered values; note: DataTable prop is `state` (N5 wording) |
| impl | T7 | claude:haiku | f46cf7c17 → 5e2c6fe58 | scoped test supply-summary; typecheck (heap); conventions; check:arch; check:parity; scoped warehouse folder 658 pass | 0 | RED 6/7 fail, GREEN 7/7; orchestrator rerun 7/7; note: skills read after the first draft, compliance pass found one mirror type, fixed in the same commit |
| impl | T13 | claude:haiku | d4f5abe96 → dd5e94a69 | test:ui components; typecheck; conventions; verify-greps | 0 | RED 16 fail, GREEN 66/66; orchestrator rerun 66/66; deviations: ToggleGroup single as radio (no RadioGroup installed), no required mark on the two groups (DS-O01, to the CODE review) |
| impl | T8 | claude:haiku | 5e2c6fe58 → 1108ddb61 | scoped test outlet-supply/; typecheck (heap); conventions; check:arch; check:parity | 0 | RED 12 fail + module missing, GREEN 18/18; orchestrator rerun 18/18; locks FOR SHARE then sorted FOR UPDATE; open: lock-set retry branch (OutletLockSetStale) untested; activity log may split rows over 255 chars |
| impl | T14 | claude:haiku | dd5e94a69 → f9480d5cc | test:logic and test:ui outlet-supply + network; typecheck; conventions; check:arch; verify-greps; check:parity (1 warn, BE folder on the be track) | 0 | RED module missing and AC8/AC13 fail, GREEN; orchestrator rerun 6/6 logic, 11/11 ui; L230 check reported; note: first logic run piped (L110), rerun unpiped |
| security | fe checkpoint | claude:haiku | f9480d5cc → 54b97689a | frontend-security-review | 0 | PASS; F1 low rejected (pre-existing updated_by display, outside scope), F2 low accepted (gate adds outlet:read), F3 low re-check after merge |
| security | be checkpoint | claude:haiku | 1108ddb61 → b0f874f54 | backend-security-review; scoped test 18 pass; check:security exit 1 (Status FAIL expected) | 1 | FAIL: SEC-1 medium (softDelete outlet check outside the lock) accepted; SEC-2 medium (retry untested) accepted; SEC-3 low bodyLimit accepted; SEC-4 low rejected (same pattern outlet.service.ts:80-83, actor holds outlet read through the dependency map); SEC-5 low retry deadline accepted |
| continuation | fe | claude:haiku | 54b97689a → 7cff58d56 | gate (4039 tests); test:ui src/test/warehouse (228); verify-greps; check:parity | 0 | F2 fixed 0509f2620 (RED then GREEN); evidence Re-review PASS; track settled |
| continuation | be | claude:haiku | b0f874f54 → 0a188b50f | gate; scoped warehouse tests 680; check:parity; check:security PASS | 0 | SEC-1 71629881b, SEC-2 3e21180cb, SEC-3 5bccffae4, SEC-5 db7bab9c2; SEC-4 rejected; evidence PASS |
| CODE fe r1 | – | codex:gpt-6-luna medium | 7cff58d56 | 4 slices | 0 | fe-1, fe-2 APPROVED; fe-3 REVISE (2 medium rejected with evidence); fe-4 BLOCKED (truncated read); `docs/reviews/2026-11-28-warehouse-ux-flow-slice-1-code-fe-r1.md` |
| CODE fe r2 | – | codex:gpt-6-luna medium | 7cff58d56 | fe-3 r2, fe-4 retry and r2 | 0 | fe-3 APPROVED; fe-4 F1 (take=500 options) rejected, r2 APPROVED; fe loop closed; `...-code-fe-r2.md`; #523 G2 |
| merge | fe | claude:claude-opus-5-5 | → c57d8feca | `git merge --no-ff feature/warehouse-ui-flow-fe` | 0 | no conflict |
| CODE be r1 | – | codex:gpt-6-luna medium ×2 failed; agy:gemini-4-hydrogen-high | 0a188b50f | be-1, be-2a, be-2b | 0 | codex stopped twice before reading (L262 fallback); be-1 APPROVED; be-2 REVISE: hard-delete race 500 (medium), 403 without warehouse:update (medium), 3 lows; all accepted; `...-code-be-r1.md` |
| fix | be | claude:haiku | 0a188b50f → 998dfdd62 | gate; warehouse tests 686; parity; check:security PASS | 0 | d53dbdcc4 (race RED then GREEN), 998dfdd62 (coverage tests) |
| CODE be r2 | – | agy:gemini-4-hydrogen-high | 998dfdd62 | delta | 0 | APPROVED; `...-code-be-r2.md`; #522 G2 |
| merge | be | claude:claude-opus-5-5 | → c1a8ac21b | `git merge --no-ff feature/warehouse-ui-flow-be` | 0 | no conflict; API dist rebuilt |
| impl | T9 | claude:haiku | c1a8ac21b → 992dda301 | shared gate; api gate (heap); warehouse tests 687; turbo typecheck (heap); parity | 0 | AC9 RED then GREEN (schema, route); moved tests keep their assertions |
| scope change | – | user (R5) | 992dda301 | – | – | Outlet form stops editing suppliers; BR8 revised, BR23–BR25, AC30–AC33; tasks T23–T28 added |
| DESIGN+PLAN delta r1 | – | codex:gpt-6-luna high | 6ad55ece4 | Orca worker, docs delta | 0 | REVISE: F1 medium (api.md endpoint row lacks `primary_outlet_slugs`), F2 medium (Ubah Outlet links, AC32 dialog case); both accepted and fixed; `docs/reviews/2026-11-28-warehouse-ux-flow-slice-1-scope-r1.md` |
| DESIGN+PLAN delta r2 | – | codex:gpt-6-luna high | d439c5512 | delta | 0 | APPROVED; `docs/reviews/2026-11-28-warehouse-ux-flow-slice-1-scope-r2.md` |
| impl | T23 | claude:sonnet | 4fefb4f57 → 988072688 | shared tests; shared gate; turbo typecheck | 0 | RED then GREEN (55); deviation from N7 approved: RequestOutletCreateSchema (either-or refine), UpdateOutletSchema (no type default: fixes an existing reset of type to RETAIL on update) |
| impl | T24 | claude:haiku | 988072688 → f9ea00bb8 | scoped outlet 164; warehouse 687; gate (heap); parity | 0 | RED 10 fail, GREEN; orchestrator rerun 164; create uses RequestOutletCreateSchema, update UpdateOutletSchema (strips suppliers) |
| impl | T25 | claude:haiku | f9ea00bb8 → 70ef4ab78 | scoped outlet-supply 30; gate (heap); parity | 0 | AC33 RED then GREEN; reported gaps: controller does not pass primary_outlet_slugs; reorder-only save logs no change |
| impl | T26 | claude:haiku | 988072688 | test:ui 14, test:logic 100, typecheck 2 | 2 | stopped at ownership: create DTO in outlet.service.ts:39 and use.outlet.ts:79; extension approved, continued in the same session |
| fix | T25 | claude:haiku | 70ef4ab78 → 2d54257f1 | scoped outlet-supply 33 (RED 2 fail, GREEN 33 pass); gate (heap) exit 0; parity exit 0 | 0 | Controller passes primary_outlet_slugs; change lists `primaried`; activity names the Outlets made primary. 422 test was already green (shared schema refine) |
| impl | T26 | claude:haiku | 988072688 → d591f8ac3 | typecheck; test:ui outlet 14; test:logic outlet 100; conventions; verify-greps; parity | 0 | RED then GREEN; ownership extension (outlet.service.ts, use.outlet.ts, outlet-supply-readonly.tsx) approved |
| fix | T25 | claude:haiku | 70ef4ab78 → 2d54257f1 | scoped outlet-supply 33; gate; parity | 0 | controller passes primary_outlet_slugs; activity names Outlets made primary; RED 2 route tests then GREEN |
| impl | T27 | claude:haiku | d591f8ac3 → ea382e29d | test:ui outlet-supply 6; test:logic 6; network 9; typecheck; conventions; verify-greps; parity | 0 | AC33 RED then GREEN; open: no undo for Jadikan utama (low, fixed in the fe continuation); watch-in-effect (FT05) to the CODE review |
| security | be re-review 2 | claude:haiku | 2d54257f1 → 819c6d345 | backend-security-review; scoped outlet 197; check:security | 1 | OPEN: SEC-6 medium (create reads the Warehouse without FOR SHARE), SEC-7 medium (create ignores the Warehouse scope), SEC-8 low, SEC-9 low; all accepted |
| security | fe re-review 2 | claude:haiku | ea382e29d → 9a64f9037 | frontend-security-review | 0 | PASS; F4 low accepted (Tambah Outlet needs Warehouse read for its options); F3 closed by the code-fe-r1 evidence |
| continuation 2 | fe | claude:haiku | 9a64f9037 → 668077c2a | gate (4044 tests); test:ui outlet 18; warehouse 232; verify-greps; parity | 0 | F4 gate, undo of Jadikan utama, FT05 fixed (RED then GREEN); evidence PASS |
| CODE fe (scope) r1 | – | codex:gpt-6-luna medium | 668077c2a | fe-5, fe-6 | 0 | fe-5 REVISE with its only finding retracted (no defect) → rejected; fe-6 F1 medium FT05 accepted, F2 medium rejected (server reorder covered by the AC33 route and service tests) |
| continuation 2 | be | claude:haiku | 819c6d345 → 3706272a7 | outlet 176; warehouse 694; shared gate; api gate; parity; check:security PASS | 0 | SEC-6 lock, SEC-7 scope, SEC-8 one message, SEC-9 body limit and slug cap (9067d54ea, RED first); six warehouse test setup calls pass `{ all: true }` (approved) |
| fix | fe | claude:haiku | 668077c2a → 1f8a1ea8d | test:ui outlet-supply 7; gate; verify-greps | 0 | FT05 effect removed; optional `onChange` on `MultiSelectForm` (shared ui component, approved) |
| CODE fe (scope) r2 | – | codex:gpt-6-luna medium | 1f8a1ea8d | delta | 0 | APPROVED; fe-6 F1 fixed; rejections kept |
| fix | be | claude:haiku | 3706272a7 → cb55028b1 | outlet 176; warehouse; gate | 0 | one locked read of the supply Warehouses (be-3a F1) |
| CODE be (scope) r1 | – | codex:gpt-6-luna medium (AGY quota) | 3706272a7 | 5 slices | 0 | 3b, 4b APPROVED; 3a accepted as low (fixed cb55028b1); 4a, 5 rejected with evidence; `...-code-be-scope-r1.md` |
| CODE be (scope) r2 | – | codex:gpt-6-luna medium | cb55028b1 | delta | 0 | APPROVED; `...-code-be-scope-r2.md` |
| impl | T28 | claude:haiku | 351f0dd96 → 0f14c2996 | shared gate; api gate; api outlet 174; warehouse 694; web gate; web test:ui outlet 18; turbo typecheck; parity | 0 | RED then GREEN; removed create-path tests of multi-supplier order and 1–20 validation (rules now proven on Detail Gudang: BR9 order, BR10 limits in apps/api/src/test/warehouse/outlet-supply/) (L234); one RED run piped (L110) |
| CODE T28 | – | codex:gpt-6-luna medium | 0f14c2996 | 3 slices | 0 | APPROVED (t28-a, t28-b, t28-c); known low: stale comment `outlet-supply.service.ts:11` (fix dispatch) |
| records | T17 | claude:claude-opus-5-5 | 0f14c2996 → (this commit) | `postman:validate` | 0 | ux-flow slice 1 BR/AB `implemented (slice 1)`; supply README and ui.md revision notes; product-context "Dipasok dari"; PRD row `qa`, Next QA; Postman: "Dipasok dari" item removed, "Update Outlet yang Disuplai (Detail Gudang)" added, Outlet create uses `primary_warehouse_slug`, update without suppliers |
| fix | – | claude:haiku | 4088b17e4 → 8489107eb | api gate | 0 | stale comment of BR10 limit (T28 review note) |
| baseline (O7) | – | claude:claude-opus-5-5 | 8489107eb | check:bun; api gate; shared gate; parity --strict; api test (8330 pass); web gate (4043 logic); web test:ui | 1 | web test:ui 1 fail: `src/test/reports/master-trash-tools.test.tsx` mock lacks `perms` (F4 gate) → fix dispatch |
| fix | – | claude:haiku | 8489107eb → 72265cffe | test:ui (305 files, 2981 tests); typecheck | 0 | mock gets `perms` and `isSuperAdmin`; no assertion change |
| baseline (O7) | – | claude:claude-opus-5-5 | 72265cffe | web test:ui; check:security (base 78446c4c7); verify-greps | 0 | 2981 pass; security-quality PASS (104 files, 2 scopes); no grep hit |
| CODE branch r1 | – | codex:gpt-6-luna medium | 72265cffe | integration + uncovered commits | 0 | APPROVED (after one follow-up to finish reading); `...-code-branch-r1.md` |
| QA live | – | claude:claude-opus-5-5 | 72265cffe | Playwright on flamboyan_whui | – | PASS: AC1 (fresh state), AC4, AC6, AC7, AC8, AC10, AC11, AC30, AC31, AC32, AC33; findings Q1 medium, Q3 low, Q4 low, Q6 medium, Q7 medium (fix dispatches), Q2 rejected (ERP standard Checkbox) |
| QA fix | – | claude:haiku | 72265cffe → accb4dd14 (be), 696bdeefe (fe) | outlet-supply 33; web test:ui warehouse 236; gate; verify-greps | 0 | Q7 message; Q1 table id, Q3 required marks, Q4 a11y name, Q6 scroll area (RED first each) |
| merge | be, fe | claude:claude-opus-5-5 | → 9af3f3805, 91b698bc8 | `git merge --no-ff` ×2 | 0 | no conflict |
| QA re-check | – | claude:claude-opus-5-5 | 91b698bc8 | Playwright | – | Q1 (stored {} → default), Q6 (field and error visible, list scrolls), Q7 (new message) PASS |
| QA report | – | claude:claude-opus-5-5 | → 6ace4da77 | – | – | `docs/qa/2026-11-28-warehouse-ux-flow-slice-1.md`: BB1–BB21 PASS, WB1–WB13 PASS, Q1–Q7 closed; user black box sign-off pending |
| final r1 | – | codex:gpt-6-luna medium | 6ace4da77 | QA-fix delta + QA final review | 0 | REVISE: F1 medium (report head and AC33 row) accepted → 397cfedb1; F2 medium (BR13–BR22) rejected: slice 2 scope; code delta no finding; `...-final-r1.md` |
| merge main | – | claude:claude-opus-5-5 | → 5858d77c2 | `git merge origin/main` | 0 | conflict in `docs/lessons/README.md` only; our lesson renumbered L333 → L346 (main took L333; L280) |
| final verify | – | claude:claude-opus-5-5 | 5858d77c2 | check:bun; api gate; shared gate (2035); parity --strict; api test (8378 pass); test:migration (428 pass); web gate (4043); web test:ui (2985); verify-greps; check:security (base merge-base) | 0 | all green; security-quality PASS (107 files, 2 scopes); no grep hit |
| final r2 | – | codex:gpt-6-luna medium | 056009e8b | QA report delta | 0 | APPROVED; `...-final-r2.md` |
| end stop | – | user | 828f7ba61 | – | – | black box sign-off "ya"; Outlet form placeholders fixed on this branch (user) |
| fix | – | claude:haiku | 828f7ba61 → 95e0234ec | test:ui outlet 19; web gate; verify-greps | 0 | RED then GREEN; merged 34e08a7b1; CODE delta APPROVED (`...-outlet-placeholders.md`) |

Lessons: L346 (second writer of a shared table: list every writer's locks, foreign key locks included). Ledger rows with a failed command or an accepted review finding without a new lesson: the haiku pipe and skill-read slips (covered by L110 and the spec rule), the Codex medium stops (main's L333), the column default (Q1, one-off: the table id rule is now in ui.md) — no lesson.
