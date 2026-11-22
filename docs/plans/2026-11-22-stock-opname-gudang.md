# Plan: Warehouse stock opname

Date: 2026-11-22 · Branch: `feature/stock-opname-gudang` (flow §2.0) · Tier: Full
Modules: [warehouse/stock-opname](../modules/warehouse/stock-opname/README.md),
[warehouse/access-scope](../modules/warehouse/access-scope/README.md) (detail page),
`inventory/fg/stock` and `inventory/rm/stock` (import removal), `lib/stock-ledger.ts`, `rbac` (registry)

## Change brief

- Adds a stock opname document per `STANDARD` Warehouse: plan → "Mulai hitung" (freeze and
  snapshot) → blind count on screen or by CSV → "Selesai hitung" (difference, %, accuracy,
  tolerance) → posting by the PJ, or approval by another approve-key holder → posting through the
  stock ledger. Rules: [README BR1–BR27, AC1–AC39](../modules/warehouse/stock-opname/README.md#business-rules).
- Screens first: [ui.md](../modules/warehouse/stock-opname/ui.md); endpoints:
  [api.md](../modules/warehouse/stock-opname/api.md); tables: [data.md](../modules/warehouse/stock-opname/data.md);
  states, lock order, freeze guard, snapshot, posting: [flow.md](../modules/warehouse/stock-opname/flow.md).
- Changes outside the module: freeze guard and `openStockPeriods` in `apps/api/src/lib/stock-ledger.ts`;
  the monthly stock document number allocator moves to `apps/api/src/lib/`; four registry keys
  with levels and prerequisites; the Warehouse tolerance column, detail field, and reserved slug;
  the FG and RM stock CSV import leaves the API, the worker, the contract, and the web app (BR25).
- Design review closed: [r1](../reviews/2026-11-22-stock-opname-design-r1.md),
  [r2](../reviews/2026-11-22-stock-opname-design-r2.md) (APPROVED at `fa5e6f0c1`).
- Non-goals: outlet opname, `QC_INCOMING` Warehouses, REJECT and HOLD counts, reversal of a
  posted opname, the adjust with a Berita Acara (a later change, Q20), a cycle count.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). Solo mode:
one developer holds every position; the orchestrator session runs the administrative rows.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-22); design answers recorded; `self-review SA` row | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T23–T24 | Start bundle approved, `self-review ARC` row, contract SHA with the `packages/shared` gate green. Records: module docs `implemented`, PRD row, Postman, product vocabulary | BE, FE (Mikael Aditya N); after T23: QA |
| BE | Mikael Aditya N | T7–T14, T22 | `be` tasks in the ledger, affected tests and API type check green, security evidence file, CODE track review APPROVED, merged into the branch; T22 on the branch after both tracks merge | ARC for records |
| FE | Mikael Aditya N | T15–T21 | `fe` tasks in the ledger, affected tests and web type check green, security evidence file, CODE track review APPROVED, merged into the branch | ARC for records |
| QA | Mikael Aditya N | T25–T28 | CODE branch review APPROVED, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/warehouse/stock-opname/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (`d0ca710bd`); design answers in Clarifications (`1d88ac9eb`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting BR has a negative AC, every `ui.md` element names its data and endpoint | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off: commit `8b8972b3d`, next ARC (Mikael Aditya N). Solo: the orchestrator records it and goes on | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_stock_opname/migration.sql`, `packages/shared/src/warehouse/stock-opname/stock-opname.schema.ts`, `stock-opname.schema.test.ts`, `packages/shared/src/warehouse/warehouse.schema.ts` (`opname_tolerance_pct`, tolerance request), `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts`, `permissions.test.ts`, `permission-levels.test.ts`, `permission-dependencies.test.ts`, `warehouse-access.test.ts`; caller fixes approved during the run (L115, L148): `apps/api/src/test/migration/stock-opname.migration.test.ts` (new), `apps/api/src/test/migration/stock-condition.migration.test.ts` (one CHECK name), `apps/api/src/modules/application/warehouse/warehouse.service.ts` (`mapResponse` field), `apps/web/src/test/warehouse/components/detail.test.tsx`, `warehouse-card-grid.test.tsx` (fixture field) | `backend-database`, `backend-module`, `backend-auth` | D01, D11, D12, H01, H07, S01, S10, BR4, BR6, BR12, BR24, BR26 | One commit (L111). Two phases (`orchestrator` O4, see N1): schema → `migrate dev --create-only` (or `migrate diff`, L085) by the orchestrator → SQL review (partial unique index, CHECKs, no unintended `DROP`). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `bun test packages/shared/src/warehouse/stock-opname packages/shared/src/rbac` (fails first: AC4, AC17, AB1, AB9, AC36, `idempotency_key` required on plan create, post, and approve); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green (flow §6.2 step 4) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, Consumer rule, every BR and AC mapped to a Verification (L007) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in Execution Context; next BE and FE (Mikael Aditya N); fork SHA = contract SHA | T4, T5 |
| T7 | be | BE | lib (ledger) | `apps/api/src/lib/stock-ledger.ts`, `apps/api/src/lib/stock-document-number.ts` (new), `apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts`, `apps/api/src/test/lib/stock-ledger.opname-freeze.test.ts` (new), `apps/api/src/test/lib/stock-document-number.test.ts` (new) | `backend-database`, `backend-testing` | D09, D12, D13, D14, BR9, BR20, BR21, AB3 | `bun run --cwd apps/api test src/test/lib/stock-ledger.opname-freeze.test.ts src/test/lib/stock-document-number.test.ts` (fails first: frozen posting 409 with the opname number, own posting passes, outlet posting passes, `openStockPeriods` opens count and period rows at the ledger balance, empty list refused); then `bun run --cwd apps/api test src/test/inventory/stock-condition/stock-ledger.test.ts src/test/inventory/fg/stock/reject/` green (see N2) | T6 |
| T8 | be | BE | service (plan, tolerance, Warehouse) | `apps/api/src/modules/application/warehouse/stock-opname/plan/` (`plan.{schema,service}.ts`), `.../stock-opname/tolerance/tolerance.{schema,service}.ts`, `.../stock-opname/stock-opname.shared.ts` (scope, PJ, status guards), `apps/api/src/modules/application/warehouse/warehouse.service.ts` (reserved slug, detail field), `apps/api/src/test/warehouse/stock-opname/plan.service.test.ts`, `tolerance.service.test.ts`, `apps/api/src/test/warehouse/warehouse.slug.test.ts` | `backend-module`, `backend-database`, `backend-auth`, `backend-testing` | A04, A05, D03, D10, S05, S09, S10, S11, BR1–BR5, BR24, AB4, AB9 | `bun run --cwd apps/api test src/test/warehouse/stock-opname/plan.service.test.ts src/test/warehouse/stock-opname/tolerance.service.test.ts src/test/warehouse/warehouse.slug.test.ts` (fails first: AC1, AC3, AC4, AC5, AC6, AC34, cross-scope 404, T08 for plan create: replay returns the first plan with `replayed: true`, another payload 409 `IDEMPOTENCY_CONFLICT`, parallel identical calls create one plan, the same key from another actor 409, slug `stock-opname` skipped) | T7 |
| T9 | be | BE | service (start, count, CSV, finish) | `apps/api/src/modules/application/warehouse/stock-opname/count/` (`count.{schema,service}.ts`, `count-csv.ts`), `apps/api/src/test/warehouse/stock-opname/count.service.test.ts`, `count.races.test.ts` | `backend-database`, `backend-testing`, `import-pipeline` | D09, D12–D14, S06, S10, S18, J02, BR6–BR16, AB3, AB6, AB8 | `bun run --cwd apps/api test src/test/warehouse/stock-opname/count.service.test.ts src/test/warehouse/stock-opname/count.races.test.ts` (fails first: AC7, AC8 parallel start, AC9, AC11, AC12, AC14 blind null fields, AC15, AC16 preview, AC17, AC18, AC19–AC23, AC38, AC39, AB3 held-lock race, AB8 formula cells) | T8 |
| T10 | be | BE | service (post, approve, return, cancel) | `apps/api/src/modules/application/warehouse/stock-opname/decision/` (`decision.{schema,service}.ts`), `apps/api/src/test/warehouse/stock-opname/decision.service.test.ts`, `decision.races.test.ts` | `backend-database`, `backend-testing` | D12–D14, S11, T08, BR17–BR23, AB2, AB5 | `bun run --cwd apps/api test src/test/warehouse/stock-opname/decision.service.test.ts src/test/warehouse/stock-opname/decision.races.test.ts` (fails first: AC13, AC24, AC25, AC27–AC32, a posting with no difference ends `POSTED` with every month row open; T08 for post and approve: replay returns the first result with `replayed: true`, another payload 409 `IDEMPOTENCY_CONFLICT`, a new key after posting 409, parallel identical calls move balances once, the same key from another actor 409, AB2) | T9 |
| T11 | be | BE | endpoint | `apps/api/src/modules/application/warehouse/stock-opname/**/*.{route,controller}.ts`, `stock-opname.route.ts`, `apps/api/src/modules/application/warehouse/warehouse.route.ts` (mount before `/:slug`), `apps/api/src/test/warehouse/stock-opname/stock-opname.routes.test.ts`, `apps/api/src/test/warehouse/warehouse.routes.test.ts` (detail field) | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, A06, E01, S01, S02, S05, S06, S11, T02, T03, T08, BR7, BR18, BR27, AB1, AB4–AB7, AB9 | `bun run --cwd apps/api test src/test/warehouse/` (fails first: 401 and 403 per route, AC2, AC10, AC26, AC33, AC37 one activity log row per write and none on replay, AB1 strict body 422, AB6 no blind field in any response, a CSV upload over 1 MB answers 413 before the parser runs (S06), a replayed post writes no second activity log, response parsed with the `@erp/shared` schema); `bun run --cwd apps/api build` | T10 |
| T12 | be | BE | removal | `apps/api/src/modules/application/inventory/fg/stock/import/`, `.../rm/stock/import/`, `.../fg/stock/stock.route.ts`, `.../rm/stock/stock.route.ts`, `apps/api/src/config/queue.ts`, `apps/api/src/worker.ts`, `apps/api/src/test/inventory/fg/stock/import/`, `apps/api/src/test/inventory/rm/stock/import/`, `apps/api/src/test/inventory/fg/stock/integration-managed.test.ts` (import cases), `apps/api/src/test/inventory/fg/stock/stock.routes.test.ts` (new 404 case) | `backend-endpoint`, `backend-jobs`, `backend-testing` | A08, H06, J01, BR25 | `bun run --cwd apps/api test src/test/inventory/fg/stock/ src/test/inventory/rm/stock/` (fails first: AC35 import paths answer 404); `rg -n -e "stock/import" -e "STOCK_IMPORT" -e "applyFGStockImport" apps/api/src` finds nothing; `bun run --cwd apps/api typecheck`. The shared import schemas stay until T22 (N3) | T6 |
| T13 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; `docs/reviews/2026-11-22-stock-opname-be-security.md`; ledger row `self-review BE`. No full gate here | T11, T12 |
| T14 | be | BE | hand-off | – | none (hand-off) | – | `be` track settled, CODE track review APPROVED (O6), merged into `feature/stock-opname-gudang` (O7); next ARC for records | T13 |
| T15 | fe | FE | api-client | `apps/web/src/features/warehouse/stock-opname/stock-opname.{service,queries}.ts`, `use.stock-opname.ts`, `stock-opname.schema.ts` (form-only `.extend()`), `apps/web/src/test/warehouse/stock-opname/stock-opname.service.test.ts`, `use.stock-opname.test.tsx` | `frontend-api-client`, `frontend-testing`, `import-pipeline` | FA02, FA03, FQ01–FQ07, FT02, FS10 | `bun run --cwd apps/web test:logic src/test/warehouse/stock-opname` (fails first: exact `apiFetch` call per endpoint, infinite item query, invalidation after each action, FS10 key lifecycle for plan create, post, and approve: one `idempotency_key` per dialog open, a new key when the payload changes, a reset after success) | T6 |
| T16 | fe | FE | route, form, ui (list, plan dialog) | `apps/web/src/app/(application)/warehouse/stock-opname/index.tsx`, `apps/web/src/features/warehouse/stock-opname/components/list/`, `components/plan-dialog/`, `apps/web/src/components/layout/sidebar.config.ts` (item "Stock Opname"), `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/warehouse/stock-opname/list.test.tsx`, `plan-dialog.test.tsx` | `frontend-design`, `frontend-route`, `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FD04, FF01–FF06, FU01–FU08, DS-F04, DS-G02, DS-G06, DS-W01 | `bun run --cwd apps/web test:ui src/test/warehouse/stock-opname/list.test.tsx src/test/warehouse/stock-opname/plan-dialog.test.tsx` (fails first: URL state, + Buat plan hidden without write, 422 mapped to the PJ and period fields, AC3, AC4); `visual: /warehouse/stock-opname` | T15 |
| T17 | fe | FE | route, form, ui (detail) | `apps/web/src/app/(application)/warehouse/stock-opname/$slug/index.tsx`, `apps/web/src/features/warehouse/stock-opname/components/detail/` (header actions, item table, count cells, upload dialog, note dialog, decisions), `apps/web/src/test/warehouse/stock-opname/detail.test.tsx`, `upload-dialog.test.tsx` | `frontend-design`, `frontend-route`, `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing`, `import-pipeline` | FD04, FF01–FF06, FU01–FU08, DS-B01, DS-M01–M03, DS-O, DS-T02, BR10, BR17–BR19 | `bun run --cwd apps/web test:ui src/test/warehouse/stock-opname/detail.test.tsx src/test/warehouse/stock-opname/upload-dialog.test.tsx` (fails first: actions per status and actor, Approve hidden for the PJ, no system column in round 1, unsaved guard, "Selesai hitung" blocked with unsaved rows, preview then Terapkan); `visual: /warehouse/stock-opname/$slug` in each status | T16 |
| T18 | fe | FE | ui, auth (Warehouse detail, RBAC editor) | `apps/web/src/features/warehouse/components/detail.tsx`, `apps/web/src/features/warehouse/stock-opname/components/tolerance-dialog.tsx`, `apps/web/src/features/rbac/permission/permission-scopes.ts` (scope `warehouse:opname:` before `warehouse:`, N4), `apps/web/src/test/warehouse/components/detail.test.tsx`, `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/test/rbac/permission-selection.test.ts` | `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FA01, FF01, FU08, BR24, BR26 | `bun run --cwd apps/web test:ui src/test/warehouse/components/detail.test.tsx` (fails first: tolerance line, "Ubah toleransi" hidden without the key, AC5, AC33, AC34); `bun run --cwd apps/web test:logic src/test/rbac/permission-scopes.test.ts src/test/rbac/permission-selection.test.ts` (fails first: opname keys in their own scope, Gudang panel save keeps them, AC36) | T15 |
| T19 | fe | FE | removal | `apps/web/src/features/inventory/fg/stock/import/`, `apps/web/src/features/inventory/rm/stock/import/`, `apps/web/src/app/(application)/inventory/fg/stock/import/`, `apps/web/src/app/(application)/inventory/rm/stock/import/`, `apps/web/src/test/inventory/fg/stock/import/`, `apps/web/src/test/inventory/rm/stock/import/`, `apps/web/src/components/layout/sidebar.config.ts` (import links), `apps/web/src/routeTree.gen.ts` | `frontend-route`, `frontend-testing` | FA03, BR25 | after the route tree regenerates, `rg -n -e "stock/import" -e "StockImport" apps/web/src` finds nothing; `bun run --cwd apps/web typecheck`; `visual: sidebar without import links` (AC35) | T16 |
| T20 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; `bun run check:parity` (warnings only before the merge); `docs/reviews/2026-11-22-stock-opname-fe-security.md`; ledger row `self-review FE` | T17, T18, T19 |
| T21 | fe | FE | hand-off | – | none (hand-off) | – | `fe` track settled, CODE track review APPROVED (O6), merged into `feature/stock-opname-gudang` (O7); `bun scripts/check-parity.ts --strict` after the merge (L135); next ARC for records | T20 |
| T22 | be | BE | removal (contract) | `packages/shared/src/inventory/fg/stock/import/`, `packages/shared/src/inventory/rm/stock/import/` | `backend-endpoint`, `backend-testing` | H06, flow §6.2, BR25 | On `feature/stock-opname-gudang` after T14 and T21 merged: `rg -n -e "stock/import" -e "StockImport" apps/api/src apps/web/src packages/shared/src` finds nothing; `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; `bun scripts/check-parity.ts --strict`. New contract SHA recorded; no track runs after it, so no pause is needed (N3) | T14, T21 |
| T23 | docs | ARC | docs | `docs/modules/warehouse/stock-opname/`, `docs/modules/warehouse/access-scope/ui.md` (tolerance line), `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md` (terms: stock opname (SO), PJ SO, plan SO, toleransi SO, freeze), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (stock-opname folder; import items removed) | `module-documentation` | – | Links resolve; statuses `implemented`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T22 |
| T24 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (Mikael Aditya N) | T23 |
| T25 | qa | QA | black box | `docs/qa/2026-11-22-warehouse-stock-opname.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC39 and AB1–AB9, with negative, boundary, and permission cases; every row PASS (`docs/qa/README.md`) | T24 |
| T26 | qa | QA | white box | same file → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR27 with `path:line` and its test; both security evidence files PASS; CODE branch review APPROVED | T24 |
| T27 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round APPROVED | T25, T26 |
| T28 | qa | QA | hand-off | same file → Sign-off | none (hand-off) | – | Sign-off by the user (solo), then `branch-finish`, end stop | T27 |

T4 is the contract lock: one commit for the migration, the enums, the shared schemas, and the
registry keys (L111).

Notes (only decisions a skill template cannot show):

- N1: The migration has two phases. The SQL adds by hand what Prisma cannot declare: the partial
  unique index `stock_opnames (warehouse_id) WHERE status IN ('COUNTING','COUNTED','WAITING_APPROVAL')`,
  the CHECKs of `data.md` → Models, and the tolerance CHECK on `warehouses`. `test:migration`
  proves each one refuses a bad row.
- N2: The freeze guard reads `stock_opnames` inside `postStockEntries` after the caller's Warehouse
  share lock (`flow.md` → Freeze guard). Every existing caller keeps its tests green with no code
  change. The guard query runs once per posting for the distinct Warehouse locations, not per entry (D09).
- N3: The shared import schemas (`packages/shared/src/inventory/{fg,rm}/stock/import/`) leave the
  contract only in T22, after both tracks merged. During the tracks, T12 and T19 remove only their
  own consumers, so neither track sees a contract change after the lock (flow §6.2 → after the
  lock). T22 is a contract change by the `be` owner on the feature branch; it records a new
  contract SHA, and no track runs after it.
- N4: `classifyPermission` takes the first matching scope
  (`apps/web/src/features/rbac/permission/permission-scopes.ts:76-91`). The new scope "Stock
  Opname" (prefix `warehouse:opname:`, generic level control) sits before the "Gudang" scope. The
  Gudang matcher ignores the opname keys (`packages/shared/src/rbac/warehouse-access.ts:40-49`), so
  its save keeps them; clearing `warehouse:read` asks to remove them as dependents (RBAC BR4).
- N5: Never run a recursive delete under `apps/` or `packages/` (AGENTS.md coding guideline 8). The
  removal tasks run `git rm` per file, one command per file.
- N6: Lock order of each opname transaction: opname row `FOR UPDATE`, then the Warehouse
  (`FOR NO KEY UPDATE` at start, `FOR SHARE` through `lockStockWarehouse` at posting), then item and
  balance rows inside the ledger (`flow.md` → Lock order, L061).

## Revision 2026-11-22: Purchasing needs no Warehouse key

The live QA showed the menu "Daftar Gudang" for a purchasing Role. The user decided to fix it on this branch, with no
data migration for stored Role keys.

Codebase findings:

- Exists: the three `purchase:po:*:write` keys need `warehouse:read` (`packages/shared/src/rbac/permission-dependencies.ts:119`, `:131`, `:143`); the draft bundle holds it too (`purchase-capabilities.ts:42`).
- Exists: a PO has no destination warehouse (`docs/modules/purchase/receipt-flow/README.md` BR7); the web PO form sends no `destination_warehouse_slug`.
- Affected: the Tandai Tiba QC warehouse select reads the Warehouse master with `warehouse:read` (`apps/web/src/features/purchase/tracking/components/tracking-arrival-dialog.tsx:51`, `apps/web/src/features/qc/incoming/use.incoming.ts:26-39`); `canArrive` checks it (`tracking-shipments-section.tsx:60`).
- Not found: a Warehouse scope check in a purchase or QC service (searched `warehouseScope`, `scopedSlugWhere`); a lookup of QC warehouses without `warehouse:read`.
- Not found: a need for the BSEC001 global lookup allowlist (`scripts/check-security-quality.ts:28-34`): the new lookup has its own `requirePerm` guards.
- Recommendation: drop the prerequisite and add a narrow tracking lookup gated by the Tandai Tiba keys.

Docs: receipt-flow BR17, AC22, `api.md` (`GET /api/app/purchase/tracking/qc-warehouses`), `ui.md`; access-scope AC24
revised; rbac BR3, AC5 (removed), AB1.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T29 | be | BE | shared contract, endpoint | `packages/shared/src/rbac/permission-dependencies.ts` and test, `packages/shared/src/rbac/purchase-capabilities.ts` and test, `packages/shared/src/purchase/tracking/tracking.schema.ts` and test (QC warehouse option response), `apps/api/src/modules/application/purchase/tracking/` (route, controller, service), `apps/api/src/test/purchase/tracking/`, every shared or API test that asserts `warehouse:read` in the PO bundle | `backend-auth`, `backend-endpoint`, `backend-testing` | S01, S05, H01, BR17 | test first: `bun test packages/shared/src/rbac packages/shared/src/purchase/tracking`; `bun run --cwd apps/api test src/test/purchase/tracking/` (401; 403 without `purchase:tracking:write` and 403 without `qc:incoming:create`, AC23; 200 lists only active `QC_INCOMING` slug and name, AC22); shared gate; API gate; build | T23 |
| T30 | fe | FE | api-client, ui | `apps/web/src/features/qc/incoming/use.incoming.ts` (`useQCWarehouseOptions`), a tracking service and query for the lookup, `apps/web/src/features/purchase/tracking/components/tracking-arrival-dialog.tsx`, `tracking-shipments-section.tsx` (`canArrive` without the Warehouse key), every web test that asserts `warehouse:read` in the PO bundle or in Tandai Tiba (`apps/web/src/test/purchase/`, `apps/web/src/test/rbac/`, `apps/web/src/test/layout/`) | `frontend-api-client`, `frontend-auth`, `frontend-testing` | FA02, FS01, FQ01, BR17 | test first: `bun run --cwd apps/web test:logic` and `test:ui` for the touched folders (AC22: a Role without a Warehouse key sees the QC options; AC24: no "Daftar Gudang" in its sidebar); web gate; verify-greps | T29 |
| T31 | docs | ARC | docs | receipt-flow, access-scope, rbac module docs (statuses `implemented`), this plan | `module-documentation` | – | links resolve | T29, T30 |

Rollout note: after the deploy, an administrator opens Hak Akses of each purchasing Role and sets Akses Gudang to
"Tidak ada akses" when the Role holds `warehouse:read` only for the PO keys.

## Revision 2026-11-23: RM barcode formula guard (QA Q9)

The black box run (BB48) found a gap in the RM master. It accepts a barcode that starts with `=`, `+`, `-`, or `@`.
The FG master refuses such a code. The user decided to fix it on this branch.

Codebase findings:

- Exists: the FG code guard `/^['=+\-@\t\r]/` (`packages/shared/src/inventory/fg/fg.schema.ts:10`) and the same guard on the issuance import barcode (`packages/shared/src/inventory/issuance/rm/import/import.schema.ts:13`).
- Affected: the RM master import row barcode has no guard (`packages/shared/src/inventory/rm/import/import.schema.ts:31`).
- Affected: `RequestRMSchema.barcode` has no guard (`packages/shared/src/inventory/rm/rm.schema.ts:53`); the RM create and update routes validate with it (`apps/api/src/modules/application/inventory/rm/rm.route.ts:89`, `:99`); the web form extends it (`apps/web/src/features/inventory/rm/rm.schema.ts:56`).
- Affected: `GoogleSheetsClient.writeRange` and `appendRange` write with `valueInputOption: "USER_ENTERED"` (`apps/api/src/lib/google-sheets.ts:33`, `:42`), so a text cell that starts with `=` becomes a formula. Callers: the FG, RM, supplier, and fragrance supplier sheet services. No caller writes an intended formula.
- Not found: an RM row with such a barcode in seeds or test fixtures; in the track database only the QA test RM `=QA-SO-FORMULA`.
- Exists: the FG row builder escapes its code for the sheet (`apps/api/src/modules/application/inventory/fg/sheet/sheet.utils.ts:11`, S18). The RM row builder (`inventory/rm/sheet/sheet.utils.ts:21`), the supplier row builder (`suppliers/sheet/sheet.utils.ts:13`), and the fragrance supplier sheet service escape nothing; RM names and category names are free text.
- Recommendation: one shared prefix helper; guard the RM barcode; escape formula text cells once, in the Sheets client (a leading `'`). The client skips a cell that already starts with `'`, so FG cells are not escaped twice, and keeps plain numbers such as `-5` as numbers.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T32 | be | BE | shared contract | `packages/shared/src/lib/spreadsheet-formula.ts` and test (new), `packages/shared/src/inventory/rm/rm.schema.ts`, `packages/shared/src/inventory/rm/import/import.schema.ts` (the RM master import row), and the RM schema test | `backend-endpoint` | H01, H02, S18 | RED first: `bun test packages/shared/src/lib/spreadsheet-formula.test.ts packages/shared/src/inventory/rm/`; then `bun run --cwd packages/shared gate` | – |
| T33 | be | BE | lib | `packages/shared/src/lib/spreadsheet-formula.ts` (escape helper) and test, `apps/api/src/lib/google-sheets.ts`, `apps/api/src/test/lib/google-sheets.test.ts` (new) | `sheet-sync`, `backend-testing` | S18, T01 | RED first: `NODE_ENV=test bun test --serial src/test/lib/google-sheets.test.ts` from `apps/api`; then the sheet service tests | T32 |
| T34 | fe | FE | form | `apps/web/src/test/inventory/rm/rm-form.schema.test.ts` (or the existing RM form schema test) | `frontend-forms`, `frontend-testing` | FF01 | RED first: `test:logic` on that file; then the web gate | T32 |
| T35 | docs | ARC | docs | this plan, the QA report (Q9) | `module-documentation` | – | links resolve | T32–T34 |

The RM master has no module folder in `docs/modules/`; the rule lives in the shared schema and this revision.

Rollout note: before the deploy, run a read-only count of `raw_materials.barcode` that starts with `'`, `=`, `+`, `-`,
`@`, tab, or CR. An RM with such a barcode cannot be saved until its barcode changes.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | Main executor | `feature/stock-opname-gudang` (feature worktree) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/warehouse/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts` and their tests, `apps/api/src/test/migration/`; T4 caller fixes listed in the T4 row (no route, flow §6.2) | other `apps/web/` and `apps/api/src/` paths |
| be | `be` executor | `feature/stock-opname-gudang-be` | `apps/api/src/modules/application/warehouse/`, `apps/api/src/lib/stock-ledger.ts`, `apps/api/src/lib/stock-document-number.ts`, `apps/api/src/modules/application/inventory/fg/stock/` (import, `stock.route.ts`, `reject/reject.service.ts`), `apps/api/src/modules/application/inventory/rm/stock/` (import, `stock.route.ts`), `apps/api/src/config/queue.ts`, `apps/api/src/worker.ts`, `apps/api/src/test/warehouse/`, `apps/api/src/test/lib/stock-ledger.opname-freeze.test.ts`, `apps/api/src/test/lib/stock-document-number.test.ts`, `apps/api/src/test/inventory/fg/stock/`, `apps/api/src/test/inventory/rm/stock/`; T22 only, on the feature branch after the merge: `packages/shared/src/inventory/fg/stock/import/`, `packages/shared/src/inventory/rm/stock/import/`; any contract fix after the lock goes through `be` and pauses `fe` | `apps/web/` |
| fe | `fe` executor | `feature/stock-opname-gudang-fe` | `apps/web/src/features/warehouse/`, `apps/web/src/app/(application)/warehouse/`, `apps/web/src/features/inventory/fg/stock/import/`, `apps/web/src/features/inventory/rm/stock/import/`, `apps/web/src/app/(application)/inventory/fg/stock/import/`, `apps/web/src/app/(application)/inventory/rm/stock/import/`, `apps/web/src/test/warehouse/`, `apps/web/src/test/inventory/fg/stock/import/`, `apps/web/src/test/inventory/rm/stock/import/`, `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/test/rbac/permission-selection.test.ts`, `apps/web/src/test/layout/sidebar.permissions.test.ts` and `apps/web/src/test/layout/navigation-search.test.ts` (assertions that T16 and T19 change; approved during the run, L055); wiring (§6.3): `apps/web/src/routeTree.gen.ts`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts` | `apps/api/`, `packages/` |
| docs | Orchestrator (ARC) | `feature/stock-opname-gudang`, after the tracks merge | `docs/modules/warehouse/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md`, Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | Orchestrator session as QA (solo) | `feature/stock-opname-gudang`, after the records commit | `docs/qa/2026-11-22-warehouse-stock-opname.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-22)
- Transport: `orca`
- Orchestrator: `claude:opus` (this session, `claude-opus-5-5`)
- Doc author: `claude:opus`
- Doc reviewer: `codex:gpt-6-luna`, effort `high`
- Main executor (contract; solo: also `be`): `claude:sonnet`
- Parallel executors: `be = claude:sonnet (main executor); fe = agy:gemini-4-neon-high, then claude:sonnet from T30 (user, 2026-11-23, AGY quota reached)` (Orca agent `antigravity`; flag `--dangerously-skip-permissions` approved by the user for the `fe` track worktree only, start bundle 2026-11-22; O3 smoke test pass on `orca` 2026-11-22, no flag needed there)
- Code reviewer: `codex:gpt-6-luna`, effort `high`
- Review cap: `5`
- Finish: `push + draft PR + CI check`
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-22-warehouse-stock-opname.md` (black box AC1–AC40, AB1–AB9, receipt-flow AC22–AC24; white box BR1–BR27, receipt-flow BR17)
- Contract SHA: `a8445ff8f` (T4, 2026-11-22); `053534889` (list `accuracy_pct`, after the fe CODE review r1 W3 F1)
- Fork SHA (track worktrees start here): `a8445ff8f`
- Base commit: `88e79861f` (origin/main, fetched 2026-11-22; no newer merge)
- Environment per track (O3, 2026-11-22; every index had `dbsize` 0):

  | Owner | Worktree | Development DB / `REDIS_DB` | Test DB / `REDIS_DB` | Command scope |
  |---|---|---|---|---|
  | contract (main executor) | `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Stock-Opname-Gudang` | `flamboyan_stock_opname_contract` / 9 | `flamboyan_stock_opname_contract_test` / 7 | migrate, `test:migration`, shared gate |
  | be (main executor) | track worktree `feature/stock-opname-gudang-be` | `flamboyan_stock_opname_be` / 10 | `flamboyan_stock_opname_be_test` / 8 | `bun run --cwd apps/api test` |
  | fe (AGY) | track worktree `feature/stock-opname-gudang-fe` | none | none | Vitest only |
  | orchestrator O7 | feature worktree, after the `be` track settles | reuses the `be` slot | reuses the `be` slot | baseline verify |

## GitHub

- Milestone: #28
- Issues: contract #400, be #401, fe #402, docs #403, qa #404
- Branch cleanup: ask after merge (repo setting `delete_branch_on_merge` is off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus | `d0ca710bd` → `8b8972b3d` | feature-discovery checklist, `module-documentation` checklist | pass | every BR1–BR27 has an AC; rejecting rules have negative ACs (AC1–AC4, AC6–AC10, AC16–AC18, AC25, AC26, AC31, AC33, AC35); every `ui.md` element names its data and endpoint |
| review-DESIGN | r1 | codex:gpt-6-luna high | `1d88ac9eb` | `codex exec -s read-only` | REVISE, 2 medium | [r1](../reviews/2026-11-22-stock-opname-design-r1.md) |
| review-DESIGN | r2 | codex:gpt-6-luna high | `fa5e6f0c1` | `codex exec -s read-only` | APPROVED, 0 open | [r2](../reviews/2026-11-22-stock-opname-design-r2.md) |
| self-review ARC | – | claude:opus | `8b8972b3d` → `5b82651d8` | feature-plan checklist | pass | every task has Owner, REQUIRED SKILL, Rules, Verification; groups in hand-off order; no path in two tracks; §6.3 wiring files owned once (fe: routeTree, sidebar, permission-scopes); BR1–BR27 and AC1–AC39, AB1–AB9 mapped to T4, T7–T12, T15–T19 Verifications (L007); Consumer rule holds |
| review-PLAN | r1 | codex:gpt-6-luna high | `5b82651d8` | `codex exec -s read-only` | REVISE, 4 medium | [r1](../reviews/2026-11-22-stock-opname-plan-r1.md); fixes `92b1375b5`, lessons L245–L247 |
| review-PLAN | r2 | codex:gpt-6-luna high | `92b1375b5` | `codex exec -s read-only` | REVISE, 1 medium | [r2](../reviews/2026-11-22-stock-opname-plan-r2.md); fix `2dffe5bdb` |
| review-PLAN | r3 | codex:gpt-6-luna high | `2dffe5bdb` | `codex exec -s read-only` | APPROVED, 0 open | [r3](../reviews/2026-11-22-stock-opname-plan-r3.md) |
| start bundle | – | user | `34b5a5cf9` | AskUserQuestion | approved | docs + plan approved, BR3/BR8/AC38/AC39 and A1–A9 shown; mode 1; AGY flag approved for `fe` |
| smoke O3 | – | claude:sonnet (Orca 1.4.268, Claude 2.1.311) | throwaway `so-probe-sonnet` | worker probe (`transports.md` §4) | pass | file, `bun --version` 1.3.14, `git status`, `pg_isready`, `redis-cli ping`, commits `2e53440ae`, `aac3c1514`, `worker_done`, no file left |
| smoke O3 | – | antigravity:gemini-4-neon-high (Orca 1.4.268, AGY 1.5.14) | throwaway `so-probe-agy` | worker probe (`transports.md` §4) | pass | same commands exit 0, commits `944487cd1`, `f8c2f034d`, `worker_done`, no file left, no permission prompt |
| contract | T4 phase A | claude:sonnet (orca) | `6f84ca52b` → uncommitted | `prisma validate`, `prisma format` | checkpoint | `schema.prisma` only; unrelated format hunks reverted (L182) |
| contract | T4 migrate | claude:opus (orchestrator) | uncommitted | `prisma migrate diff --from-config-datasource --to-schema` (L085) | 0 | `20261122134118_stock_opname` (renamed `20261122150000_stock_opname` at the first main merge and `20261122160000_stock_opname` at the second); two unintended `DROP INDEX prqc_reject_replace_*` found, removed in phase B |
| contract | T4 phase B | claude:sonnet (orca) | `6f84ca52b` → `a8445ff8f` | migrate deploy dev and test, `test:migration` (309 pass), shared gate (1770 pass), `check:parity`, turbo typecheck api+web | succeeded | two worker questions answered: exact CHECK list test (L148), `mapResponse` caller fix (L115); orchestrator recheck: checksum = `shasum` on both DBs, 0 `DROP`, `bun test packages/shared/src/warehouse packages/shared/src/rbac` 189 pass. Deviation: count rows and preview valid rows carry `entity_type` (api.md update in T23) |
| fan-out O5 | – | claude:opus (orchestrator) | `a8445ff8f` | `orca worktree create --base-branch a8445ff8f` (be, fe); `bun install`; be env + migrate deploy dev/test + generate + build; fe generate + build; `codegraph init` | 0 | worktrees `Stock-Opname-Gudang-BE` (`feature/stock-opname-gudang-be`), `Stock-Opname-Gudang-FE` (`feature/stock-opname-gudang-fe`) |
| launch | T7–T13 | claude:sonnet (orca) | `a8445ff8f` → running | `worker-start` dispatch `ctx_c31788cc6981` | running | spec: session scratchpad `be-track.md`; unit up to the security checkpoint |
| launch | T15–T20 | antigravity:gemini-4-neon-high (orca) | `a8445ff8f` → running | `worker-start` dispatch `ctx_aad407d4c81f` | running | spec: session scratchpad `fe-track.md`; unit up to the security checkpoint |
| question | T16, T19 | antigravity:gemini-4-neon-high (orca) | running | `ask` msg_83dbd53dc523 | answered | layout tests added to `fe` ownership (L055 gap in the plan); "Stock Opname" is a sibling right after "Gudang" in Data master, Gudang stays a leaf (its `orScoped` gating); `ui.md` wording aligned in T23 |
| be | T7–T13 | claude:sonnet (orca) | `a8445ff8f` → `826603ec8` | gate, `test src/test/warehouse/ src/test/lib/ src/test/inventory/` (1660 pass), `check:parity` | checkpoint | commits `41af51b6b`, `1620e3635`, `9fc8abbd6`, `cad979355`, `c71333231`, `be16b78d5`, `826603ec8`; security evidence `docs/reviews/2026-11-22-stock-opname-be-security.md` (0 high, 3 medium, 7 low); orchestrator recheck: `decision.service.test.ts` + `stock-ledger.opname-freeze.test.ts` 34 pass; reflog: commits and one `reset: moving to HEAD`, no checkout |
| disposition | T13 | claude:opus (orchestrator) | `826603ec8` | review of the evidence file | – | accepted M1 (legacy receipt reversal bypasses the freeze; design listed only `postStockEntries` callers, L181), M2, M3, L1–L5, L7(b); rejected L7(a) (preview is a dry run, R002); L6 → user extended BR10, AC40 (`b4e120874`) |
| launch | T13 continuation | claude:sonnet (orca) | `826603ec8` → running | `send` dispatch `ctx_1d61a97973f6` | running | ownership extension: `purchase/po/receipt/receipt.service.ts`, `src/test/purchase/receipt/`, `src/test/setup.ts`, `src/test/qc/handover/handover.opname-freeze.test.ts` |
| be | T13 continuation | claude:sonnet (orca) | `826603ec8` → `b391d6b75` | gate, track tests incl. `src/test/purchase/receipt/` and `src/test/qc/handover/` (1768 pass), `check:parity` | succeeded | fixes `432c40008`..`f7afcbf74`, evidence `b391d6b75` (dispositions, re-review); orchestrator recheck: receipt, handover-freeze, stock-opname tests 167 pass. Open: evidence says `Status: CLOSED`, `check:security` needs `Status: PASS` (spec wording, orchestrator error); fixed with the CODE review fix dispatch |
| review-CODE be | r1 | codex:gpt-6-luna high | `b391d6b75` | `codex exec -s read-only`, 5 slices | REVISE, 3 medium open (S2), 2 low | [code-be-r1](../reviews/2026-11-22-stock-opname-code-be-r1.md); S1, S3, S4, S5 APPROVED; lesson L248 |
| fe | T15–T20 | antigravity:gemini-4-neon-high (orca) | `a8445ff8f` → `455093293` | gate (402 logic files), `test:ui src/test/warehouse` (9 files), verify-greps 0 hits, `check:parity` 0 errors | checkpoint | commits `93ac6e26c`..`f19fbd32f`, evidence `455093293` (2 medium, 1 low); orchestrator recheck: `test:logic` and `test:ui src/test/warehouse/stock-opname` 15 + 13 pass; reflog: commits and one `reset: moving to HEAD`, no checkout |
| disposition | T20 | claude:opus (orchestrator) | `455093293` | review of the evidence file | – | all three accepted as proposed; `Status: PASS` required |
| launch | T20 continuation | antigravity:gemini-4-neon-high (orca) | `455093293` → running | `send` to dispatch `ctx_aad407d4c81f` | running | spec: session scratchpad `fe-continuation.md` |
| be | fix r1 | claude:sonnet (orca) | `b391d6b75` → `39201dd62` | gate, track tests (1775 pass), `check:parity` | succeeded | commits `557683bdb`, `1d3db09bb`, `ce3abccbc`, `2140cda60`, `39201dd62`; evidence `Status: PASS`; orchestrator recheck: stock-opname + slug tests 141 pass. Worker note: one RED run piped to grep (L110). Count CSV now has `item_id` (api.md in T23) |
| review-CODE be | r2 | codex:gpt-6-luna high | `39201dd62` | `codex exec -s read-only`, delta slice | BLOCKED, 0 findings | reviewer could not see RED evidence (author prompt gap, L003); orchestrator RED run: new tests on pre-fix `b391d6b75` in a temp worktree → 7 fail (F1, F2, F3 ×3, F4, AC14 template), 91 pass |
| review-CODE be | r2 retry | codex:gpt-6-luna high | `39201dd62` | same, with `red-evidence.txt` | APPROVED, 0 open | [code-be-r2](../reviews/2026-11-22-stock-opname-code-be-r2.md); track be CODE gate closed |
| fe | T20 continuation | antigravity:gemini-4-neon-high (orca) | `455093293` → `bc1c5c458` | gate (402 logic files), `test:ui src/test/warehouse` (58 tests), verify-greps 0 hits, `check:parity` | succeeded | fixes `f4df14b8f`, `6e43717ca`, `28e1bcf96`; evidence `Status: PASS`; orchestrator recheck: `test:ui src/test/warehouse/stock-opname` 18 pass. Visual check pending (browser after merge) |
| review-CODE fe | r1 | codex:gpt-6-luna high | `bc1c5c458` | `codex exec -s read-only`, 4 slices | REVISE, 7 medium (two high lowered to medium), 2 low | [code-fe-r1](../reviews/2026-11-22-stock-opname-code-fe-r1.md); all accepted |
| fe | fix r1 | antigravity:gemini-4-neon-high (orca) | `bc1c5c458` → `84fb6414b` | gate, `test:ui src/test/warehouse`, verify-greps, `check:parity` | succeeded | items 1–4, 6–9 (`30fc17fb7`, `84fb6414b`); item 5 blocked by the contract gap (list `accuracy_pct`); orchestrator recheck: stock-opname logic 22 pass, UI 29 pass |
| merge | feature → fe | claude:opus (orchestrator) | `84fb6414b` → `ac1e2739c` | `git merge --no-ff feature/stock-opname-gudang` | 0 | brings the be track and contract `053534889`; web typecheck: 2 expected fixture errors (`accuracy_pct`), fixed in item 5 |
| merge O7 | be track | claude:opus (orchestrator) | `39201dd62` → `35387f232` | `git merge --no-ff feature/stock-opname-gudang-be` | 0 | no conflict; fe track merges after its CODE gate |
| contract change | list accuracy | claude:sonnet (orca) | `a9204631e` → `053534889` | shared tests (53), shared gate (1772), API stock-opname tests (140), API gate, build, `check:parity` | succeeded | `accuracy_pct` (required, nullable) on the list row, one grouped query, shared helper with the detail summary; RED recorded; orchestrator recheck: shared stock-opname schema tests 35 pass. `fe` item 5 waits for the merge into its branch (flow §6.2) |
| fe | item 5 | antigravity:gemini-4-neon-high (orca) | `ac1e2739c` → `3f33cb401` | gate (403 logic files), `test:ui src/test/warehouse` (70 tests), verify-greps, `check:parity` | succeeded | "Akurasi" replaces "Toleransi"; RED recorded; orchestrator recheck: list test 6 pass, web typecheck exit 0 |
| review-CODE fe | r2 | codex:gpt-6-luna high | `3f33cb401` | `codex exec -s read-only`, delta `bc1c5c458..3f33cb401 -- apps/web/`, 2 slices, RED evidence files given | APPROVED, 0 open | [code-fe-r2](../reviews/2026-11-22-stock-opname-code-fe-r2.md); track fe CODE gate closed |
| merge O7 | fe track | claude:opus (orchestrator) | `3f33cb401` → `26cb61e78` | `git merge --no-ff feature/stock-opname-gudang-fe` | 0 | no conflict |
| be | T22 | claude:sonnet (orca) | `26cb61e78` → `79ae8a3cc` | `rg` (no hit), shared gate (1763), turbo typecheck api+web, `check-parity --strict` | succeeded | 4 files removed with `git rm`; contract SHA `79ae8a3cc`; orchestrator recheck: `rg` exit 1, `check-parity --strict` 0 error 0 warn |
| docs | T23 | claude:opus (orchestrator) | `79ae8a3cc` → `e418b73d8` | `postman:validate` | 0 | module docs `implemented` with the build changes (item_id, accuracy_pct, 429, 409, receipt guard), ui.md sidebar wording, access-scope ui.md, modules index, PRD `implemented`, product vocabulary, Postman folder "Stock Opname" (16 items), import items removed |
| verify O7 | baseline (pre-merge) | claude:opus (orchestrator) | `5c98e278a` | `backend-verify.ts`, `--only migration-test` | 0 | 11/11 steps, migration test ok; superseded: origin/main moved to `339a1e2ed` |
| merge | origin/main | claude:opus (orchestrator) | `5c98e278a` → `d2ae0b4b8` | `git merge --no-ff origin/main` | conflict in `docs/lessons/README.md` only | lessons renumbered L223–L229 → L242–L248 with every citation (merge procedure); migration renamed `20261122150000_stock_opname` after main `20261122140000`; contract DBs recreated, deploy ok, no drift beyond raw-SQL partial indexes; `lessons merge-check` and `check` ok |
| verify O7 | baseline | claude:opus (orchestrator) | `d2ae0b4b8` | `backend-verify.ts` (11/11, API 6936 pass, shared 1767 pass), migration test, web `check`, `test:logic` (3534), `test:ui` (2467), `build`, route tree clean, verify-greps (0 hit, 6158 lines), `check:security` base `339a1e2ed` | 0 | `security-quality: PASS (145 changed files, 2 security scope(s))`; evidence Re-review update dispatched to be (`ctx_bab18668bf15`) and fe (`ctx_97ccba73cf29`) |
| evidence | be, fe | claude:sonnet, antigravity:gemini-4-neon-high (orca) | `f7e60ddf1`, `51118fac9` → merged `3097099f5`, `d85be787f` | `check:security` base `339a1e2ed` | 0 | same line `security-quality: PASS (145 changed files, 2 security scope(s))`; Re-review lines match |
| review-CODE branch | r1 | codex:gpt-6-luna high | `d85be787f` | `codex exec -s read-only`, 6 slices (B1 contract lock, B2 RBAC and T22, B3 accuracy change and merge seams, B4 skills, B5 lessons, B6 module docs) | running | `/tmp/stock-opname/code-branch-r1/` |
| review-CODE branch | r1 | codex:gpt-6-luna high | `d85be787f` | 6 slices | REVISE: B1–B3 APPROVED; B4 3 medium 1 low, B5 3 low, B6 4 medium 1 low | [code-branch-r1](../reviews/2026-11-22-stock-opname-code-branch-r1.md); fixes `2d4cf4f10` (B5 F3 rejected) |
| review-CODE branch | r2 | codex:gpt-6-luna high | `2d4cf4f10` | delta | REVISE: 1 medium, 4 low | [code-branch-r2](../reviews/2026-11-22-stock-opname-code-branch-r2.md); fixes `aaf5c2b74` |
| merge | origin/main (PR #399 warehouse transfer) | claude:opus (orchestrator) | `aaf5c2b74` → `1272938bb` | `git merge --no-ff origin/main` | 19 conflicts resolved | additive unions (RBAC, scopes, route mounts, setup.ts, enums `TRF` then `SO`, CHECK list); `warehouse.service.ts` takes main's update flow with the opname role guard re-inserted; reserved slugs `transfer`, `stock-opname`, `dalam-perjalanan`; lessons renumbered L237–L243 → L242–L248; migration renamed `20261122160000_stock_opname`; DBs recreated, deploy ok, no drift |
| decision | sidebar, access | user | `1272938bb` → `ef5fe25b5` | AskUserQuestion | – | "Stock Opname" is a child of the group "Gudang"; the opname keys join `WAREHOUSE_ACCESS_REQUIRED_KEYS` (BR26, AC36 revised) |
| be | integration with transfer | claude:sonnet (orca) | `ef5fe25b5` → `df5613a11` | shared gate (1836), API gate, API tests warehouse+lib (836), build, `check:parity` | succeeded | cross-module test replaced; transfer freeze tests; transfer uses the shared allocator (exhaustion code now `STOCK_DOCUMENT_SEQUENCE_EXHAUSTED`); opname keys in the list; orchestrator mutation check: guard disabled → 2 transfer-freeze tests fail |
| launch | fe integration with transfer | antigravity:gemini-4-neon-high (orca) | `df5613a11` (fe fast-forwarded) → running | dispatch `ctx_aef1501b8c35` | running | route tree regenerate, sidebar child, generalized access steps, AC36 tests, parity strict |
| fe | integration with transfer | antigravity:gemini-4-neon-high (orca) | `df5613a11` → `fc40ea475` | web gate (3627), `test:ui` rbac+layout+warehouse, verify-greps, `check-parity --strict` | succeeded | route tree regenerated; 3 fixtures of PR #399 approved outside ownership; sidebar child; generalized access steps; orchestrator recheck: RBAC UI tests 30 pass; merged `17de65cc7` |
| verify O7 | baseline | claude:opus (orchestrator) | `17de65cc7` | backend-verify, migration test, web check/logic/ui/build, verify-greps | backend 1 step red | migration test asserted the enum list without `TRF` (fixed `e7cb4d3cb` by the be owner); 2 forecast-group `member caps` tests timed out under full-suite load, pass alone (18/18) |
| verify O7 | baseline rerun | claude:opus (orchestrator) | `e7cb4d3cb` | backend-verify (11/11, API 7414 pass), migration test (337 pass) | 0 | `security-quality: PASS (160 changed files, 2 security scope(s))`; web evidence of `17de65cc7` reused (the fix touched one API test file) |
| review-CODE branch | r3 | codex:gpt-6-luna high | `e7cb4d3cb` | 4 delta slices | REVISE: C1, C2 APPROVED; C3 1 medium, C4 1 medium | [code-branch-r3](../reviews/2026-11-22-stock-opname-code-branch-r3.md); fixes `050f1ee33`, lesson L249 |
| review-CODE branch | r4 | codex:gpt-6-luna high | `050f1ee33` | delta | APPROVED, 1 low open | [code-branch-r4](../reviews/2026-11-22-stock-opname-code-branch-r4.md) |
| merge | fe QA fixes | claude:opus (orchestrator) | `4897418d7`..`c116ac298` → merged | `git merge --no-ff feature/stock-opname-gudang-fe` | 0 | QA1 focus (count cell as top-level component with a stable context), QA2 placeholder "—", QA3 dialog bodies, QA4 two decimals; orchestrator recheck: detail UI tests 14 pass |
| be | QA5 | claude:sonnet (orca) | `44b6922a8` → `6af33e4a2` | API gate, tests (2190 pass) | succeeded | freeze message names the Warehouse; orchestrator recheck: freeze tests 11 pass |
| review | BR17 design+plan r1, r2 | codex:gpt-6-luna high | `3e8b92f9d`, `66000a23d` | `codex exec -s read-only` | r1 REVISE (1 medium, 2 low), r2 only 1 low (counts as APPROVED) | `docs/reviews/2026-11-23-purchase-warehouse-access-design-plan-r1.md`, `-r2.md` |
| be | T29 | claude:sonnet (orca) | `2f9705eea` → `abd229e0c` | shared gate (1840), API gate, purchase+rbac tests (1274), build, parity | succeeded | PO write keys and the draft bundle drop `warehouse:read`; lookup with both guards; orchestrator recheck: lookup tests 5 pass |
| launch | T30 | antigravity:gemini-4-neon-high (orca) | `abd229e0c` (fe fast-forwarded) → running | dispatch `ctx_2bba7e8a3b0a` | running | Tandai Tiba reads the lookup; `canArrive` without a Warehouse key; tests for AC22, AC24 |
| launch | T30 | antigravity:gemini-4-neon-high (orca) | `abd229e0c` | dispatch `ctx_2bba7e8a3b0a` | stopped | AGY quota reached ("Individual quota reached", reset in about 1h18m) after part of item 1, uncommitted; worker stopped and its terminal closed |
| launch | T30 | claude:sonnet (orca) | `abd229e0c` → running | dispatch `ctx_7b987f3d7ab3` | running | executor change by the user; continues from the uncommitted item 1 |
| fe | T30 | claude:sonnet (orca) | `abd229e0c` → `a6e3afaa0` | web gate (3626), test:ui purchase+qc+layout+rbac (999), verify-greps, `check-parity --strict` | succeeded | kept the AGY item 1 after review; RED recorded for items 1 and 2; worker note: one `sed -i` on `routes.wizard.test.ts` (checked by the next review round); orchestrator recheck: tracking + QC incoming UI tests 227 pass, no Warehouse key check left in purchase or QC incoming features |
| docs | T31 | claude:opus (orchestrator) | merged fe → records | – | – | receipt-flow BR17, AC22–AC24, lookup `implemented`; AC36 sentence split (branch review r4 F1) |
| verify O7 | baseline | claude:opus (orchestrator) | `582732063` | backend-verify (11/11, API 7419 pass), migration test (337), web check/logic (3626)/ui (2587)/build, verify-greps | 0 | `security-quality: PASS (191 changed files, 2 security scope(s))` |
| review-CODE branch | r5 (cap) | codex:gpt-6-luna high | `582732063` | 4 delta slices | REVISE: E2, E3 APPROVED; E1 1 medium; E4 1 medium, 2 low | [code-branch-r5](../reviews/2026-11-23-stock-opname-code-branch-r5.md); fixes `307178c0d` (docs), `59c9febce` (lookup cap 100, be) |
| review-CODE branch | r6 (fix-only) | codex:gpt-6-luna high | `bfd009826` | delta of the r5 fixes | APPROVED, 0 open | [code-branch-r6](../reviews/2026-11-23-stock-opname-code-branch-r6.md); CODE review loop closed |
| gate security | revision | claude:opus (orchestrator) | `06480f1f6` | `check:security` from the merge base | PASS | both evidence files `Status: PASS`; `security-quality: PASS (193 changed files, 2 security scope(s))`; lows R1, F1 by design, R2, R3 rejected with evidence, F2 info |
| qa | live recheck | claude:opus (orchestrator as QA) | `06480f1f6` | Orca browser on the track database | PASS | QA1 re-check BB52 PASS; state rows BB55, BB57–BB60 PASS (screenshots 15–21); Q7 low: `ui.md` States promised a toast, the dialogs use their error Alert, doc corrected; no incident, no lesson (doc wording only) |
| qa | report | claude:opus (orchestrator as QA) | `06480f1f6` → report commit | `docs/qa/2026-11-22-warehouse-stock-opname.md`: BB1–BB65, WB1–WB34 | PASS, user black box sign-off pending | written by a subagent, checked by the orchestrator; Q1–Q7 closed |
| self-review BE | T13 | claude:sonnet (orca) | `b391d6b75` | `backend-security-review` checklist; gate; track tests (1768 pass); `check:parity` | pass | the T13 continuation row above; evidence `docs/reviews/2026-11-22-stock-opname-be-security.md`; label row added at QA time |
| self-review FE | T20 | antigravity:gemini-4-neon-high (orca) | `bc1c5c458` | `frontend-security-review` checklist; gate; `test:ui src/test/warehouse` (58); verify-greps 0; `check:parity` | pass | the T20 continuation row above; evidence `docs/reviews/2026-11-22-stock-opname-fe-security.md`; label row added at QA time |
| self-review QA | T27 | claude:opus (orchestrator as QA) | `bdd9700d8` | QA checklist (`docs/qa/README.md`): every AC, AB, and BR has a row; 158 cited test titles found in the code; both security evidence files PASS; no high or medium finding open | pass | Q6 severity set to medium (the README allows only high, medium, low) |
