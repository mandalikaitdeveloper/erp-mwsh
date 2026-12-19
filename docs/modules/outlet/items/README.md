# Outlet on items (item slice S10)

Status: implemented on `feature/item-s10-outlet` ([plan](../../../plans/2026-12-16-item-s10-outlet.md)); QA pending
Owner modules: backend `apps/api/src/modules/application/outlet/` (upload, view, safety-stock, stock); contract
`packages/shared/src/outlet/`; frontend `apps/web/src/features/outlet/`, the outlet routes `apps/web/src/app/(application)/outlet/`,
and the outlet item stock routes of `apps/web/src/features/warehouse/stock/outlet*`
Base path: `/api/app/outlet`
Branch: `feature/item-s10-outlet` (from `staging` 5eaa57f82)
Job: item slice S10, order 6 of the module moves ([item slices → Principle and order](../../item/slices-todo.md#principle-and-order-user-2026-12-07)).
Files: [ui](ui.md) · [api](api.md) · [data](data.md) · [flow](flow.md)
Behavior baseline: legacy outlet docs `apps/api/docs/application/outlet/` (upload, view, safety-stock, stock). A rule of
those files that this file does not change keeps its text on items.

## Purpose

The outlet sales screens read the item master, not `finish_goods`. The outlet module, routes, menu, and screens change
in place on `staging` (Decision 2026-12-07). The old outlet stock screen goes away, and the outlet item stock takes
its URL (Decision 2026-12-08 items 4 and 6). Production gets the change only at the final release (D5).

## Problem and impact

- **Problem.** The Sales and BARDAT upload, the Sales and BARDAT grids, and "Safety Stock Sales" match the outlet
  product code to `finish_goods.code`. The FG Forecast already matches the same files to the item SKU (S8 BR9). So on
  `staging` the outlet screens and the forecast use two different product masters. Also, two outlet stock screens live
  side by side: the old FG outlet stock (`fg_stocks`) and the item outlet stock of S7f (item stock README weak point 2).
- **Who has it.** Outlet and sales staff who upload and read sales (`outlet:sales:*`, `outlet:bardat:*`), planners
  who read "Safety Stock Sales", and outlet stock readers (`outlet:stock:read`, `outlet:item-stock:*`).
- **Outcome.** Upload, grids, and Safety Stock match the product code to the SKU of an FG item. Upload and Safety Stock
  use items that are not in Trash; the grid names include items in Trash, as today (BR1, BR3, BR4). The Safety Stock
  filters use item status, item category, and `Item.is_others`. One outlet stock screen exists at `/outlet/stock`: the
  item outlet stock. The old key `outlet:stock:read` is gone.
- **Success signal.** On a production clone after the S12 migration script (FG code = SKU), the `staging` build shows
  the same valid rows, product names, and Safety Stock values per outlet and SKU as the `main` build, except the
  intended differences below (release gate, Decision 2026-12-07 item 8).
- **Non-goals.**
  - The JSON files: no data move, no format change. Product codes stay as they are (SKU = FG code).
  - The FG Forecast read of Outlet Safety Stock: done in S8 (BR9, AC13). It keeps its behavior.
  - The integration `outlet-stock` read and the integration stock documents that write old outlet `fg_stocks`: S11
    (Decision 2026-12-08 item 5).
  - The old `fg_stocks` rows of outlets: they stay in the table until S12. Nothing deletes them.
  - A merge of the monthly JSON sales upload with the daily item sales import (S7g). The item stock README keeps the
    old upload as is (BR21, BR87); issue #721 (net or gross) stays open for the old upload.
  - Outlet master data (create, edit, Trash, supplying Warehouses): no change.
  - Organization or tenant isolation (`AGENTS.md` → Open decisions).

### Weak points of the request

1. **ADR 0029 does not apply to the sales data.** The sales and BARDAT data are JSON files keyed by the product code,
   not tables keyed by `fg_id` (`lib/outlet-json-storage.ts`, `outlet/upload/upload.service.ts:78-85`). No `item_id`
   column and no table migration are needed. Only the master lookup changes. The one migration is the data-only role
   key removal (BR11). [Certain]
2. **Fresh start empties the outlet screens on `staging`.** In the development data, all 18 Sales codes and 24 BARDAT
   codes of the April 2026 files match a live FG (`flamboyan` database). No development database has an FG item
   (`items` with type FG: 0 rows, or no `items` table). After S10, the upload refuses every row, and Safety Stock and
   the grid names stay empty until FG items with the same SKUs exist. This is the expected result of the item master
   fresh start, not a bug. [Certain]
3. **POS still writes the old outlet stock.** The integration stock documents write `fg_stocks` at outlets
   (`integration/stock-document/stock-document.service.ts:190-206`). After S10 removes the old screen, `staging` has no
   screen for those rows until S11. Production is safe: it gets S10 and S11 in one release (D5). [Certain]
4. **The outlet detail page uses the old stock.** `/outlet/$slug` loads the old FG stock card and accepts
   `outlet:stock:read` in its guard (`app/(application)/outlet/$slug/index.tsx:18-30`, `features/outlet/components/detail.tsx:32-176`).
   The removal of the old stock changes this page too (BR10). [Certain]
5. **The URL move touches 41 web files.** `/outlet/item-stock` appears in 8 route files, 19 feature and layout files,
   and 14 test files, plus the generated `routeTree.gen.ts`
   (`git grep -l '/outlet/item-stock' -- apps/web/src ':!apps/web/src/routeTree.gen.ts'`, 2026-12-16). The old
   `/outlet/stock/index.tsx` route must go before the item screens take the path. One task must do both. [Certain]

## Codebase findings

These findings describe the code before S10 (discovery, 2026-12-16, base `5eaa57f82`). The implemented behavior is in
`## Business rules` (status `implemented`) and in `api.md`, `data.md`, and `flow.md`.

- Upload preview and save check `product_code` against live `finish_goods.code`; an unknown code is an invalid row
  with the reason "Produk '<code>' tidak ditemukan"; a master change between preview and save is a 409
  (`outlet/upload/upload.service.ts:80-100, 167-178`). Both kinds (SALES, BARDAT) use the same service
  (`outlet.route.ts:40-41`). [Certain]
- The Sales and BARDAT grids read product names from `finish_goods` by code, also from rows in Trash ("Historical rows
  remain visible when a master is deleted"); an unknown code gets `product_name: null`
  (`outlet/view/view.service.ts:13-27`, `view.utils.ts:17,32`). [Certain]
- Safety Stock reads name, FG status, FG category slug, and `is_others` of live FG rows by code; a code without a live
  FG is excluded and counted in `excludedProducts`; rows sort by a status rank (ACTIVE and FAVOURITE first, then
  NEW_LAUNCHING, then DISCONTINUE and PENDING) (`outlet/safety-stock/safety-stock.service.ts:10-83, 125-131`). [Certain]
- The Safety Stock query validates `status` against `FGStatusEnumSchema` (default ACTIVE, FAVOURITE) and
  `category_slug` as free slugs; a query error is 422 (`packages/shared/src/outlet/safety-stock/safety-stock.schema.ts:17-60`,
  `lib/validator.ts:10`). [Certain]
- The web Safety Stock screen offers the 5 FG statuses, the FG category picker (`useFGCategorySelector`), and the
  Others switch (`features/outlet/safety-stock/components/scope-panel.tsx`, `format.ts:14-24`). It saves the
  selection in local storage key `outlet.sales-safety-stock.prefs.v1`; a stored value that fails the schema falls back
  to the default (`safety-stock-preferences.ts:5-27`). A stored FG category slug passes the schema. [Certain]
- Items: `ItemStatus` = ACTIVE, NEW_LAUNCHING, DISCONTINUE; one global `item_categories` list with a unique `slug`;
  `Item.is_others`; SKU unique over FG and RM (`schema.prisma:4578-4672`). The web has an item category picker
  (`features/item/category/use-item-categories.ts`), used by the FG Forecast filter (S8 BR17). [Certain]
- The FG Forecast matches the outlet sales code to the FG item SKU by exact text (S8 BR9;
  `forecast/internal/forecast.outlet-safety-stock.shared.ts:52-62`). [Certain]
- Old outlet stock: `GET /outlet/stock` and `GET /outlet/stock/:slug` read `fg_stocks` and `finish_goods`
  with key `outlet:stock:read` (`outlet/stock/stock.route.ts`, `stock.service.ts:63-202`); web `/outlet/stock`,
  sidebar "Stok Outlet", and the detail card (`sidebar.config.ts:590-594`). [Certain]
- Outlet item stock (S7f, S7g): API under `warehouse/stock/outlet` with `outlet:item-stock:*`; the list accepts an
  `outlet` slug filter (`packages/shared/src/warehouse/stock/outlet/outlet.schema.ts:42-47`); web screens under
  `/outlet/item-stock/*`, menu "Stok Item Outlet". [Certain]
- Key `outlet:stock:read` users: the S7f migration gave every holder `outlet:item-stock:read`
  (`prisma/migrations/20261205170727_item_stock_s7f_outlet_columns/migration.sql:53`). In the development database 1 role
  holds it (`dev`). Other uses: the old route, web guards, sidebar, and tests
  (`test/outlet/stock/stock.routes.test.ts`, `test/inventory/fg/stock/reject/reject.routes.test.ts:43`,
  `test/warehouse/stock/outlet/outlet.routes.test.ts:188`). [Certain]
- The role save refuses a key that is not in the registry. The QC handover removal therefore removed its keys from
  `roles.permissions` with a data-only, ordered, idempotent migration
  (`prisma/migrations/20261214120000_remove_handover_role_permissions/migration.sql`). [Certain]
- Practice: review permissions after release and remove privileges the design no longer needs ("privilege creep").
  Source: OWASP Authorization Cheat Sheet, <https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html>;
  AWS Well-Architected SEC03-BP04, <https://docs.aws.amazon.com/wellarchitected/latest/framework/sec_permissions_continuous_reduction.html>
  (read 2026-12-16). [Certain]
- Practice: TanStack Router moves a user from an old path with `redirect` thrown in `beforeLoad`; it has no built-in
  route alias. Source: <https://tanstack.com/router/latest/docs/api/router/redirectFunction> (read 2026-12-16). Not used:
  the user chose no redirect (Q4). [Certain]

## Intended differences (release gate)

| ID | `main` build (FG) | `staging` build (items) | Source |
|---|---|---|---|
| ID1 | Product code matches a live FG code | Product code matches the SKU of a live FG item | S8 BR9; user Q1 |
| ID2 | Safety Stock statuses: PENDING, ACTIVE, FAVOURITE, DISCONTINUE, NEW_LAUNCHING; default ACTIVE + FAVOURITE | Item statuses ACTIVE, NEW_LAUNCHING, DISCONTINUE; default ACTIVE | user Q1; S8 ID2 |
| ID3 | Category filter on FG categories | Category filter on item categories | user Q1; S8 BR17 |
| ID4 | Menu "Stok Outlet" (old FG stock) and "Stok Item Outlet" | One menu entry at `/outlet/stock`: the item outlet stock | Decision 2026-12-08 item 4 |
| ID5 | Outlet detail page shows an FG stock card | Outlet detail page has an action to the item outlet stock of that outlet | user Q2 |
| ID6 | Key `outlet:stock:read` exists | Key removed from the registry and from every role | user Q3 |
| ID7 | The outlet stock list shows one row per outlet (zero rows too) | One row per outlet and item with a balance; no row without a balance | User, 2026-12-19 (release Q52) |

## Actors and permissions

| Actor | Keys | Change |
|---|---|---|
| Sales uploader | `outlet:sales:upload`, `outlet:bardat:upload` | none |
| Sales reader, planner | `outlet:sales:read`, `outlet:bardat:read` | none |
| Outlet stock reader | `outlet:item-stock:read` (and the other `outlet:item-stock:*` keys) | URL moves to `/outlet/stock` |
| Old outlet stock reader | `outlet:stock:read` | key removed (BR11) |
| Outlet master reader | `outlet:read` | detail page guard needs `outlet:read` only (BR10) |

No new key. No row scope per outlet (unchanged).

## Scope

In: upload lookup (SALES, BARDAT), grid names, Safety Stock lookup and filters, the removal of the old outlet stock
(API, contract, web, key), the move of the item outlet stock URLs, the outlet detail page action, the legacy outlet
docs status, and the S10 text of [item slices](../../item/slices-todo.md#s10--outlet-migrate).

Out: see Non-goals.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Upload preview (SALES and BARDAT) accepts a row only when its product code equals, by exact text, the SKU of an FG item that is not in Trash, in any item status. Another code is an invalid row with the reason "Produk '<code>' tidak ditemukan". An RM item SKU is not a match | S8 BR9; `upload.service.ts:80-100`; in place decision | service | implemented |
| BR2 | Upload save checks BR1 again. When an item of the preview went to Trash or changed its SKU after the preview, the save is refused with 409 "Master berubah sejak preview, buat preview ulang" | `upload.service.ts:167-178` | service | implemented |
| BR3 | The Sales and BARDAT grids show the name of the FG item whose SKU equals the product code, also when the item is in Trash. A code without an FG item shows no name | `view.service.ts:13-27` | service | implemented |
| BR4 | Safety Stock reads name, status, category, and Others of the FG item (not in Trash) whose SKU equals the product code. A code without such an item is excluded and counted in the excluded products total | `safety-stock.service.ts:24-58` | service | implemented |
| BR5 | The Safety Stock status filter uses the item statuses ACTIVE, NEW_LAUNCHING, and DISCONTINUE. The default is ACTIVE. Any other value is a 422. Rows sort ACTIVE first, then NEW_LAUNCHING, then DISCONTINUE, before the chosen sort key | user Q1; S8 ID2; `safety-stock.service.ts:17,125-131` | contract, service, web | implemented |
| BR6 | The Safety Stock category filter uses the item category slugs. The picker lists the item categories | user Q1; S8 BR17 | service, web | implemented |
| BR7 | The Safety Stock Others switch uses `Item.is_others` | user Q1; S8 BR10, BR11 | service | implemented |
| BR8 | A Safety Stock selection that the browser saved before S10 does not apply. The screen opens with the default selection | BR5, BR6; `safety-stock-preferences.ts:5-27` | web | implemented |
| BR9 | The old outlet stock is removed: `GET /outlet/stock`, `GET /outlet/stock/:slug`, its contract `@erp/shared/outlet/stock`, its web feature, and its screen. The old `fg_stocks` rows stay in the database | Decision 2026-12-08 item 4 | API, contract, web | implemented |
| BR10 | The outlet item stock screens move from `/outlet/item-stock/*` to `/outlet/stock/*` with the same screens, keys, and API. The old URLs get no redirect. The sidebar has one entry "Stok Outlet" at `/outlet/stock` with `outlet:item-stock:read` | Decision 2026-12-08 items 4 and 6; user Q4 | web | implemented |
| BR11 | The outlet detail page has no stock card. It shows the action "Lihat Stok" to `/outlet/stock?outlet=<slug>` only for a user with `outlet:item-stock:read` and only for an outlet that is not in Trash. The page guard needs `outlet:read` | user Q2 | web | implemented |
| BR12 | The key `outlet:stock:read` is removed from the permission registry and, by a data-only migration, from every role. The migration keeps the order of the other keys, changes only roles that hold the key, and is safe to run twice | user Q3; migration `20261214120000_remove_handover_role_permissions` | contract, data | implemented |
| BR13 | The FG Forecast read of Outlet Safety Stock and the integration outlet paths keep their behavior | S8 BR9; Decision 2026-12-08 item 5 | service | implemented |

## Acceptance criteria

| ID | Rule | Given / When / Then | Screen or route | Test |
|---|---|---|---|---|
| AC1 | BR1 | Given live outlet `OUT-1`, live FG item SKU `GOR-30` (status DISCONTINUE), and a Sales file row `OUT-1, GOR-30, 2026-04-01, 5`, when the user previews, then the row is valid | `/outlet/sales/upload` | route test |
| AC2 | BR1 | Given a `finish_goods` row with code `GOR-31` and no item with SKU `GOR-31`, when a BARDAT file with code `GOR-31` is previewed, then the row is invalid with "Produk 'GOR-31' tidak ditemukan" | `/outlet/bardat/upload` | route test |
| AC3 | BR1 | Given an RM item SKU `RM-10` and an FG item SKU `GOR-32` in Trash, when a file with both codes is previewed, then both rows are invalid with "tidak ditemukan" | upload | service test |
| AC4 | BR2 | Given a valid preview with item `GOR-30`, when the item goes to Trash and the user saves, then the API answers 409 "Master berubah sejak preview, buat preview ulang" and the file is not replaced | upload save | route test |
| AC5 | BR3 | Given a saved Sales file with codes `GOR-30` (FG item "Gorgeous 30ml", in Trash) and `ZZZ-1` (no item), when the grid opens, then `GOR-30` shows "Gorgeous 30ml" and `ZZZ-1` shows no name | `/outlet/sales` | route test |
| AC6 | BR4 | Given sales for codes `A` (FG item), `B` (no item), and `C` (FG item in Trash), when Safety Stock runs, then only `A` has a row and the excluded products total is 2 | `/outlet/sales/safety-stock` | service test |
| AC7 | BR5 | Given FG items `A` ACTIVE, `B` NEW_LAUNCHING, `C` DISCONTINUE, each with sales, when Safety Stock runs without `status`, then only `A` shows; with `status=ACTIVE,NEW_LAUNCHING,DISCONTINUE` and sort `product_code` desc, then the order is `A`, `B`, `C` | safety stock | route test |
| AC8 | BR5 | Given any user with `outlet:sales:read`, when the query has `status=FAVOURITE`, then the API answers 422 | safety stock | route test |
| AC9 | BR6 | Given item `A` in item category `parfum` and item `B` in `hampers-lebaran`, both with sales, when `category_slug=parfum`, then only `A` shows; the picker lists the item categories | safety stock | route test; UI test |
| AC10 | BR7 | Given item `A` with `is_others = true` and item `B` with `false`, both with sales, when `include_others=false`, then only `B` shows | safety stock | service test |
| AC11 | BR8 | Given the browser holds a saved selection with `status ["ACTIVE","FAVOURITE"]` from before S10, when the user opens Safety Stock, then the default selection (ACTIVE, all categories, Others on) applies | safety stock | logic test |
| AC12 | BR9 | Given a user with every outlet key, when they call `GET /api/app/outlet/stock` or `GET /api/app/outlet/stock/<slug>`, then the API answers 404 | API | route test |
| AC13 | BR10 | Given a user with `outlet:item-stock:read`, when they open `/outlet/stock`, then the outlet item stock list shows; `/outlet/stock/transfer/new`, `/outlet/stock/condition/<slug>`, `/outlet/stock/sales-import/new`, and `/outlet/stock/<itemId>` open the same screens as before; `/outlet/item-stock` shows the not-found page | web routes | logic test; QA black box |
| AC14 | BR10 | Given a user with `outlet:item-stock:read`, when the sidebar renders, then it has one "Stok Outlet" entry at `/outlet/stock` and no "Stok Item Outlet" entry | sidebar | logic test |
| AC15 | BR11 | Given a user with `outlet:read` and `outlet:item-stock:read`, when they open `/outlet/OUT-1`, then the page has no stock card and "Lihat Stok" opens `/outlet/stock?outlet=out-1`; a user with `outlet:read` only sees no "Lihat Stok"; an outlet in Trash shows no "Lihat Stok"; a user with `outlet:item-stock:read` only gets the no-access page | `/outlet/$slug` | UI test; logic test |
| AC16 | BR12 | Given role R with `["outlet:stock:read","supplier:read","outlet:item-stock:read"]` and role S without the key, when the migration runs twice, then R holds `["supplier:read","outlet:item-stock:read"]` and S is unchanged | migration | migration test |
| AC17 | BR12 | Given the registry after S10, when a role permission save (`PUT /rbac/role/:id/permissions`) sends `outlet:stock:read`, then the API answers 422 "Permission key tidak valid: outlet:stock:read" (`role.service.ts:54-64`) | `/rbac` role save | route test |
| AC18 | BR13 | Given the S8 forecast tests, when the suite runs after S10, then they pass unchanged | forecast | existing tests |

## Abuse cases

| ID | Case | Expected |
|---|---|---|
| AB1 | A user puts an RM item SKU in a Sales file to load sales on a raw material | Row invalid (BR1, AC3) |
| AB2 | A user sends a status or category value outside the item lists in the Safety Stock URL | 422 for status (AC8); an unknown category slug matches no item |
| AB3 | A user opens a bookmarked old URL `/outlet/item-stock/...` or calls the old stock API | Not-found page or 404; no old FG stock data leaks (AC12, AC13) |
| AB4 | A role keeps the removed key in a stale browser session | The key guards no route; the next role save refuses it (AC17) |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D09 | Every lookup keeps its batch of at most 1000 codes per query; no per-row query | Existing pattern (`safety-stock.service.ts:24-35`, `view.service.ts:19-27`) |
| D11 | No new entity and no delete path. Old outlet `fg_stocks` rows stay | Nothing is deleted before S12 (Decision 2026-12-07) |
| H06 | Breaking contract change: Safety Stock status values; `@erp/shared/outlet/stock` removed | Only the web reads these routes; it changes in this branch |
| S01 | No new key; `outlet:stock:read` removed from the registry and the roles; the item category picker reads the global lookup `GET /item/category` | BR12; S01 global lookup exception (BSEC001 allowlist) |
| ADR 0029 | Not applied | No table keyed by an FG id; the files hold codes (weak point 1) |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | slices-todo S10; Decision 2026-12-08 items 4–6 |
| C2 | Actors, permissions, scope | Clear | `permissions.ts:166-180`; user Q3; no new key |
| C3 | Scope and non-goals | Clear | brief; user Q1–Q4 |
| C4 | Rules and examples | Clear | BR1–BR13, AC1–AC18 |
| C5 | Data, lifecycle, delete strategy | Clear | JSON files unchanged; old `fg_stocks` rows kept until S12; role key data migration (BR12) |
| C6 | States and transitions | Clear | item status read only; no new state |
| C7 | UX flow and list mode | Clear | existing screens; list modes unchanged; URL move (BR10); detail action (BR11) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB4; AC4 master change race |
| C9 | Integrations and background work | Clear | integration outlet paths out (S11, BR13); no job change |
| C10 | Non-functional, privacy, compliance | Clear | upload limits unchanged; 1000-code chunk lookups kept; least privilege (BR12) |
| C11 | Impact on modules and the contract | Clear | Codebase findings; breaking `outlet/safety-stock` and removed `outlet/stock` contract, web only |
| C12 | Terminology | Clear | item, SKU, FG item, outlet item stock (`docs/product-context.md`, item README) |
| C13 | Completion signal | Clear | AC1–AC18; release gate ID1–ID6 |

## Clarifications

### Session 2026-12-16

- Q1: Safety Stock filters on items? → A: Map all: status → item status (default ACTIVE), category → item category,
  Others → `Item.is_others`. Applied: BR5–BR8, ID2, ID3.
- Q2: Replacement of the FG stock card on the outlet detail page? → A: An action to the outlet item stock filtered by
  the outlet, no new endpoint. Applied: BR11, ID5.
- Q3: Old key `outlet:stock:read`? → A: Remove it from the registry and from the roles (data-only migration).
  Applied: BR12, ID6.
- Q4: Redirect from `/outlet/item-stock/*`? → A: "Tetap stock saja dong": the screens live at `/outlet/stock/*`
  only, with no redirect. Applied: BR10, ID4. The user confirmed this reading at the Ready stop (2026-12-16).

### Session 2026-12-16 (design)

- No open design choice: the floorplans, list modes, and feature folders stay; the findings answer the rest.
- Design detail: "Lihat Stok" hides for an outlet in Trash, because such an outlet holds no item stock
  (`outlet.service.ts:238-258`). Applied: BR11, AC15, ui.md.

Defaults from existing rules (no question, "no question when a rule exists"):
- Match by FG item SKU, exact text, any status: S8 BR9 (BR1).
- Unknown code: invalid row, as today (BR1).
- Grid names include items in Trash, as today (BR3).
- Sidebar label "Stok Outlet" for the one remaining entry (BR10): the label of the old entry at the same URL.

## Ready

Ready: 2026-12-16, user (Mikael, SA). The Definition of Ready holds (`feature-discovery` step 7).
Next: SA — the `ui.md` requirements (`feature-design` step 6 part A): `/outlet/stock/*` URL move, sidebar entry, the
outlet detail action "Lihat Stok", and the Safety Stock filters on item status and item category.

SA hand-off 2026-12-16 (Mikael, SA executor claude:claude-opus-5-5): self-review part A PASS. Every answer of the session
is applied, no invented rule (0 ASSUMPTION), every AC is testable, `ui.md` has the Screen design decisions before the
Elements table, every Elements row names its data, endpoint, key, and AC, and the permission matrix has no empty cell.
Open for ARC: none. ARC (same holder) wrote `api.md`, `data.md`, `flow.md`; self-review part B PASS. Next: DESIGN review.

## Open questions

- none
