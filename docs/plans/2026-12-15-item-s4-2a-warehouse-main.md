# Plan: item slice S4-2a — main Warehouse mark and the Purchase destination

Date: 2026-12-15 · Branch: `feature/item-s4-2-qc` (flow §2.0) · Tier: Full
Modules: [warehouse supply](../modules/warehouse/supply/README.md) ([ui](../modules/warehouse/supply/ui.md),
[api](../modules/warehouse/supply/api.md), [data](../modules/warehouse/supply/data.md),
[flow](../modules/warehouse/supply/flow.md)), [purchase po-qc-items](../modules/purchase/po-qc-items/README.md) (BR13
reader part, BR35 guard part; [api](../modules/purchase/po-qc-items/api.md), [data](../modules/purchase/po-qc-items/data.md))

Order: plan 1 of 3, runs first. Then [S4-2b](2026-12-15-item-s4-2b-qc-warehouse.md) (needs this plan merged into the
branch), then [S4-2c](2026-12-15-item-s4-2c-qc-warehouse-reject.md). The three plans run in order on one branch. Whether
PR-A ships alone to `staging` is a user choice at the start bundle (flow.md → Delivery (S4-2): "Can merge alone: yes").

## Change brief

Phase P1 of S4-2 ([po-qc-items flow.md → Delivery (S4-2)](../modules/purchase/po-qc-items/flow.md#delivery-s4-2)). A
Warehouse gets the main mark "Gudang Utama RM" or "Gudang Utama FG": one holder per mark, one mark per Warehouse, an
atomic move, no mark from the migration (supply BR9–BR11). A main Warehouse is never the receiver of a supply relation,
and it cannot go to the trash, lose the type of its mark, or change its stock role (supply BR12, BR13). Exactly one
Warehouse has the role QC_INCOMING (po-qc-items BR35, create and role guard). The destination option readers of Purchase
and QC list only the two main Warehouses (po-qc-items BR13 reader part, AC46). Detail Gudang shows the badge and the
action "Jadikan Gudang Utama"; the shipment sheet shows the main RM Warehouse read only. Migration M1
`warehouse_main_mark_qc_guard` adds one nullable column, one partial unique per mark, one CHECK, and the one-QC-Warehouse
partial unique with a pre-check; it writes no row ([supply data.md → Main mark](../modules/warehouse/supply/data.md#main-mark-s4-2),
[po-qc-items data.md → One QC Warehouse](../modules/purchase/po-qc-items/data.md#one-qc-warehouse-s4-2)). Design: DESIGN
review closed APPROVED at `b8124d3e3` ([record](../reviews/2026-12-15-item-s4-2-design-r1.md)). Inspected model:
`Warehouse` (`apps/api/prisma/schema.prisma:887-933`). Non-goals: the shipment save checks of BR13 and BR34 and every
QC posting (S4-2b); production output to the main FG holder (constraint note only, flow.md → Rollout (S4-2)). BR22
stays: an item PO still gets no shipment until S4-2b merges.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. One holder holds every position
(mikaeladityan.99@gmail.com, GitHub `mikaeladityan`); the orchestrator session asks the boundary question at each hand-off.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan.99@gmail.com | T1–T3 | Ready stops passed (S4-2 delta `10a484094`, scope addition `f7541ccf9`); SA hand-off notes in po-qc-items README `## Ready` | ARC |
| ARC | mikaeladityan.99@gmail.com | T4–T6, T20–T22 | Start bundle approved, `self-review ARC` row, contract SHA (T4) with the shared gate green. After both tracks: `main_kind` required (T20), records (T21) | BE, FE; after T21: QA |
| BE | mikaeladityan.99@gmail.com | T7–T13 | `be` tasks in the ledger, affected tests and API type check green, security evidence, track merged into the branch | ARC |
| FE | mikaeladityan.99@gmail.com | T14–T19 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, track merged into the branch | ARC |
| QA | mikaeladityan.99@gmail.com | T23–T26 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2, in the QA
holder's session. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/warehouse/supply/README.md` (BR9–BR13, AC16–AC24, AB7–AB9), `docs/modules/warehouse/supply/ui.md` (Revision 2026-12-15), `docs/modules/purchase/po-qc-items/README.md` (BR13, BR35), `docs/modules/purchase/po-qc-items/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stops recorded 2026-12-15 (`10a484094`, `f7541ccf9`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off notes (po-qc-items README `## Ready`) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off notes at `10a484094` and `f7541ccf9`; next ARC. SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma` (`Warehouse.main_kind`, N1), `apps/api/prisma/migrations/<ts>_warehouse_main_mark_qc_guard/migration.sql` (N1); `packages/shared/src/warehouse/warehouse.schema.ts` (`main_kind` optional on `ResponseWarehouseSchema`, `RequestWarehouseMainSchema`, `WAREHOUSE_ERROR_CODE`, N5, N6), `packages/shared/src/warehouse/warehouse.main.schema.test.ts` (new) | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D02, D11, D13, H01, H07 | One contract-lock commit (L111), two phases (`orchestrator` O4): schema edit → `migrate dev --create-only` by the orchestrator → SQL reviewed against supply `data.md` → Main mark and po-qc-items `data.md` → One QC Warehouse (no `UPDATE`, no `DROP`; the `DO` pre-check raises with the slugs when two QC_INCOMING rows exist). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`. Then `cd packages/shared && bun test src/warehouse` (fails first: strict body `{ main_kind }` refuses `null`, an unknown key, and another value; the response parses with and without `main_kind`); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green (additive lock, L212, L247). Rehearsal of M1 on a clone of the dev DB (memory: production DB never reset) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md` greps (N2), every endpoint of supply `api.md` → Main mark has a consumer in supply `ui.md` | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off: contract SHA, next BE and FE. ARC stops until T13 and T19 | T4, T5 |
| T7 | be | BE | tests | `apps/api/src/test/migration/warehouse-main-mark.migration.test.ts` (new), `apps/api/src/test/fixtures/qc-warehouse.ts` (new, `ensureQcWarehouse`), `apps/api/src/test/fixtures/main-warehouse.ts` (new, `setMainWarehouse`), the N3 part 1 files under `apps/api/src/test/{migration,lib,forecast,inventory}/` | `backend-database`, `backend-testing` | D13, T03 | First `be` task. AC24 migration test: every Warehouse column keeps its value and no row holds a mark; a second QC_INCOMING row (live or trashed) fails with `warehouses_one_qc_incoming_key`; a mark on a trashed, non-STANDARD, or wrong-type row fails with 23514 `warehouses_main_kind_check`; a second holder of one mark fails with `warehouses_one_main_per_kind_key`; the pre-check stops on two QC_INCOMING rows. The N3 part 1 files create Q through `ensureQcWarehouse` (same assertions). `bun run --cwd apps/api test:migration` green; `bun run --cwd apps/api test src/test/lib src/test/forecast src/test/inventory` green; `bun run --cwd apps/api typecheck` shows no error in these files | T6 |
| T8 | be | BE | tests | the N3 part 2 files under `apps/api/src/test/{warehouse,purchase,qc}/` | `backend-testing` | T03 | The N3 part 2 files create Q through `ensureQcWarehouse`; a test that needs a second QC_INCOMING row now asserts 409 `WAREHOUSE_QC_INCOMING_EXISTS` or is removed with the rule it proved named in the commit (L234). `bun run --cwd apps/api test src/test/warehouse src/test/purchase src/test/qc` green; `bun run --cwd apps/api typecheck` shows no error in these files | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/warehouse/warehouse.{service,shared}.ts`, `apps/api/src/test/warehouse/warehouse.main.service.test.ts` (new), `apps/api/src/test/warehouse/warehouse.supply.service.test.ts`, `apps/api/src/test/warehouse/transfer/transfer.route-check.service.test.ts` | `backend-database`, `backend-testing` | D09, D12, D13, D14, S10 | Tests fail first: AC16 (set on A, move to B; one holder); AC17 (FG mark on an RM-only row, RM mark on Q, on a trashed row, second mark on H → 422 `WAREHOUSE_MAIN_INVALID`); AC21 (target with "Dipasok dari" → 409 `WAREHOUSE_HAS_SUPPLY` naming C, then passes); AC20 (relation save names a holder as receiver from either side → 400 `WAREHOUSE_SUPPLY_INVALID`; the holder may supply); AC23 (trash, type removal, role change of a holder → 409 `WAREHOUSE_MAIN_LOCKED`; after the move the trash passes); AC22 regression (REJECT on the REVERSE route into the holder passes, GOOD refused with 400 `STOCK_TRANSFER_ROUTE_INVALID`); BR35 (create or role change to QC_INCOMING while one exists → 409 `WAREHOUSE_QC_INCOMING_EXISTS`; the P2002 maps to it); repeat move → 200 with no write. Held-lock races (L381, N7): AC18 two moves to B and C end with one holder; a move and a relation save that names the target serialize on the row lock. `bun run --cwd apps/api test src/test/warehouse` green; `bun run --cwd apps/api typecheck` shows no error in these files | T8 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/warehouse/warehouse.{route,controller,schema}.ts`, `apps/api/src/test/warehouse/warehouse.main.routes.test.ts` (new), `apps/api/src/test/warehouse/warehouse.routes.test.ts`, the N5 literal fixtures under `apps/api/src/test/warehouse/` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S05, S14, H06 | Tests fail first, through the route (L558): 401; 403 without `warehouse:update`, and for a token with `warehouse:read:a` and `warehouse:update` (all scope needed, AC19); 403 for an act-as session (S14); body `{ main_kind: null }` and an unknown key → 422 `VALIDATION_ERROR` (AC19: no request clears a mark); 404 for the system row and a slug out of scope; 200 returns `ResponseWarehouseSchema` with `main_kind`; activity log of the new and the old holder (S02); `GET /api/app/warehouse` and `/:slug` carry `main_kind`; `PUT` and `POST` drop a `main_kind` key (L216). Every literal `ResponseWarehouseSchema` fixture in the API tests carries `main_kind` (N5, L121). `bun run --cwd apps/api test src/test/warehouse` green; `bun run --cwd apps/api typecheck` green | T9 |
| T11 | be | BE | service | `apps/api/src/lib/warehouse-destination.ts` (holder reader, N4), `apps/api/src/modules/application/qc/internal/destination-warehouse.shared.ts`, `apps/api/src/test/lib/warehouse-destination.test.ts`, `apps/api/src/test/purchase/tracking/tracking.destination-warehouses.test.ts`, `apps/api/src/test/qc/incoming/incoming.destination-warehouses.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | A08, D09, S01 | Tests fail first: AC46 (W1 main RM, F1 main FG, W2, F2, Q live → both endpoints list W1 and F1 only, `kind` from `main_kind`); no holder → empty list; a trashed holder cannot exist (CHECK). The reader helper reads one holder by type with an optional `FOR SHARE` and a second read on an empty result (supply `flow.md` → Cross-module readers); unit test of the helper. Same keys and row shape (`purchase:tracking:read`, `qc:incoming:read`). `bun run --cwd apps/api test src/test/lib src/test/purchase/tracking src/test/qc/incoming` green; `bun run --cwd apps/api typecheck` green | T8 |
| T12 | be | BE | self-review | – | `backend-security-review` | – | `bun run --cwd apps/api typecheck` green; `bun run --cwd apps/api test src/test/warehouse src/test/lib src/test/purchase src/test/qc src/test/forecast src/test/inventory src/test/integration src/test/migration` green; security evidence file `docs/reviews/2026-12-15-item-s4-2a-warehouse-main-be-security.md`; ledger row `self-review BE` | T10, T11 |
| T13 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s4-2-qc-a-be` merged into the branch after its CODE track review (codex); next ARC. BE stops | T12 |
| T14 | fe | FE | api-client | `apps/web/src/features/warehouse/{warehouse.service,warehouse.queries,use.warehouse}.ts`, `apps/web/src/test/warehouse/{warehouse.service.test.ts,use.warehouse.test.tsx}` | `frontend-api-client`, `frontend-testing` | FA02, FT02, FQ07 | Tests fail first: `setWarehouseMain(slug, { main_kind })` posts to `/warehouse/:slug/main` (exact call); `useActionSetWarehouseMain` declares `<ResponseWarehouseDTO, ApiClientError, RequestWarehouseMainDTO>` and invalidates the Warehouse list and both details (old and new holder) and the destination option queries of tracking and QC. List loading modes unchanged (supply `ui.md`: no new list). `bun run --cwd apps/web test:logic src/test/warehouse` green; `bun run --cwd apps/web typecheck` shows no error in these files | T6 |
| T15 | fe | FE | form | `apps/web/src/features/warehouse/components/warehouse-main-dialog.tsx` (new), `apps/web/src/features/warehouse/components/{detail-header,warehouse-form-dialog}.tsx`, `apps/web/src/features/warehouse/warehouse.schema.ts`, `apps/web/src/test/warehouse/components/{warehouse-main-dialog,warehouse-form-dialog}.test.tsx` | `frontend-forms`, `frontend-design`, `frontend-testing` | FF02, FS10, DS-F04, DS-N01 | UI tests of the rendered value (L217) fail first, one case per AC clause: "Jadikan Gudang Utama" shows only for a live STANDARD Warehouse without a mark and only with `warehouse:update` and `warehouse:read` (AC16, AC19); the field "Tipe gudang utama" offers only the types of the Warehouse (AC17) and names the current holder with the move text (AC16); 422 `WAREHOUSE_MAIN_INVALID` on the field; 409 `WAREHOUSE_HAS_SUPPLY` shows the supplier names in the dialog (AC21); 409 `CONFLICT` → error toast "Gudang utama sedang berubah, coba lagi"; the Warehouse create and edit form maps 409 `WAREHOUSE_QC_INCOMING_EXISTS` to "Peran stok" with "Gudang QC sudah ada" and stays open (po-qc-items AC47). Literal fixtures carry `main_kind` (N5). `bun run --cwd apps/web test:ui src/test/warehouse` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` shows no error in these files; visual: Detail Gudang dialog "Jadikan Gudang Utama" | T14 |
| T16 | fe | FE | ui | `apps/web/src/features/warehouse/components/{detail,warehouse-info-section,warehouse-network-section,warehouse-supply-dialog}.tsx`, `apps/web/src/features/warehouse/components/table/{columns,row-actions}.tsx`, `apps/web/src/test/warehouse/components/**` | `frontend-ui`, `frontend-design`, `frontend-testing` | DS-G02, DS-M, FU08 | UI tests of the rendered value (L217) fail first: badge "Gudang Utama RM" or "Gudang Utama FG" in the Detail Gudang header and the Gudang list name column (AC16); "Dipasok dari" of a holder shows "Gudang utama tidak dipasok gudang lain" (AC20); the options of "Ubah Gudang yang Dipasok" leave out a holder (AC20); "Hapus" and a type or role edit of a holder → error toast "Pindahkan gudang utama dulu" on 409 `WAREHOUSE_MAIN_LOCKED` (AC23). Literal fixtures carry `main_kind` (N5). `bun run --cwd apps/web test:ui src/test/warehouse` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` shows no error in these files; visual: Gudang list, Detail Gudang tab "Jaringan Pasokan" of a holder | T15 |
| T17 | fe | FE | ui | `apps/web/src/features/purchase/tracking/components/{tracking-shipment-form-body,tracking-shipment-items}.tsx`, `apps/web/src/test/purchase/tracking/tracking-shipment-sheet.test.tsx` | `frontend-ui`, `frontend-testing` | FU08, DS-M | UI tests of the rendered value (L217) fail first: "Gudang tujuan" of the shipment shows the main RM holder read only (AC12 screen part, AC46); no main RM → the field shows "Gudang utama belum diatur", with a link to the Gudang list only for `warehouse:update` (po-qc-items `ui.md` → Shipment sheet); the per-item option of an FG item line lists the main FG holder only. The BR22 message stays (S4-2b removes it). `bun run --cwd apps/web test:ui src/test/purchase/tracking` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` shows no error in these files; visual: PO Tracking shipment sheet | T14 |
| T18 | fe | FE | self-review | – | `frontend-security-review` | – | `bun run --cwd apps/web typecheck` green; `bun run --cwd apps/web build` green; a checklist table in the FE security evidence file maps every Elements row of supply `ui.md` → "Detail Gudang and Gudang list — main mark" and the po-qc-items `ui.md` → "Shipment sheet" rows "Gudang tujuan", and each permission matrix line "set the main mark" and "see the main badge", to its component file and its test or visual check, each PASS or a finding (L230); `bun run check:parity`; security evidence file `docs/reviews/2026-12-15-item-s4-2a-warehouse-main-fe-security.md`; ledger row `self-review FE` | T16, T17 |
| T19 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s4-2-qc-a-fe` merged into the branch after its CODE track review (codex); next ARC. FE stops | T18 |
| T20 | contract | ARC | shared contract | `packages/shared/src/warehouse/warehouse.schema.ts`, `packages/shared/src/warehouse/warehouse.main.schema.test.ts` | `backend-endpoint`, `backend-testing` | H06, L212 | After both tracks merge (L246): `main_kind` becomes required and nullable on `ResponseWarehouseSchema` (N5). `bun run --cwd packages/shared gate` green; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green; `bun scripts/check-parity.ts --strict` green | T13, T19 |
| T21 | docs | ARC | docs | `docs/modules/warehouse/supply/` (BR9–BR13 `implemented`), `docs/modules/purchase/po-qc-items/{README,api,data}.md` (BR35 guard part, M1, reader rows `implemented`), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (`POST /warehouse/:slug/main`, `main_kind` on the Warehouse responses) | `module-documentation` | – | Links resolve; `bun run --cwd apps/api postman:validate`; PRD row S4 shows S4-2a `qa` with `Next: QA`; committed before T24 starts the CODE branch review | T20 |
| T22 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T21 |
| T23 | qa | QA | black box | `docs/qa/2026-12-15-item-s4-2a-warehouse-main.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per supply AC16–AC24 and po-qc-items AC46, AC47 (create and role change part), with negative and permission cases; every row PASS | T22 |
| T24 | qa | QA | white box | `docs/qa/2026-12-15-item-s4-2a-warehouse-main.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per supply BR9–BR13 and po-qc-items BR13 (reader part), BR35 (guard part) with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED`, started only after the T21 records commit and the QA baseline (`backend-verify`, `frontend-verify`, O7 step 1) | T22 |
| T25 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` (codex) | T23, T24 |
| T26 | qa | QA | hand-off | `docs/qa/2026-12-15-item-s4-2a-warehouse-main.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (PR shape from the start bundle, N8: push + draft PR to `staging` + CI check when PR-A ships alone; else the branch continues with S4-2b), end stop to the user. QA stops | T25 |

Notes (only decisions a skill template cannot show):

- N1 (migration M1). Present: `schema.prisma:887-933` (`Warehouse`), `:892` (comment of CHECK
  `warehouses_qc_incoming_type_check`), `:932` (`warehouses_one_in_transit_key`, the partial unique precedent). Change
  (T4): `main_kind WarehouseType?` with `@@unique([main_kind], where: raw("main_kind IS NOT NULL"), map:
  "warehouses_one_main_per_kind_key")`; CHECK `warehouses_main_kind_check` and the `DO` pre-check are hand-written in the
  create-only SQL; `warehouses_one_qc_incoming_key` on `(stock_role) WHERE stock_role = 'QC_INCOMING'` (live and trashed
  rows, BR35). The migration name takes a timestamp after the newest `staging` migration at lock time (today the newest
  on the branch is `20261214140100_po_line_sku_snapshot_length`). After #930 merges and `origin/staging` is merged, rename
  it when a newer `staging` migration sorts after it (L138), then rerun `test:migration`.
- N2 (plan-checks greps, run 2026-12-15). L148: no exact-object test of a warehouse error code exists (codes are
  string literals in `warehouse.service.ts`); `packages/shared/src/rbac/permissions.test.ts:524-529` lists the legacy
  warehouse keys exactly, and this plan adds no key. L137/L290: no seed or script creates a QC_INCOMING row
  (`apps/api/prisma/seed*`, `apps/api/scripts`, `scripts`: no hit); `resetDatabase()` (`apps/api/src/test/setup.ts:195-199`)
  needs no new step for a column. L055/L174: the destination option tests outside `warehouse` →
  `apps/api/src/test/{purchase/tracking/tracking.destination-warehouses,qc/incoming/incoming.destination-warehouses}.test.ts`
  (T11), web `apps/web/src/test/qc/incoming/use.destination-warehouse-options.test.tsx` (reads the mocked list, no value
  change needed; checked in T18). L103: every listed component has a caller (`detail-header`, `warehouse-form-dialog`,
  `warehouse-network-section`, `warehouse-supply-dialog`, `tracking-shipment-form-body`, `tracking-shipment-items`).
  L115: no union or enum member is added (`main_kind` reuses `WarehouseType`). L121: N5. L216: `POST /:slug/main` is the
  only writer of `main_kind`; `RequestWarehouseSchema` gets no such field (T10 asserts the drop). L228: no path in two
  ownership rows. L246: N5 (T20). L278, L287, L135, L167: no hit (no script change, no bounded field, no new FE folder,
  no side effect on an existing write).
- N3 (M1 breaks the test fixtures, L137). `resetDatabase()` runs once per test file (`apps/api/src/test/preload.ts:39-51`),
  so a file that creates a QC_INCOMING row in two tests, or two in one test, fails on `warehouses_one_qc_incoming_key`.
  Files with a `stock_role: "QC_INCOMING"` write (29; the design counted 15): part 1 (T7) `forecast/discontinue/discontinue.fixtures.ts`,
  `forecast/forecast.stock.shared.test.ts`, `forecast/stock-condition-availability.test.ts`,
  `inventory/fg/stock/reject/reject.service.test.ts`, `inventory/fg/stock/stock.service.test.ts`,
  `inventory/rm/stock/stock.service.test.ts`, `lib/item-stock-ledger.test.ts`. Also part 1: the migration tests that
  insert Q by SQL. `migration/{qc-incoming.migration,purchase-receipt-flow}.test.ts` insert two QC rows (`:68-69`,
  `:34-35`), so M1 stops on them; `migration/{shipment-arrival.migration,qc-arrival-document.migration,qc-arrival-sj-document.migration,qc-direct-receipt.migration,stock-condition.migration}.test.ts`
  insert one (check each). `integration/{openapi,warehouse.routes}.test.ts` only read the role (no change); part 2 (T8) `purchase/po/po-item-qc.fixture.ts`,
  `purchase/po/po.destination-warehouse.test.ts`, `purchase/tracking/{tracking.destination-warehouses.test,tracking.shipping.fixture}.ts`,
  `qc/incoming/{incoming.coverage.fixture,incoming.destination-warehouses.test,incoming.direct-destination.test,incoming.fixture}.ts`,
  `qc/qc.fixture.ts`, `qc/qc.refresh-statuses.count.test.ts`,
  `warehouse/stock-opname/{count.service,plan.service,stock-opname.routes,tolerance.service}.test.ts`,
  `warehouse/stock/import/import.worker.test.ts`, `warehouse/stock/isolation.test.ts`,
  `warehouse/transfer/{transfer.draft.service,transfer.route-check.service}.test.ts`,
  `warehouse/{warehouse.item-stock-guard,warehouse.opname-guard,warehouse.service,warehouse.supply.service}.test.ts`.
  Helper: `ensureQcWarehouse()` in `apps/api/src/test/fixtures/qc-warehouse.ts` returns the one row or creates it, after
  `ensureSystemWarehouse()` (`apps/api/src/test/fixtures/system-warehouse.ts:8-18`). `setMainWarehouse(kind, warehouseId)`
  writes the mark for tests that need a holder (S4-2b uses it).
- N4 (destination reader). Present: `destination-warehouse.shared.ts:10-24` lists every live STANDARD RM and FG row
  (cap 100); `lib/warehouse-destination.ts:10-15` maps a row to `RM` or `FG`. Change (T11): the list reads live rows with
  `main_kind` set (at most two) and maps `kind` from `main_kind`. The new helper in `lib/` reads the holder of one type,
  optionally `FOR SHARE`, and reads once more on an empty result; S4-2b calls it from the shipment save, `Terima Fisik`,
  and the `Penyerahan` submit. The old-row shipment save keeps its own destination check until S4-2b (BR28 closes it).
- N5 (additive lock, L212, L121). T4 adds `main_kind` as optional on `ResponseWarehouseSchema`; T10 fills it on every
  reader; T20 makes it required and nullable after both tracks. Producers: `warehouse.service.ts`,
  `warehouse/stock-opname/tolerance/tolerance.service.ts`, `warehouse/outlet-supply/outlet-supply.service.ts`. Literal
  fixtures: API `src/test/warehouse/{warehouse.schema,warehouse.routes,warehouse.supply.routes,warehouse.supply-summary.routes}.test.ts`,
  `src/test/warehouse/stock-opname/{tolerance.service,stock-opname.routes}.test.ts`,
  `src/test/warehouse/outlet-supply/outlet-supply.routes.test.ts` (T10); web
  `src/test/warehouse/{warehouse.schema.test.ts,stock-opname/warehouse-opname-section.test.tsx,outlet-supply/outlet-supply-dialog.test.tsx}`
  (T15, T16). Shared tests `warehouse.{supply-summary,supply,stock-role,active-opname}.schema.test.ts` (T4).
- N6 (error codes). Present: the warehouse codes are string literals in `warehouse.service.ts` and the web compares
  literals (`warehouse-supply-dialog.tsx:55`). T4 adds `WAREHOUSE_ERROR_CODE` beside the schema with
  `WAREHOUSE_MAIN_INVALID`, `WAREHOUSE_MAIN_LOCKED`, `WAREHOUSE_QC_INCOMING_EXISTS`, `WAREHOUSE_MAIN_NOT_SET` (used by
  S4-2b), `WAREHOUSE_HAS_SUPPLY`, and `WAREHOUSE_SUPPLY_INVALID`. Messages: supply `api.md` → Error cases (S4-2).
- N7 (races, L381). Two write paths take the mark as a gate: the move and the relation save. One held-lock race each
  (T9): move against move (AC18), and move against a relation save that names the target (BR12). The trash, type, and
  role guards run under the existing row lock and need no extra race.
- N8 (delivery). PR shape is a start-bundle choice: (1) PR-A alone to `staging` after T26, then S4-2b and S4-2c on the same
  branch as later PRs; or (2) no PR now, the branch continues. Between PR-A and PR-B, BR22 still refuses every item
  shipment, so no item stock moves; old QC dialogs read the main Warehouses only (flow.md → Delivery (S4-2)).
- N9 (rollout, user owns the deploy). Before the deploy of M1: `SELECT slug, deleted_at FROM warehouses WHERE stock_role =
  'QC_INCOMING'` returns at most one row; else M1 stops. After the deploy the administrator sets both marks (flow.md →
  Rollout (S4-2)). Rollout note only.

- N10 (T8 finding, 2026-12-15). `resetDatabase()` (`apps/api/src/test/setup.ts`) runs once per bun process, not per test
  file, so a QC Warehouse row created in one file is seen by the next. The one-QC guard therefore needs the fixtures
  `ensureQcWarehouse` (revives a trashed or demoted QC row) and `demoteQcWarehouse` (`apps/api/src/test/fixtures/qc-warehouse.ts`, T8).
  Plans b and c use the same fixtures; T9 adds the 409 `WAREHOUSE_QC_INCOMING_EXISTS` route tests.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (claude:opus) | `feature/item-s4-2-qc` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/warehouse/` (T4, T20). ARC keeps these after the lock | `apps/web/`, `apps/api/src/` |
| be | BE (claude:sonnet) | `feature/item-s4-2-qc-a-be` | `apps/api/src/modules/application/warehouse/` (warehouse master files of T9, T10), `apps/api/src/modules/application/qc/internal/destination-warehouse.shared.ts`, `apps/api/src/lib/warehouse-destination.ts` (backend wiring, §6.3), `apps/api/src/test/` (files of T7–T11 and N3) | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts` |
| fe | FE (claude:sonnet) | `feature/item-s4-2-qc-a-fe` | `apps/web/src/features/warehouse/` (files of T14–T16), `apps/web/src/features/purchase/tracking/components/` (files of T17), `apps/web/src/test/{warehouse,purchase/tracking}/` | `apps/api/`, `packages/` |
| docs | ARC (orchestrator session) | `feature/item-s4-2-qc`, after the tracks merge | `docs/modules/warehouse/supply/`, `docs/modules/purchase/po-qc-items/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA | `feature/item-s4-2-qc`, after the records commit | `docs/qa/2026-12-15-item-s4-2a-warehouse-main.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-12-15; one PR at the end for plans a, b, c)
- Transport: `orca` (workers through `orca worker-start`; codex reviewers as Orca workers in a detached review worktree)
- Orchestrator: claude:claude-opus-5-5 (this session)
- Doc author: claude:claude-opus-5-5 (SA and ARC, this session)
- Doc reviewer: codex:gpt-6-luna, effort high, parallel slices (L557)
- Main executor (contract): ARC = mikaeladityan.99@gmail.com (claude:opus)
- Parallel executors: `be = mikaeladityan.99@gmail.com (claude:sonnet); fe = mikaeladityan.99@gmail.com (claude:sonnet)`; one large `be` task per worker launch (L215)
- Per-position fields: `SA executor = claude opus 5.5 (this session); Contract executor = claude:opus; be run shape = worker per track; fe run shape = worker per track; Code reviewer (branch) = codex:gpt-6-luna high; QA final reviewer = codex:gpt-6-luna high`
- Code reviewer: codex:gpt-6-luna, effort high, parallel slices; the reviewer may read any repo file (L557)
- Review cap: 5 per stage
- Finish: push + draft PR to `staging` + CI check (PR shape: `PENDING`, start bundle, N8)
- GitHub tracking: `yes`
- Team mode: `team`
- Positions: `SA=mikaeladityan.99@gmail.com; ARC=mikaeladityan.99@gmail.com; BE=mikaeladityan.99@gmail.com; FE=mikaeladityan.99@gmail.com; QA=mikaeladityan.99@gmail.com`
- QA report: `docs/qa/2026-12-15-item-s4-2a-warehouse-main.md` (README QA scope, S4-2a part: black box supply AC16–AC24, po-qc-items AC46, AC47 create and role part; white box supply BR9–BR13, po-qc-items BR13 reader part, BR35 guard part)
- Contract SHA: `f35e7f2d2` (T4, 2026-12-15)
- Fork SHA (track worktrees start here): `73be20515` (O5, 2026-12-15; worktrees `Items-S4-2-be` (be dev `flamboyan_s42_be`, test `flamboyan_s42_be_test`, Redis 6382 DB 8/9, API 3331) and `Items-S4-2-fe`)
- Base commit: `PENDING` (stacked on `feature/item-s4-po-qc` until #930 merges; then merge `origin/staging` into the branch and rename M1 per N1, L138)
- Environment per track (O3, 2026-12-15; Redis 6382 without persistence): contract/feature worktree `Items-S4-2`: dev `flamboyan_s42_contract`, test `flamboyan_s42_contract_test`, Redis 6382 DB 6 dev / DB 7 test, API port 3330. be and fe worktrees: set at O5. Each index checked with `dbsize` = 0 before use (L105)

## GitHub

- Milestone: #81
- Phase issues: SA #931 (closed at the SA hand-off), ARC #932, BE #933, FE #934, QA #935
- Issues: contract #936, be #937, fe #938, docs #939, qa #940
- Branch cleanup: ask after merge (repo setting `delete_branch_on_merge` off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `10a484094`, `f7541ccf9` | SA checklist (part A) | 0 | Copied from po-qc-items README `## Ready` (S4-2 Ready and scope addition Ready): PASS; every 2026-12-15 answer and request point is in a BR, an AC, a non-goal, or `ui.md`; each new rule has a Given/When/Then example and each refusing rule a negative example; every number checked against BR8 and BR15 |
| design review | – | codex:gpt-6-luna high | `910bd139d` → `b8124d3e3` | Orca workers, r1 four slices, r2 three, r3 two (delta) | 0 | `docs/reviews/2026-12-15-item-s4-2-design-r1.md`; 7 findings, 6 accepted, 1 rejected with evidence; closed APPROVED r3 |
| plan review | – | codex:gpt-6-luna high | `9dde6d9e5` → `e006e13b3` | Orca workers, r1 three slices (one per plan), r2–r4 delta | 0 | `docs/reviews/2026-12-15-item-s4-2-plan-r1.md`; 8 findings accepted (plus one proactive split); closed APPROVED r4 |
| T4 | T4 | claude:opus (Orca) | `1eab25d59` → `f35e7f2d2` | migrate deploy and status (contract dev), generate, deploy (contract test), `test:migration`, shared gate, `check:parity`, turbo typecheck | 0 / 0 / 0 / 0 / 1 / 0 / 0 / 0 | Two phases (O4): schema by the worker, migration by the orchestrator (`migrate diff`, DO pre-check on top, CHECK at the end, five drift DROP INDEX removed). test:migration 1008 pass, 4 red on `warehouses_one_qc_incoming_key` (N3 fixtures, T7); RED → GREEN `warehouse.main.schema.test.ts`; shared 518 pass in src/warehouse, gate 3234 (orchestrator rerun: green); typecheck 0 (additive, L212) |
| self-review ARC | T5 | claude:claude-opus-5-5 | `f35e7f2d2` | contract checklist, plan-checks N3 caller list | 0 | Lock additive (`main_kind` optional), keys none new in plan a, error codes in `WAREHOUSE_ERROR_CODE`; N3 fixture reds listed for T7 |
| T14 | T14 | claude:sonnet (Orca) | `73be20515` → `fca5d385f` (fe) | `test:logic src/test/warehouse`, web typecheck, web gate | 0 / 0 / 0 | RED 3 → GREEN; 1095 pass; tsc 0; gate 6567 pass. Orchestrator rerun below. Skills not opened (recorded) |
| T15 | T15 | claude:sonnet (Orca) | `fca5d385f` → `957b4d6f0` (fe) | `test:ui`/`test:logic src/test/warehouse`, web typecheck, `check:conventions` | 0 / 0 / 0 / 0 | RED first in three files; UI 996 pass, logic 1095; tsc 0. Main dialog, header button, form 409 QC mapping, fixtures `main_kind: null` (N5). Write used on warehouse.schema.ts (recorded); visual pending (QA) |
| T16 | T16 | claude:sonnet (Orca) | `957b4d6f0` → `eb6e17bfa` (fe) | `test:ui`/`test:logic src/test/warehouse`, web typecheck, web check | 0 / 0 / 0 / 0 | RED 9 → GREEN; UI 1006, logic 1095; tsc 0. Main badge (header, list), holder supply text, supply options without the holder, 409 WAREHOUSE_MAIN_LOCKED toast. One `cat >>` edit on constants (recorded); visual pending (QA) |
| T7 | T7 | claude:sonnet (Orca) | `73be20515` → `03370e995` (be) | `test:migration`, `test src/test/lib src/test/forecast src/test/inventory`, API tsc | 0 / 0 / 0 | test:migration 1008/4 → 1034/0 (orchestrator rerun below); 3541/3 → 3544/0; tsc 0. New migration test green at once (M1 exists from T4). Also touched three T8 fixtures (seedQcWarehouse returns ensureQcWarehouse) → T8 must turn second-QC tests into 409 WAREHOUSE_QC_INCOMING_EXISTS |
| T17 | T17 | claude:sonnet (Orca) | `eb6e17bfa` → `542a115ec` (fe) | `test:ui` tracking + warehouse, web typecheck | 0 / 0 / 0 | Shipment destination read only from the main RM holder, "Gudang utama belum diatur" with a link for warehouse:read+update, FG options only the main FG holder; RED 23 → GREEN; tracking 499, warehouse 1006; tsc 0. Orchestrator spec quoted the T16 row by mistake (spec builder bug, fixed); the worker followed the plan table. Conventions not run (FE self-review) |
| self-review FE | T18 | claude:claude-opus-5-5 | `542a115ec` → `ef0519654` (fe) | `frontend-security-review`, web typecheck, build, `check:parity`, `check:conventions`, `check:security` | 0 (all) | Evidence `docs/reviews/2026-12-15-item-s4-2a-warehouse-main-fe-security.md` PASS; L230 checklist; visual pending (QA). A worker was dispatched for T18 by mistake and cancelled before any change |
| fe CODE review r1–r2 | – | codex:gpt-6-luna high | `ef0519654` → `9ab8eac67` | Orca workers, 4 slices r1, 2 slices r2 | 0 | `docs/reviews/2026-12-15-item-s4-2a-fe-code-r1.md`; FA1-f4-F1 accepted (fix `9ab8eac67`), FA1-f1-F1 rejected (reviewer agreed); APPROVED r2; security-quality PASS at `ac7b5fc1c` |
| T19 | T19 | claude:claude-opus-5-5 | `ac7b5fc1c` (fe) → merge `2a15638bb` | `git merge --no-ff feature/item-s4-2-qc-a-fe` | 0 | FE hand-off after its CODE review; FE stops |
| T8 | T8 | claude:sonnet (Orca) | `03370e995` → `22f1d78ec` (be) | `test src/test/warehouse src/test/purchase src/test/qc`, API typecheck | 0 / 0 | RED 529 fail of 4924 → GREEN 5093 pass; tsc 0. Finding: resetDatabase() runs once per bun process, not per file (N3 assumption wrong) → `demoteQcWarehouse`, `ensureQcWarehouse` revives a trashed or demoted QC row; A7 "first QC by name" replaced by two tests (one QC stored, P2002 on a second). 409 `WAREHOUSE_QC_INCOMING_EXISTS` tests move to T9 (service). Write used on qc-warehouse.ts (recorded) |
| T9 | T9 | claude:sonnet (Orca) | `22f1d78ec` → `4594eafec` (be) | `test src/test/warehouse`, API tsc, `check:conventions` | 0 / 0 / 0 | setMain (locked move, retries, idempotent repeat), BR12 receiver guard (supplies_to only: supplied_from no longer in the update schema), BR13 guards, BR35 one-QC guard + P2002 map; RED 25 of 26 → GREEN; warehouse 2359 pass; two 409 QC route tests added. One `cat >>` on a T10 test file (recorded) |
| T10 | T10 | claude:sonnet (Orca) | `4594eafec` → `a4521be38` (be) | `test src/test/warehouse`, API tsc, `check:conventions` | 0 / 0 / 0 | POST /:slug/main (requirePerm read + update, forbidActAs, strict json), activity log per holder; RED 14 → GREEN 20; warehouse 2380 pass; scope: scoped token 403 (route needs all scope), 404 for system and unknown slug. Skills not opened (recorded) |
| T11 | T11 | claude:sonnet (Orca) | `a4521be38` → `8ae611d1c` (be) | `test src/test/lib src/test/purchase/tracking src/test/qc/incoming`, API tsc, `check:conventions` | 0 / 0 / 0 | findMainWarehouse (plain or FOR SHARE), mainWarehouseDestinationKind; options = live main holders (100-row cap and its test removed: at most two rows); RED → GREEN 1269 pass. Kept the existing route keys of the destination endpoints (no permission change; check in CODE review). Skills not opened (recorded) |
| be race fixes | – | claude:sonnet (Orca) | `8ae611d1c` → `a2db4cac2` (be) | `test src/test/warehouse src/test/inventory`, each file alone | 0 | Found by the T12 run (9101 pass, 2 fail): F2 role-change races of FG and RM stock depended on file order (N10); `demoteQcWarehouse()` first; 3658 pass; no lesson (N10) |
| self-review BE | T12 | claude:claude-opus-5-5 | `a2db4cac2` → `d0fafdb69` (be) | `backend-security-review`, API typecheck, tests of warehouse, lib, purchase, qc, forecast, inventory, integration, migration, `check:security` | 0 / 0 / 0 | 9103 pass, 0 fail; evidence `docs/reviews/2026-12-15-item-s4-2a-warehouse-main-be-security.md` PASS. A worker was dispatched for T12 by mistake and stopped before any change; `mkspec.py` now refuses self-review and hand-off rows |
| be CODE review r1–r3 | – | codex:gpt-6-luna high | `d0fafdb69` → `5134a1f14` | Orca workers, 3 slices r1, 1 slice r2 and r3 | 0 | `docs/reviews/2026-12-15-item-s4-2a-be-code-r1.md`; BA1-b3-F1 (worker fix `3381ecda1`, 6423 pass) and BA2-b3-F1 (holder fix `5134a1f14`, opname 319 pass) accepted; APPROVED r3; security-quality PASS at `66a2ad9f4` |
| T13 | T13 | claude:claude-opus-5-5 | `66a2ad9f4` (be) → merge `a2fd308f0` | `git merge --no-ff feature/item-s4-2-qc-a-be` | 0 | BE hand-off after its CODE review; BE stops |
| T20 | T20 | claude:claude-opus-5-5 | `9a2def4f5` → `f3327fce3` | `bun test src/warehouse` (RED 1 fail → GREEN 519), `packages/shared gate`, `turbo typecheck` api + web, `check-parity --strict` | 0 / 0 / 0 | main_kind required and nullable. Deviation: 3 web test fixtures (`warehouse-info-section`, `warehouse-transfer-section`, `use.stock-opname`) needed `main_kind: null` for the web typecheck (L121); FE-owned files changed in this ARC commit, same holder; their tests 33 + 8 pass. No lesson (L121 covers it) |
| T21 | T21 | claude:sonnet (Orca) | `f3327fce3` → `07eaa9b18` | `postman:validate`, link check | 0 | supply BR9–BR13 and po-qc-items plan-a parts (BR35 guard, M1, reader rows) `implemented`; PRD S4 `qa (S4-1, S4-2a)`, `Next: QA`; Postman `POST /warehouse/:slug/main` (no success Warehouse example exists, so `main_kind` sits in the request description) |
| integration (O7) | – | claude:claude-opus-5-5 | `f3327fce3` (docs-only commits after it) | `apps/api gate`, API tests of warehouse, lib, purchase, qc, inventory, forecast, integration, migration, `apps/web gate`, `apps/web test:ui` | 0 / 0 / 0 / 0 | API 9103 pass 0 fail; web logic 6567 pass; web UI 5543 pass; earlier in T20: shared gate, turbo typecheck, parity strict green |
| T22 | T22 | claude:claude-opus-5-5 | `1287026fa` | hand-off | 0 | Records done; next QA (same holder, boundary answered by the user "Oke, lanjutkan"). ARC stops |
| T23 | T23 | claude:haiku (live) + claude:sonnet (draft) + holder | `055bcc049` → `217faa59a`, `365cdb555` | live steps 01–09 (Orca browser, DB `flamboyan_s42_qa`), report draft | 0 | 36 BB rows, all PASS (BB36 n/a plan b); live 9/9 PASS, notes `.design-board/qa/item-s4-2a-warehouse-main/report.md` |
| QA1 | – | claude:sonnet (Orca) | `217faa59a` → `5282feec9` | `test src/test/warehouse` 2385 pass, API typecheck 0 | 0 | Medium: AC20, AC21, AC23 had service tests only (L558) → `warehouse.main-guard.routes.test.ts` (5 route tests); no source defect; no lesson (L558 applied) |
| T24 | T24 | claude:sonnet (draft) + codex:gpt-6-luna high | `217faa59a`, CODE branch `055bcc049` | WB rows, security files, CODE branch review c1–c3 | 0 | 20 WB rows (WB20 n/a); CODE branch APPROVED (`docs/reviews/2026-12-15-item-s4-2a-code-branch.md`) |
| self-review QA | T25 | claude:claude-opus-5-5 | `199750dba` | QA checklist (`docs/qa/README.md`), QA final review r1–r3 | 0 | Every AC has a BB case, every BR a WB row, QA1 fixed; QA final APPROVED (`docs/reviews/2026-12-15-item-s4-2a-qa-final.md`) |
| T26 | T26 | claude:claude-opus-5-5 | `199750dba` | hand-off | 0 | QA sign-off; Result PASS. Finish shape: one PR at the end (start bundle), so the branch continues with plan b; no push now |
