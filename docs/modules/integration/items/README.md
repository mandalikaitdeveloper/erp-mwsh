# Integration API on items (item slice S11)

Status: implemented on `feature/item-s11-integration` ([plan](../../../plans/2026-12-17-item-s11-integration.md)); QA pending
Files: [ui](ui.md) · [api](api.md) · [data](data.md) · [flow](flow.md)
Owner modules: backend `apps/api/src/modules/integration/` (catalog/fg, outlet-stock, stock-document), the item stock
outlet writers `apps/api/src/modules/application/warehouse/stock/` (outlet, outlet-sales); contract
`packages/shared/src/integration/`; OpenAPI `apps/api/src/lib/integration-openapi.ts`, `docs/integration/openapi.v1.json`;
web docs panel `apps/web/src/features/integration-client/`
Base path: `/api/integration/v1`
Branch: `feature/item-s11-integration` (from `staging` 85a78d43e)
Job: item slice S11, order 7 of the module moves ([item slices → Principle and order](../../item/slices-todo.md#principle-and-order-user-2026-12-07)).
Behavior baseline: [stock-document](../stock-document/README.md) (BR1–BR20), `docs/integration/README.md`, and the
code on `staging` 85a78d43e. A rule of those files that this file does not change keeps its text on items.

## Purpose

The Integration API reads and writes the item master and the item stock, not `finish_goods` and `fg_stocks`. The
integration module changes in place on `staging` (Decision 2026-12-07). Production gets the change only at the final
release (D5).

## Problem and impact

- **Problem.** Three integration paths still use the old FG master and the old stock: the FG catalog (cursor feed,
  `/page`, `/filter-options`), the outlet stock read, and the stock documents. After S10, the ERP screens show only
  the outlet item stock, so POS sales posted through the stock documents are not visible in ERP. [Certain]
- **Who.** Integration clients: POS (outlet stock read, stock documents) and Ecommerce (catalog, outlet stock read,
  later stock documents). ERP users of the outlet item stock.
- **Outcome.** Every integration path reads FG items by SKU and the live item stock. POS documents post to the item
  stock ledger at the outlet. ERP writers do not double-count the stock of an outlet that POS owns.
- **Success signal.** AC1–AC26 pass. The wire baseline of each changed endpoint differs from its saved baseline only
  by the intended differences ID1–ID11.
- **Non-goals.** The endpoints that do not read FG or RM: `outlets`, `catalog/outlets`, `warehouses`, `auth`
  (no change). `forecast-groups` (done in S8). The integration purchase order (removed in S4, BR19 of
  [po-qc-items](../../purchase/po-qc-items/README.md)). The integration client admin (`stock_outlet_codes` unchanged).
  The old FG stock screens and their outlet guard (removed in S12). The migration script and the release gate (S12).
- **Affected data.** `items`, `item_categories`, `finish_good_sizes`, `item_stock_balances`, `item_stock_movements`
  (read and write); `integration_stock_documents` (header, unchanged shape); `integration_client_outlets` (read).
  No new table.

### Weak points of the request

1. **The item ledger refuses a negative balance; the old POS path allowed it.** `postItemStockEntries` keeps every
   balance nonnegative (`apps/api/src/lib/item-stock-ledger.ts:283-290`). Old stock-document BR11 let only POS go
   negative. User decision: refuse the document (Q4). Consequence: old BR10 and BR13 ("documents have no order",
   `opening` as a delta in any arrival order) no longer hold. A sale that arrives before its receipt is refused. POS must
   send documents in posting order and retry a refused one. This is a breaking change for POS (Rollout). [Certain]
2. **Item stock at an outlet has no "managed by an integration client" guard.** The old FG adjust and reject refuse a
   managed outlet (`apps/api/src/lib/stock-ledger.ts:77-103`). The item outlet adjust, the condition move, and the sales
   import (`warehouse/stock/outlet/outlet.service.ts:222,340,446`, `warehouse/stock/outlet-sales/`) have no such check.
   POS and ERP can then both post the same sale. User decision: port BR6 in part (Q5, BR16). [Certain]
3. **Items have no `slug`.** The catalog feed and the outlet stock use `slug` as a wire field and as the cursor key
   (`apps/api/src/lib/integration-catalog.ts:7-80`). User decision: remove the field (Q3, Q8). A cursor made before S11
   holds a slug; the new cursor must refuse it, or a client skips rows without an error (BR3). [Certain]
4. **The item ledger refuses an item in Trash.** Old BR7 accepted an FG in Trash. The item ledger refuses it
   (`assertLiveTargets`, `item-stock-ledger.ts:313`), and the outlet sales import does the same (item-stock BR89).
   BR10 follows the item ledger (rule exists; no question). [Certain]
5. **Fresh start empties the integration data on `staging`.** No FG item and no outlet item balance exists until the
   users enter them. The catalog and the outlet stock answer empty lists. User accepted this (Q7). [Certain]

## Codebase findings

- Routes: `apps/api/src/modules/integration/integration.routes.ts:30-36`. Only `catalog/fg`, `outlet-stock`, and
  `stock-document` read FG or the old stock (grep of `finishGood`, `fg_stocks`, `postStockEntries` in the module). [Certain]
- Catalog FG: `catalog/fg/fg.service.ts:12-90` selects `slug, code, name, gender, status, is_others, size, category,
  unit, description, created_at, updated_at, deleted_at` from `finish_goods`; filter options read
  `finish_good_categories` and `finish_good_sizes`. The keyset helper `lib/integration-catalog.ts` orders by `slug`
  and `(updated_at, slug)`; it also serves `catalog/outlets` (outlets keep `slug`). [Certain]
- Item master: `items.sku` unique, `type` FG or RM, `category_id` → `item_categories (slug, name)`, `size_id` →
  `finish_good_sizes`, `gender` and `size` required for FG by CHECK (`prisma/migrations/20261127200000_item_others_both_types/migration.sql:18`),
  status `ACTIVE | NEW_LAUNCHING | DISCONTINUE` (no PENDING, no FAVOURITE), soft delete `deleted_at`. [Certain]
- Old FG status values: `PENDING, ACTIVE, FAVOURITE, DISCONTINUE, NEW_LAUNCHING` (`packages/shared/src/enums.ts:6`),
  used by the catalog `status` filter and the response enum (`packages/shared/src/integration/catalog/fg/fg.schema.ts:40`). [Certain]
- Outlet stock: `outlet-stock/outlet-stock.service.ts:36-113` reads `fg_stocks` GOOD of the current business month,
  keyset by FG slug, with `fg_codes` (all codes in one answer, qty 0 when no row) or cursor paging (`qty <> 0`). [Certain]
- Item outlet stock: `item_stock_balances` has one live row per item, outlet, and condition (GOOD, RETURN at outlets,
  S7f) with `updated_at`; no month (ADR 0023). FG items only at outlets (item-stock BR76). [Certain]
- Stock documents: `stock-document/stock-document.service.ts:144-233` stores the header, then posts to `fg_stocks`
  through `postStockEntries` with `negativeBalance: "allow"`, period from `occurred_at`, idempotency scope
  `integration:<client id>`, and the movement id unique on `stock_movements (idempotency_scope, idempotency_key)`. [Certain]
- Item ledger: `postItemStockEntries` (`lib/item-stock-ledger.ts:291-332`) supports `idempotency_scope`, a key per
  entry, replay by key, a nonnegative balance, the database clock as the movement time, and `400 STOCK_INSUFFICIENT`
  with details per refused entry (`:141-145`). `item_stock_movements` has the unique `(idempotency_scope, idempotency_key)`. [Certain]
- Outlet sales import (S7g): positive QTY posts GOOD out, negative QTY posts RETURN in, at the outlet (item-stock BR90).
  It refuses an unknown, RM, or trashed SKU (BR89). [Certain]
- Managed outlet: `lockOutletsForStockWrite` (`lib/stock-ledger.ts`) returns the client of each outlet; the old FG
  adjust and reject answer 409 `STOCK_LOCATION_INTEGRATION_MANAGED`; outlet trash answers 409 `OUTLET_INTEGRATION_ASSIGNED`. [Certain]
- Baseline pattern (S8): `apps/api/src/test/integration/forecast-group.baseline.test.ts` and
  `baseline/forecast-groups.shape.json`. No baseline exists for catalog FG, outlet stock, or stock documents. [Certain]
- Docs and tools: `lib/integration-openapi.ts`, `scripts/integration-openapi.ts`, `docs/integration/openapi.v1.json`
  (drift test `src/test/integration/openapi.test.ts`), the Postman sync `scripts/sync-postman.ts`, and the web panel
  `features/integration-client/integration-docs.openapi.ts` (L193: run its tests when the OpenAPI file changes). [Certain]
- Leftover docs: `docs/modules/integration/purchase-order/` describes the endpoint that S4 removed. [Certain]
- Practice: S8 removed the member `slug` of the integration forecast group (breaking; clients read `code`)
  ([fg-items README](../../forecast/fg-items/README.md)). S10 narrowed status and category filters to the item lists
  and answers 422 for an old status ([outlet items](../../outlet/items/README.md) BR5, BR6).
- Practice: an opaque keyset cursor must change its payload shape when its key changes, so an old token fails
  validation instead of resuming at a wrong position (L048 business code as the integration key; `catalog.schema.ts:28-43`
  already answers "Cursor tidak valid" for an unknown payload).

## Intended differences (release gate)

| ID | Before (old FG) | After (items) | Source |
|---|---|---|---|
| ID1 | Catalog FG rows have `slug` | Field `slug` removed; `code` = item SKU | user Q3 |
| ID2 | Catalog cursor keyed by slug | Cursor keyed by SKU; a cursor made before S11 answers 422 | BR3 |
| ID3 | `status` values include PENDING, FAVOURITE | `ACTIVE, NEW_LAUNCHING, DISCONTINUE`; another filter value answers 422 | S10 precedent |
| ID4 | `category` and `category_slug` on FG categories | On item categories | S10 precedent |
| ID5 | Outlet stock rows have `fg_slug` | Field `fg_slug` removed; `fg_code` = item SKU | user Q8 |
| ID6 | Outlet stock qty = GOOD of the current month | qty = GOOD + RETURN of the live balance | user Q6 |
| ID7 | Stock document accepts an FG in Trash | Item in Trash answers 422 | item ledger, item-stock BR89 |
| ID8 | Stock document may make a balance negative | A negative result refuses the document: 400 `STOCK_INSUFFICIENT` | user Q4 |
| ID9 | Documents apply in any order | Order matters: a sale before its receipt is refused | user Q4 |
| ID10 | `refund` posts GOOD in | `refund` posts RETURN in | user Q9 |
| ID11 | Movement in the month of `occurred_at` | Movement at the posting time; `occurred_at` stays information | ADR 0023 |

## Actors and permissions

| Actor | Access | Change |
|---|---|---|
| Integration client with `integration:catalog:read` | catalog FG paths | none |
| Integration client with `integration:outlet-stock:read` | outlet stock | none |
| Integration client with `integration:stock:write` | stock documents at its own outlets (BR4 old) | none |
| ERP user with outlet item stock write keys | adjust, condition move, sales import at an outlet | refused at a managed outlet (BR16) |

No new permission key and no new scope.

## Scope

In: catalog FG (3 endpoints), outlet stock, stock documents, the managed-outlet guard on item outlet writers, wire
baselines, OpenAPI, Postman, the web docs panel, `docs/integration/README.md`, the purchase-order docs status, and the
Task 0 docs sync of `docs/modules/item/slices-todo.md`.

Out: see Non-goals.

## Business rules

| ID | Rule | Source | Layer | Status |
|---|---|---|---|---|
| BR1 | `GET /catalog/finished-goods` reads FG items. Full mode lists live FG items; incremental mode lists FG items with `updated_at` after `updated_since`, items in Trash included with `deleted_at`. Row fields: `code` (SKU), `name`, `gender`, `status`, `size`, `category` (item category name), `unit` (unit name), `description`, `is_others`, `created_at`, `updated_at`, `deleted_at`. No `slug` | user Q3; `fg.service.ts:12-47` | contract, service | implemented |
| BR2 | The catalog `codes` filter matches the SKU exactly; `search` matches the SKU or the name, case-insensitive. RM items never appear | `integration-catalog.ts:26-31` | service | implemented |
| BR3 | The FG catalog cursor is keyed by SKU (full) and by `(updated_at, SKU)` (incremental). Its payload shape differs from the slug cursor, so a cursor made before S11 answers 422 "Cursor tidak valid". The outlet catalog cursor keeps its slug key | weak point 3 | contract, service | implemented |
| BR4 | `GET /catalog/finished-goods/page` lists live FG items, order `updated_at` desc then SKU asc. Filters `category_slug` (item category slug), `size`, `status`, `gender`, `search` combine with AND. Row fields as BR1 without `description`, `created_at`, `updated_at`; `deleted_at` is always null | `fg.service.ts:49-74`; S10 BR6 | contract, service | implemented |
| BR5 | Item status values are `ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE`. A `status` filter with another value answers 422 | S10 BR5; ID3 | contract | implemented |
| BR6 | `GET /catalog/finished-goods/filter-options` lists every item category (slug, name; by name, then slug) and every size, each capped at the existing maximum. Master data, not usage | `fg.service.ts:77-90`; S10 BR6 | service | implemented |
| BR7 | `GET /outlets/:code/stock` reads the live item balances of FG items at the outlet. `qty` = GOOD + RETURN. Row fields: `fg_code` (SKU), `fg_name` (item name), `qty`, `updated_at` (latest of the two balance rows, null without a row). No `fg_slug` | user Q6, Q8; ADR 0023 | contract, service | implemented |
| BR8 | Without `fg_codes`: rows of live FG items with `qty <> 0`, order SKU asc, cursor by SKU, default take unchanged. With `fg_codes`: one row per requested code in SKU order, qty 0 and `updated_at` null without a balance; each code must be the SKU of a live FG item, else 422 naming the codes in input order | `outlet-stock.service.ts:21-62` | service | implemented |
| BR9 | `last_updated_at` is the latest `updated_at` of the GOOD and RETURN balances of live FG items at the outlet, null without a balance | `outlet-stock.service.ts:82-90` | service | implemented |
| BR10 | A stock document line `fg_code` must be the SKU of an FG item not in Trash. An unknown, RM, or trashed SKU answers 422 on `lines.<n>.fg_code`; nothing is written | weak point 4; item-stock BR89 | service | implemented |
| BR11 | Each nonzero line posts one item stock movement at the outlet: `refund` posts RETURN; every other kind posts GOOD. The delta is posted as sent, at the posting time of the server. The actor is `integration:<client code>`; the reason is the kind; one posting group per line (user Q11). The header keeps `occurred_at` and its period as information | user Q9; ADR 0023 decision 3; old BR15 | service | implemented |
| BR12 | A line that makes its balance negative refuses the whole document: 400 `STOCK_INSUFFICIENT` with one detail per refused line, and nothing is written (no header). A later post of the same `document_id` is a new attempt, not a replay | user Q4; `item-stock-ledger.ts:141-145` | service | implemented |
| BR13 | The sign check per kind, the time window of `occurred_at`, the line limit, the body limit, the scope, and the outlet-per-client check stay as old BR1, BR4, BR9, BR12, BR16 | old stock-document README | service | implemented |
| BR14 | A nonzero `movement_id` is unique per client across the old `stock_movements` and the new `item_stock_movements`. Reuse answers 422 | old BR8 | service | implemented |
| BR15 | Replay by `(client, document_id)` and the request hash stay as old BR2 and BR3, also for a document applied before S11 (its movements stay in the old ledger) | old BR2, BR3 | service | implemented |
| BR16 | At an outlet set on an integration client, the item outlet adjust, the condition move and its reversal, the outlet sales import post (worker), and the sales import cancel answer 409 `STOCK_LOCATION_INTEGRATION_MANAGED` (the worker job ends FAILED with that message). The sales import preview answers 200 with each row of a managed outlet as an error row "Outlet dikelola client integrasi", so execute refuses the whole file (item-stock BR89 rule). Item transfers between a Warehouse and that outlet stay allowed | user Q5; old BR6 | service | implemented |
| BR17 | Operating rule for POS (Rollout): POS sends no `receipt` or `transfer_in` for goods that an ERP item transfer delivered; ERP posts them at receive | user Q5 | runbook | implemented |
| BR18 | After S11 the Integration API reads and writes no `finish_goods`, `finish_good_categories`, `fg_stocks`, or `stock_movements` row, except the BR14 and BR15 lookups. Old rows stay until S12 | ADR 0029; user Q7 | service | implemented |
| BR19 | Before a task changes an endpoint, its wire baseline (one shape JSON per endpoint, S8 pattern) is saved from `staging` behavior. After the change, the baseline differs only by ID1–ID11 | slices-todo S0.1 | test | implemented |
| BR20 | OpenAPI (`openapi.v1.json`), Postman, the web docs panel, and `docs/integration/README.md` describe the item fields; the drift test passes | slices-todo S11 | docs, web | implemented |
| BR21 | `docs/modules/integration/purchase-order/README.md` carries the status "Removed" with a link to po-qc-items; the other files stay as history | user Q10; already done in S4-1 (`purchase-order/README.md:3`) | docs | implemented |

## Acceptance criteria

| ID | Rule | Example (Given / When / Then) | Where | Proof |
|---|---|---|---|---|
| AC1 | BR1 | Given FG item `GOR-30` (item category "Parfum", size 30, unit PCS, ACTIVE) and RM item `RM-10`, when a client calls the feed without cursor, then one row has `code` `GOR-30`, `category` "Parfum", `size` 30, and no `slug` key; `RM-10` is absent | feed | route test |
| AC2 | BR1 | Given FG item `GOR-31` moved to Trash after T, when the client calls with `updated_since=T`, then the row `GOR-31` has `deleted_at` set | feed | route test |
| AC3 | BR2 | Given FG items `GOR-30` and `GOR-31`, when `codes=GOR-30`, then only `GOR-30`; when `search=gor-3`, then both | feed | route test |
| AC4 | BR3 | Given three FG items and `take=2`, when the client follows `next_cursor`, then it gets the third item once and `next_cursor` null | feed | route test |
| AC5 | BR3 | Given a cursor encoded with the old full payload `{m:"full", s:"edp-rose-30ml"}`, an old incremental payload `{m:"inc", u:"2026-10-15T01:02:03.456Z", s:"edp-rose-30ml"}`, or the text `abc`, when the client sends each one to the FG feed or to the outlet stock, then 422 "Cursor tidak valid" | feed, outlet stock | route test |
| AC6 | BR4 | Given FG items in item categories `parfum` and `hampers`, when `/page?category_slug=parfum`, then only the `parfum` items, each without `slug` | page | route test |
| AC7 | BR5 | Given any client with the scope, when `/page?status=FAVOURITE`, then 422 | page | route test |
| AC8 | BR6 | Given item categories `hampers` and `parfum` with no item in `hampers`, when filter options are read, then both categories show, `hampers` first | filter-options | route test |
| AC9 | BR7 | Given outlet `OUT-1` with item `GOR-30` GOOD 5 and RETURN 2, when the client reads `/outlets/OUT-1/stock`, then the row `GOR-30` has `qty` 7 and no `fg_slug` | outlet stock | route test |
| AC10 | BR8 | Given `GOR-30` GOOD 0 RETURN 0 and `GOR-31` GOOD 3 at `OUT-1`, when the client reads without `fg_codes`, then only `GOR-31` | outlet stock | route test |
| AC11 | BR8 | Given live FG item `GOR-32` with no balance at `OUT-1`, when `fg_codes=GOR-32`, then one row with `qty` 0 and `updated_at` null | outlet stock | route test |
| AC12 | BR8 | Given RM item `RM-10` and no item `ZZZ`, when `fg_codes=ZZZ,RM-10`, then 422 naming `ZZZ, RM-10` | outlet stock | route test |
| AC13 | BR9 | Given balances at `OUT-1` updated at 10:00 (GOOD) and 11:00 (RETURN), when read, then `last_updated_at` is 11:00 | outlet stock | service test |
| AC14 | BR10 | Given FG item `GOR-33` in Trash, when POS posts a `sale` line for `GOR-33`, then 422 on `lines.0.fg_code` and no header | stock documents | route test |
| AC15 | BR10 | Given RM item `RM-10`, when POS posts a line for `RM-10`, then 422 on `lines.0.fg_code` | stock documents | route test |
| AC16 | BR11 | Given `GOR-30` GOOD 5 at `OUT-1`, when POS posts `sale` qty −2, then 200 `applied` and GOOD is 3; one item movement OUT with actor `integration:<client code>` and reason `sale` | stock documents | route test |
| AC17 | BR11 | Given `GOR-30` RETURN 0 at `OUT-1`, when POS posts `refund` qty 1, then RETURN is 1 and GOOD is unchanged | stock documents | route test |
| AC18 | BR12 | Given `GOR-30` GOOD 1, `GOR-31` GOOD 5, and `GOR-32` GOOD 0, when POS posts a `sale` with −2 for `GOR-30`, −1 for `GOR-31`, and −1 for `GOR-32`, then 400 `STOCK_INSUFFICIENT` with details for lines 0 and 2; all three balances unchanged; no header row and no item movement for the `document_id` | stock documents | route test |
| AC19 | BR12 | Given the document of AC18 was refused, when POS posts a `receipt` of 5 for `GOR-30` and of 1 for `GOR-32`, and then repeats the AC18 document with the same `document_id` and body, then the answer is 200 `applied` (not `replayed`), GOR-30 is 4, GOR-31 is 4, GOR-32 is 0, and one header exists | stock documents | route test |
| AC20 | BR14 | Given `movement_id` M was used by a document applied before S11 (old ledger), when a new document reuses M on a nonzero line, then 422 | stock documents | service test |
| AC21 | BR15 | Given a document applied, when POS repeats it with the same body, then 200 `replayed` with the same `movement_ids`; with another body, 409 `IDEMPOTENCY_CONFLICT` | stock documents | route test |
| AC22 | BR16 | Given outlet `OUT-1` set on client POS, when an ERP user adjusts `GOR-30` at `OUT-1`, moves its condition, or reverses a condition move made before the assignment, then 409 `STOCK_LOCATION_INTEGRATION_MANAGED`; at outlet `OUT-2` without a client, the same writes succeed | outlet writers | route test |
| AC25 | BR16 | Given outlet `OUT-1` set on client POS, when an ERP user previews a sales file with rows for `OUT-1` and `OUT-2`, then 200 with the `OUT-1` row as an error row "Outlet dikelola client integrasi" and execute refused; when the outlet is assigned after a clean preview and before the worker posts, the job ends FAILED with the 409 message and nothing posts; a cancel of an import at `OUT-1` answers 409 | sales import | route test; worker test |
| AC26 | BR11 | Given `GOR-30` GOOD 5 at `OUT-1`, when POS posts one `sale` document with two lines for `GOR-30` (−1 and −2), then 200 `applied`, GOOD is 2, and two item movements exist with qty_before/qty_after 5→4 and 4→2, each with its own posting group | stock documents | route test |
| AC23 | BR16 | Given outlet `OUT-1` set on client POS, when an ERP user sends and receives an item transfer from a Warehouse to `OUT-1`, then the transfer posts | transfer | route test |
| AC24 | BR19 | Given the saved baselines, when the suite runs after the change, then each shape differs from the `staging` baseline only by the listed ID rows | baseline | baseline test |

## Abuse cases

| ID | Case | Expected |
|---|---|---|
| AB1 | A client posts an RM SKU to move raw material stock at an outlet | 422 (BR10, AC15) |
| AB2 | A client replays a cursor made before S11 to skip or repeat rows | 422 (BR3, AC5) |
| AB3 | An ERP user adjusts a POS outlet to hide a shortage that POS also posts | 409 (BR16, AC22) |
| AB4 | POS posts a large sale to drive a balance negative and hide shrinkage | 400, nothing written (BR12, AC18) |
| AB5 | A client posts at the outlet of another client | 422 one message (old BR4, unchanged) |
| AB6 | A client reuses a `movement_id` of an old-ledger document to dodge the uniqueness | 422 (BR14, AC20) |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Breaking wire change for integration clients: ID1–ID11 | User Q3, Q4, Q6, Q8, Q9; Rollout note in this file and `docs/integration/README.md` |
| D11 | No new entity and no delete path. Old rows stay | ADR 0029; Decision 2026-12-07 |
| S01 | No new key or scope | Existing scopes cover the paths |
| S05 | The outlet-per-client check stays one message for unknown and foreign outlets | old BR4 |
| ADR 0029 | No table gets `item_id`: the integration header stores lines as JSON with codes; the movements go to the item ledger | Codebase findings |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | slices-todo S11; BRIEF; S10 README weak point 3 |
| C2 | Actors, permissions, scope | Clear | existing scopes; no new key |
| C3 | Scope and non-goals | Clear | Codebase findings; user Q10 |
| C4 | Rules and examples | Clear | BR1–BR21, AC1–AC26 |
| C5 | Data, lifecycle, delete strategy | Clear | no new table; old rows kept (BR18, user Q7) |
| C6 | States and transitions | Clear | item status read only; document status `applied` or `replayed` unchanged |
| C7 | UX flow and list mode | Clear | No new screen; [ui.md](ui.md) names the message of the BR16 guard on the existing outlet screens |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB6; AC5, AC18–AC21 |
| C9 | Integrations and background work | Clear | POS and Ecommerce impact in Rollout; the sales import worker refuses at a managed outlet (BR16) |
| C10 | Non-functional, privacy, compliance | Clear | limits unchanged (BR13); nonnegative stock invariant kept (BR12) |
| C11 | Impact on modules and the contract | Clear | Codebase findings; breaking `@erp/shared/integration/catalog`, `outlet-stock` |
| C12 | Terminology | Clear | item, SKU, FG item, outlet item stock, managed outlet (`docs/product-context.md`, item-stock README) |
| C13 | Completion signal | Clear | AC1–AC26; release gate ID1–ID11 |

## Clarifications

### Session 2026-12-17

- Q1 (roster): run shape? → A: pipeline per BRIEF, with BE = Sonnet and FE = Sonnet ("Be sonnet de sonnet"); reviewer
  Codex gpt-6-luna medium in parallel slices.
- Q2: GitHub milestone and issues? → A: ya.
- Q3: catalog `slug` (items have none)? → A: remove the field. Applied: BR1, BR3, ID1, ID2.
- Q4: negative balance from a stock document? → A: refuse the document. Applied: BR12, ID8, ID9, weak point 1.
- Q5: ERP item writers at an outlet that POS owns? → A: port BR6 in part (adjust, condition move, sales import refused;
  transfers allowed; POS sends no receipt for ERP transfers). Applied: BR16, BR17.
- Q6: what the outlet stock reads? → A: GOOD + RETURN. Applied: BR7, ID6.
- Q7: old rows hidden before S12, empty integration data on `staging`? → A: accepted. Applied: BR18, weak point 5.
- Q8: outlet stock `fg_slug`? → A: remove it. Applied: BR7, ID5.
- Q9: condition of `refund`? → A: RETURN. Applied: BR11, ID10.
- Q10: leftover purchase-order docs? → A: mark them removed. Applied: BR21. Design check: S4-1 already added the
  "Removed" banner (`purchase-order/README.md:3`), so no edit is left.

### Session 2026-12-17 (design)

- Q11: a document with two lines of the same SKU (the item ledger unique `(posting_group_id, item_id, outlet_id,
  stock_condition)`)? → A: accept; one posting group per line. Applied: BR11, data.md → Movement of a stock document line.
- Design reading (ARC, no question): BR16 "sales import" covers its preview, its post, and its cancel; all three write
  or prepare a write at the outlet. Item transfers stay allowed (user Q5).

## Rollout

- **Release.** S11 reaches production only with the final `staging` → `main` release (D5), together with S12.
- **Ecommerce (catalog).** Read `code` instead of `slug`. Drop every stored cursor and run one full sync; an old cursor
  answers 422. Map the status values to ACTIVE, NEW_LAUNCHING, DISCONTINUE; a `status` filter with PENDING or FAVOURITE
  answers 422. `category` and `category_slug` now name item categories: read the new slugs from `/filter-options`.
- **POS and Ecommerce (outlet stock).** Read `fg_code` instead of `fg_slug`. `qty` now includes RETURN stock.
- **POS (stock documents).** Send documents in posting order. Handle 400 `STOCK_INSUFFICIENT` as "retry later" (the
  document is not stored). Send `fg_code` as the item SKU. A `refund` goes to RETURN stock. Do not send `receipt` or
  `transfer_in` for goods that an ERP item transfer delivered (BR17).
- **ERP users.** At an outlet set on an integration client, the outlet adjust, condition move, and sales import are refused.

## Ready

Ready: 2026-12-17, user.

SA hand-off note (2026-12-17):
- No new screen. The BR16 refusal uses the existing error toast of the outlet stock screens, so `ui.md` has no
  Screen flow change. Next: `ARC`.
- SA self-review: every BR has at least one AC except BR13 (unchanged old rules, covered by the old stock-document
  tests), BR17 (operating rule, Rollout), BR18 (covered by AC1, AC9, AC16 reading only item rows), BR20 and BR21 (docs).
  Every rule that refuses has a negative AC (AC5, AC7, AC12, AC14, AC15, AC18, AC20, AC22).
- SA executor: this session (Claude Opus 5.5).
- GitHub: milestone #84; phase issues SA #979, ARC #980, BE #981, FE #982, QA #983.
- Open questions for ARC: the shape of the new catalog cursor payload (BR3); where the managed-outlet check lives for
  the item ledger (`lockOutletsForStockWrite` is in `lib/stock-ledger.ts`); the movement-id lookup across two ledgers (BR14).

## Open questions

None.
