# Plan: paged list take 1–500 on staging lists (#736)

Date: 2026-12-22 · Branch: `feature/item-s12d-followups` (flow §2.0) · Tier: Full (branch tier) · Plan b of 4
Issue: [#736](https://github.com/mandalikaitdeveloper/erp-mwsh/issues/736). Decision record: [ADR 0026](../architecture/0026-paged-list-take-500.md).
Master plan, shared `Execution Context`, and joint QA: [2026-12-22-item-s12d-followups](2026-12-22-item-s12d-followups.md).

## Change brief

A platform change without a module folder: the input is ADR 0026 and the `## Discovery` section below (BR1–BR6,
AC1–AC10). The contract task raises the `take` caps of the item master, item issuance list and rekap, outlet view, outlet
safety stock (query and response), and Purchase tracking to 1–500 with `zListTake` or `LIST_TAKE_MAX`
(`packages/shared/src/lib/boundary.ts:73-82`), and removes the dead `QueryStockConditionSchema`
(`packages/shared/src/warehouse/stock/stock-condition.schema.ts:133-148`; only legacy docs under `apps/api/docs/` name it).
The `be` track moves the API tests that assert the old caps and records the ADR 0026 §3 EXPLAIN evidence. The `fe`
track makes the two outlet routes fall back on a bad URL `take` and lifts their selects to 500, limits the Kartu Stok
select to 100, and adds search tests for the item and issuance lists. No migration, no endpoint, no permission. Non-goals:
the Discovery non-goals; the Kartu Stok cap (ADR 0026 decision n).

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready 2026-12-22 (Discovery below) | ARC (Mikael) |
| ARC | Mikael | T4–T6, T14–T15 | Contract commit with the shared gate green; records | BE, FE; after T14: QA (master T10) |
| BE | Mikael | T7–T9 | API tests moved; EXPLAIN evidence; typecheck green | ARC |
| FE | Mikael | T10–T13 | Outlet fallbacks, Kartu Stok select, search tests | ARC |
| QA | Mikael | master T10–T13 | Joint QA report | User |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | this file → Discovery | `feature-discovery` | – | Ready 2026-12-22 | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | `self-review SA` row in the master ledger | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off SHA `82eef69be`, draft PR #1052 | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/item/item.schema.ts`, `item.schema.test.ts`; `packages/shared/src/item/issuance/issuance.schema.ts`, `issuance.schema.test.ts`; `packages/shared/src/outlet/view/view.schema.ts`, `view.schema.test.ts`; `packages/shared/src/outlet/safety-stock/safety-stock.schema.ts`, `safety-stock.schema.test.ts`; `packages/shared/src/purchase/tracking/tracking.schema.ts`, `tracking.schema.test.ts`; `packages/shared/src/warehouse/stock/stock-condition.schema.ts` (remove `QueryStockConditionSchema` and its DTO) | `backend-endpoint`, `backend-testing` | H01, H06, ADR 0026 | Shared tests fail first with `take=500` accepted and `take=501` refused per list (BR1–BR5; safety stock default 50 kept, A1): `cd packages/shared && bun test src/item src/outlet src/purchase/tracking`; then `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Plan self-review before the start bundle (`feature-plan` step 8), so it runs before T4: `self-review ARC` row in the master ledger (master T5) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA of the branch (master N3: after the contract tasks of plans c and d), next BE and FE | T4 |
| T7 | be | BE | tests | `apps/api/src/test/item/fg/routes.test.ts` (`:232`), `apps/api/src/test/item/issuance/` (new route cases), `apps/api/src/test/outlet/view/view.routes.test.ts` (`:127`), `apps/api/src/test/outlet/safety-stock/safety-stock.routes.test.ts` (`:93`), `apps/api/src/test/purchase/tracking/tracking.routes.test.ts` (`:259`, `:261`) | `backend-testing` | T01, T05 | AC1, AC2, AC4, AC5, AC7, AC9, AB1 and the white box of BR1, BR2, BR5: every route answers 200 at `take=500` and 422 (tracking 400) at `take=501`, one case pair each: `GET /item/fg`, `GET /item/rm`, the FG and RM issuance list and rekap (four routes), the outlet view, the safety stock detail and summary, the tracking list, shipments, and changes; `bun run --cwd apps/api test src/test/item src/test/outlet src/test/purchase/tracking`; `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | self-review | – | `backend-security-review` | S18 | EXPLAIN (ANALYZE) of the page and count queries at `LIMIT 500` for the item list, the issuance list and rekap, and the tracking list on the be test database; plans and timings in the ledger row `self-review BE` (ADR 0026 §3, N1) | T7 |
| T9 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s12d-followups-be-736` merged into the branch (O7); next ARC | T8 |
| T10 | fe | FE | route | `apps/web/src/features/outlet/view/view-state.ts`, `features/outlet/view/components/index.tsx` (`:264`), `features/outlet/safety-stock/safety-stock-state.ts`, `features/outlet/safety-stock/components/tables.tsx` (`:37`, `:72`), `apps/web/src/test/outlet/view/view-state.test.ts`, `apps/web/src/test/outlet/safety-stock/state.test.ts` | `frontend-route`, `frontend-testing` | FD04, FR02 | AC6, AC8 fail first: a URL `take` of 9999 or 0 falls back to 25 (view) and 50 (safety stock) without a throw; `take=500` stays; the selects use the `DataTable` default 10–500 (BR3, BR4). `bun run --cwd apps/web test:logic src/test/outlet`; `bun run --cwd apps/web typecheck` | T6 |
| T11 | fe | FE | ui | `apps/web/src/features/warehouse/stock/card/components/card-screen.tsx` (`:101`), `apps/web/src/test/warehouse/stock/card/card-screen.test.tsx` (new), `apps/web/src/test/item/item-search.test.ts`, `apps/web/src/test/item/issuance/issuance-search.test.ts` | `frontend-ui`, `frontend-testing` | FU05, FD04 | AC10: the Kartu Stok select offers 10, 25, 50, 100 (`test:ui src/test/warehouse/stock/card`); AC3, AC4: `take=500` survives the item and issuance search parse (`test:logic src/test/item`); `bun run --cwd apps/web typecheck`; visual: Kartu Stok select | T6 |
| T12 | fe | FE | self-review | – | `frontend-security-review` | – | Ledger row `self-review FE`; every BR3, BR4, BR6 screen line checked against the components | T10, T11 |
| T13 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s12d-followups-fe-736` merged; next ARC | T12 |
| T14 | docs | ARC | docs | `docs/architecture/0026-paged-list-take-500.md` (list of compliant lists, if it has one), `docs/prd/README.md` (row → `qa`, `Next: QA`), this file → Discovery BR status | `module-documentation` | – | BR1–BR6 status `implemented`; PRD row `qa`; committed before the CODE branch review | T9, T13 |
| T15 | docs | ARC | hand-off | – | none (hand-off) | – | Records SHA; QA continues with master T10 | T14 |

Notes:
- N1 (T8): ADR 0026 §3 asks the plan and the timing at `LIMIT 500`. The outlet lists page in memory
  (`apps/api/src/modules/application/outlet/view/view.utils.ts:30-31`, `outlet/safety-stock/safety-stock.service.ts:177-180`);
  their AB1 bound is the schema cap, so they need no EXPLAIN.
- N2 (T4): the outlet view and safety stock responses echo the query (`view.schema.ts:53-54`, `safety-stock.schema.ts:75`,
  `:169`, `:192`); their caps change in the same commit, or a 500 query fails the web response parse.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (`claude:sonnet`) | `feature/item-s12d-followups` | the T4 files | `apps/` |
| be | BE (`claude:sonnet`) | `feature/item-s12d-followups-be-736` | the T7 files | `apps/web/`, `packages/`, `apps/api/src/modules/` |
| fe | FE (`claude:sonnet`) | `feature/item-s12d-followups-fe-736` | the T10 and T11 files | `apps/api/`, `packages/` |
| docs | ARC (orchestrator) | `feature/item-s12d-followups` | the T14 files | `apps/`, `packages/` |

## Execution Context

See the [master plan](2026-12-22-item-s12d-followups.md#execution-context). QA report: the joint report (master T10–T13),
cases AC1–AC10, BR1–BR6.

## Discovery

### Problem and impact

- **Problem.** ADR 0026 sets the paged list `take` to 1–500 with default 25. Five `staging` lists still cap `take` at
  100. On three of them (item master FG and RM, item issuance list, item issuance rekap) the page-size select offers 250
  and 500, and the route silently falls back to 25. On the outlet view and outlet safety stock a URL `take` above 100
  throws, because the route calls `.parse`. The Kartu Stok select also offers 250 and 500 while its schema keeps 1–100 on
  purpose.
- **Who has it.** Item master users, issuance users (FG and RM), outlet sales users (view and safety stock), Warehouse
  users of Kartu Stok, and Purchase tracking API clients.
- **Outcome.** Every list in scope accepts the page sizes that its select offers. A bad URL `take` falls back to the
  default and never throws.
- **Success signal.** On each screen in scope, the page-size choice 500 (or 100 on Kartu Stok) shows that many rows
  after a reload. The API answers 422 (400 on Purchase tracking) for `take=501`.
- **Non-goals.** Other lists with a cap below 500 and no page-size select (item category, unit conversion, RBAC account,
  forecast dialogs, outlet upload preview, lookups). A new list mode. A change of the Kartu Stok cap (ADR 0026 §2,
  decision n).
- **Affected.** `@erp/shared` query and response schemas of item, item issuance, outlet view, outlet safety stock,
  Purchase tracking, and warehouse stock; the web screens of these lists; their API and schema tests.

### Codebase findings

Re-audit of issue #736 (written 2026-12-04) on `origin/staging` `c8eb94c63`:

| List | Query cap | Response cap | Validate status | Paging | Web |
|---|---|---|---|---|---|
| Item master FG, RM | `packages/shared/src/item/item.schema.ts:252` 1–100, default 25 | none | 422 (`item/fg/fg.route.ts:83`, `item/rm/rm.route.ts:71`) | DB (`item.service.ts:323-332`) | `parseListSearch` (`features/item/item-search.ts:20`); `item-list-screen.tsx:310` no `pageLength` → offers 10–500 (broken) |
| Item issuance list | `item/issuance/issuance.schema.ts:105` 1–100 | `zPaginated`, none | 422 (`issuance.route.ts:45`, `:58`) | DB SQL `LIMIT` (`issuance.service.ts:83`) | `issuance-search.ts:54`; `issuance-list-screen.tsx:157` offers 10–500 (broken) |
| Item issuance rekap | `issuance.schema.ts:144` 1–100 | none | 422 (`issuance.route.ts:41`, `:54`) | DB | same screen; offers 10–500 (broken) |
| Outlet view | `outlet/view/view.schema.ts:13` 1–100 | `:53` max 100, echo `:54` | 422 (`outlet/view/view.route.ts:15`) | in memory (`view.utils.ts:30-31`) | `view-state.ts:9` `.parse` throws; `pageLength={[10,25,50,100]}` (`features/outlet/view/components/index.tsx:264`) |
| Outlet safety stock | `outlet/safety-stock/safety-stock.schema.ts:35` 1–100, default 50 (`:56`) | `:75`, `:169`, `:192` max 100 | 422 (`safety-stock.route.ts:14-15`) | in memory (`safety-stock.service.ts:177-180`, `:217-220`) | `safety-stock-state.ts:38` `.parse` throws; `pageLength` 10–100 (`tables.tsx:37`, `:72`) |
| Purchase tracking list, shipments, changes | `purchase/tracking/tracking.schema.ts:122-124` `TakeSchema` 1–100 | – | 400 (`tracking.route.ts:63`, `:94`, `:107`) | DB | no page-size select; fixed takes 50 and 10 (`tracking.queries.ts:16`) |
| Kartu Stok | `warehouse/stock/stock/stock.schema.ts:38-41` 1–100 on purpose | `:248` max 100 | 422 | DB | `card-state.ts:36` `parseListSearch`; `card-screen.tsx:101` no `pageLength` → offers 10–500 (broken) |

- Stock condition documents: already 1–500 (`warehouse/stock/condition/condition.schema.ts:71` = `zListTake`; route test
  `condition.routes.test.ts:150`). The old `warehouse/stock/stock-condition.schema.ts:133-148`
  (`QueryStockConditionSchema`) has no importer (dead code).
- FG reject: removed; reject is a stock condition and the `reject_qty` column of the item stock tab (`zListTake`).
- Reuse: `LIST_TAKE_MAX`, `LIST_TAKE_DEFAULT`, `zListTake` (`packages/shared/src/lib/boundary.ts:73-82`);
  `parseListSearch` (`apps/web/src/lib/list-search.ts`); the `DataTable` default select 10/25/50/100/250/500
  (`components/ui/table/data-table-pagination.tsx:30`).
- Tests that assert the old caps: `apps/api/src/test/item/fg/routes.test.ts:232`; `packages/shared/src/item/item.schema.test.ts:117`;
  `packages/shared/src/item/issuance/issuance.schema.test.ts:60`; `apps/api/src/test/outlet/view/view.routes.test.ts:127`;
  `packages/shared/src/outlet/view/view.schema.test.ts:7`; `apps/api/src/test/outlet/safety-stock/safety-stock.routes.test.ts:93`;
  `packages/shared/src/outlet/safety-stock/safety-stock.schema.test.ts:81`; `apps/api/src/test/purchase/tracking/tracking.routes.test.ts:259`, `:261`;
  `packages/shared/src/purchase/tracking/tracking.schema.test.ts:119`, `:123`, `:129`; `apps/api/src/test/warehouse/stock/stock.card.test.ts:300` (stays).
- Practice: ADR 0026 §3 asks an `EXPLAIN` of the page and count queries at `LIMIT 500` for each DB-paged list. The two
  outlet lists page in memory; their cost grows with columns × take (issue #736 note).

### Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The item master FG and RM lists accept `take` 1–500, default 25. | ADR 0026; issue #736 | `@erp/shared` | implemented |
| BR2 | The item issuance list and rekap (FG and RM) accept `take` 1–500, default 25. | ADR 0026; issue #736 | `@erp/shared` | implemented |
| BR3 | The outlet view accepts `take` 1–500, default 25, and its response echoes it. The page-size select offers 10–500. A URL `take` outside 1–500 falls back to the default and the screen loads. | ADR 0026; issue #736 (user choice) | `@erp/shared`, web route | implemented |
| BR4 | The outlet safety stock detail and summary accept `take` 1–500 with the default 50, and their responses echo it. The page-size select offers 10–500. A URL `take` outside 1–500 falls back to the default and the screen loads. | ADR 0026; issue #736 (user choice); ASSUMPTION A1 | `@erp/shared`, web route | implemented |
| BR5 | The Purchase tracking list, shipments, and changes accept `take` 1–500, default 25. The screens keep their fixed takes. | Issue #736 (user choice); user 2026-12-22 | `@erp/shared` | implemented |
| BR6 | Kartu Stok keeps `take` 1–100. Its page-size select offers 10, 25, 50, and 100 only. | ADR 0026 §2 decision n (`stock.schema.ts:38`); user 2026-12-22 | web | implemented |

### Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given 30 FG items, when a user with `item:fg:read` calls `GET /item/fg?take=500`, then the answer is 200 with 30 rows and `take` 500 in the meta | `/item/fg` | API route test |
| AC2 | BR1 | Given the same user, when the user calls `GET /item/rm?take=501`, then the answer is 422 | – | API route test |
| AC3 | BR1 | Given the FG list, when the user picks 500 rows per page and reloads, then the URL keeps `take=500` and the list shows up to 500 rows | `/item/fg` | QA black box |
| AC4 | BR2 | Given an FG issuance month, when the user calls the list and the rekap with `take=500`, then both answer 200; with `take=501` both answer 422 | `/item/issuance/fg` | schema and API tests |
| AC5 | BR3 | Given the outlet view, when the user calls it with `take=250`, then the answer is 200 and the response `take` is 250 | `/outlet/sales` | API route test |
| AC6 | BR3 | Given the URL `/outlet/sales?take=9999`, when the page loads, then it shows the list with 25 rows per page and no error screen | `/outlet/sales` | web logic test, QA black box |
| AC7 | BR4 | Given the safety stock page, when the user calls the detail and the summary with `take=500`, then both answer 200 with `take` 500; with `take=501` both answer 422 | `/outlet/sales/safety-stock` | API route test |
| AC8 | BR4 | Given the URL `/outlet/sales/safety-stock?take=0`, when the page loads, then it shows 50 rows per page and no error screen | `/outlet/sales/safety-stock` | web logic test |
| AC9 | BR5 | Given a user with `purchase:tracking:read`, when the user calls `GET /purchase/tracking/:poSlug/shipments?take=500` for a PO, then the answer is 200; with `take=501` it is 400 | – | API route test |
| AC10 | BR6 | Given Kartu Stok, when the user opens the page-size select, then it offers 10, 25, 50, and 100 only; `take=101` still answers 422 | Kartu Stok | web UI test, API test |

QA scope: report needed (joint QA of the branch): black box AC1–AC10, white box BR1–BR6.

### Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Oversized page | A client sends `take=100000` to an in-memory outlet list | 422 before the service runs; no page above 500 rows | ADR 0026, S18 | API route test | planned |

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | issue #736; re-audit above |
| C2 | Actors, permissions, scope | Clear | existing read keys; no permission change |
| C3 | Scope and non-goals | Clear | user 2026-12-22 (5 lists + Kartu Stok select + tracking API + dead schema) |
| C4 | Rules and examples | Clear | BR1–BR6, AC1–AC10 |
| C5 | Data, lifecycle, delete strategy | N/A | read-only lists |
| C6 | States and transitions | N/A | no state |
| C7 | UX flow and list mode | Clear | paged lists, mode unchanged; select options per BR3, BR4, BR6 |
| C8 | Edge, failure, and abuse cases | Clear | AC2, AC6, AC8, AB1 |
| C9 | Integrations and background work | N/A | no job, no integration client reads these lists |
| C10 | Non-functional | Clear | ADR 0026 §3 EXPLAIN at LIMIT 500 for the DB-paged lists |
| C11 | Impact on modules and the contract | Clear | `@erp/shared` schemas listed above; response caps change with query caps |
| C12 | Terminology | Clear | no new term |
| C13 | Completion signal | Clear | AC1–AC10 |

### Clarifications

#### Session 2026-12-22

- Q: Which extra fixes join #736? → A: The Kartu Stok select limit (BR6), the Purchase tracking API cap (BR5), and the
  removal of the dead `QueryStockConditionSchema` (user).
- Q: Stock condition and FG reject of the issue? → A: Already compliant or removed (findings); no change.
- ASSUMPTION A1: the safety stock default stays 50 (`safety-stock.schema.ts:56`); only the cap changes. The start
  bundle shows it.

### Ready

Ready: 2026-12-22, user (Mikael).

#### SA hand-off note (2026-12-22)

- SA executor: claude:claude-opus-5-5 (this session, orchestrator).
- Self-review SA: every BR1–BR6 has an AC; AC2, AC4, AC6–AC10 hold the negative or boundary cases; the screen changes
  are page-size select options only (BR3, BR4, BR6), stated in the rules, so no `ui.md` requirement. Result: pass.
- Open for ARC: (1) the response caps change with the query caps (outlet view `:53`, safety stock `:75`, `:169`, `:192`);
  (2) the fallback of a bad URL `take` on the two outlet routes (`parseListSearch` or an equivalent `.catch`);
  (3) the ADR 0026 §3 EXPLAIN evidence for the DB-paged lists; (4) the dead `QueryStockConditionSchema` removal.
- Next: ARC (Mikael).

## Ledger

Rows go to the [master plan ledger](2026-12-22-item-s12d-followups.md#ledger), tagged `plan b`.
