# Warehouse stock opname — API

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/warehouse/stock-opname/`) and the route files in
`apps/api/src/modules/application/warehouse/stock-opname/`. This file lists endpoints,
permissions, and error cases. It does not copy Zod fields. Error envelope and codes:
`apps/api/docs/ERROR_HANDLING.md`.

Base path: `/api/app/warehouse/stock-opname`. The warehouse route mounts it before `/:slug`, as
it does `/clean` (`apps/api/src/modules/application/warehouse/warehouse.route.ts:17-62`).

Terms used below:

- **Scope**: the actor reads the Warehouse of the opname (`warehouse:read`, or the
  `warehouse:read:<slug>` key of that Warehouse, or a system position). Outside the scope the
  service answers 404 and the list leaves the row out (BR1, AB4).
- **PJ**: the actor is the `pic_account_id` of the opname, or a system position (BR7).
- **Not PJ**: the actor is not the `pic_account_id` of the opname. A system position counts as not
  PJ only when it is not the PJ account (BR18).

Every write body is a strict object: an unknown field such as `system_qty`, `status`, or
`tolerance_pct` answers 422 (AB1, AB9).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/` | List of opnames in the scope, paged (D10). Consumer: list | `warehouse:opname:read` | 200 | 401, 403, 422 | implemented |
| GET | `/pic-options?warehouse=<slug>` | Accounts that can be PJ of that Warehouse (BR2), with search, at most 50. Consumer: Plan dialog | `warehouse:opname:write` | 200 | 401, 403, 404, 422 | implemented |
| POST | `/` | Create a plan; copies the Warehouse tolerance (BR4); idempotency key per dialog open | `warehouse:opname:write` | 201; 200 on a replay | 400, 401, 403, 404, 409, 422 | implemented |
| PUT | `/:slug` | Edit date, period, or PJ while planned (BR5) | `warehouse:opname:write` | 200 | 401, 403, 404, 409, 422 | implemented |
| GET | `/:slug` | Header, summary, and decisions. Blind fields are null during the first count (BR10) | `warehouse:opname:read` | 200 | 401, 403, 404 | implemented |
| GET | `/:slug/items` | Items, paged for the infinite table (take ≤ 100). Blind fields are null during the first count | `warehouse:opname:read` | 200 | 401, 403, 404, 422 | implemented |
| POST | `/:slug/start` | "Mulai hitung": freeze and snapshot (BR6–BR9) | `warehouse:opname:write`, PJ | 200 | 401, 403, 404, 409 | implemented |
| PUT | `/:slug/counts` | Save counted quantities of up to 1,000 items (BR11, BR12) | `warehouse:opname:write`, PJ | 200 | 401, 403, 404, 409, 422 | implemented |
| GET | `/:slug/count-template` | CSV template: every item, empty count column, formula-safe cells (BR11, AB8) | `warehouse:opname:write` | 200 (`text/csv`) | 401, 403, 404, 409 | implemented |
| POST | `/:slug/counts/preview` | Parse an uploaded CSV, write nothing; answers valid and rejected rows (AC16) | `warehouse:opname:write`, PJ | 200 | 401, 403, 404, 409, 413, 422 | implemented |
| POST | `/:slug/finish` | "Selesai hitung": every item counted; compute the result; move to counted or waiting for approval (BR13–BR17) | `warehouse:opname:write`, PJ | 200 | 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/post` | Post an opname with every item within the tolerance (BR17, BR20–BR22). Body: `idempotency_key` (S11) | `warehouse:opname:write`, PJ | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/approve` | Approve and post an opname waiting for approval (BR18, BR20–BR22). Body: `idempotency_key` (S11) | `warehouse:opname:approve`, not PJ | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/return` | Return to counting with a note (BR18, BR19) | `warehouse:opname:approve`, not PJ | 200 | 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/cancel` | Cancel with a reason; a started opname ends its freeze (BR5, BR23) | `warehouse:opname:write` or `warehouse:opname:approve` (`requireAnyPerm`); the service checks the actor per status (flow.md) | 200 | 401, 403, 404, 409, 422 | implemented |
| PUT | `/api/app/warehouse/:slug/opname-tolerance` | Change the tolerance % of a `STANDARD` Warehouse (BR24). Lives in the stock-opname feature folder, mounted like the Warehouse stock route | `warehouse:opname:tolerance` | 200 | 400, 401, 403, 404, 422 | implemented |
| GET | `/api/app/warehouse/:slug` (existing) | Adds `opname_tolerance_pct` to the response (additive) | unchanged | 200 | unchanged | implemented |
| POST, GET | `/api/app/inventory/fg/stock/import/*`, `/api/app/inventory/rm/stock/import/*` | FG and RM stock CSV import | – | – | 404 after removal (BR25) | removed |
Every POST, PUT, and DELETE writes the activity log (BR27). The exception is `POST /:slug/counts/preview`.
It is a dry run and writes nothing; the count save writes the log. Each state change returns the new
detail, as `GET /:slug` does.

Idempotency (S11): plan create, post, and approve carry an `idempotency_key` (UUID). The server
stores scope, key, and `request_hash` with a unique constraint in the transaction of the effect.
A replay of the same key and payload by the same actor returns the first result with
`replayed: true` and writes no second activity log. The same key with another payload, or from
another actor, answers 409 `IDEMPOTENCY_CONFLICT`: the request hash covers the actor. A new key on a posted opname answers 409
`STOCK_OPNAME_STATUS_CONFLICT`.

## List query (`GET /`)

| Param | Values | Default |
|---|---|---|
| `search` | document number, at most 50 characters | none |
| `warehouse` | Warehouse slug in the scope; another slug gives an empty list | all of the scope |
| `status` | `PLANNED`, `COUNTING`, `COUNTED`, `WAITING_APPROVAL`, `POSTED`, `CANCELLED` | all |
| `stock_period` | `YYYY-MM` | all |
| `page`, `take` | page ≥ 1; take 1–500 (ADR 0026) | 1, 25 |
| `sortBy` | `document_number`, `scheduled_on`, `stock_period`, `status`, `updated_at` (D05) | `updated_at` |
| `sortOrder` | `asc`, `desc` | `desc` |

## Item query (`GET /:slug/items`)

| Param | Values | Default |
|---|---|---|
| `search` | item code or name, at most 100 characters | none |
| `uncounted_only` | boolean | false |
| `outside_only` | boolean; ignored while the result is hidden (BR10) | false |
| `page`, `take` | page ≥ 1; take 1–100 | 1, 100 |
| `sortBy` | `code`, `name`, `difference_pct` (only after the first finish) (D05) | `code` |
| `sortOrder` | `asc`, `desc` | `asc` |

## Response field names

The types live in `@erp/shared`.

| Part | Fields |
|---|---|
| Header | `slug`, `document_number`, `status`, `warehouse` (`slug`, `name`, `type`), `scheduled_on`, `stock_period`, `count_month`, `count_round`, `tolerance_pct`, `pj` (`id`, `name`), `created_by`, `started_at`, `finished_at`, `posted_at`, `cancelled_at`, `cancel_reason`, `updated_at` |
| Summary | `item_count`, `counted_count`; `outside_count` and `accuracy_pct` are null while the result is hidden |
| Decisions | `type` (`APPROVE`, `RETURN`), `note`, `round`, `decided_by` (`id`, `name`), `decided_at` |
| Item row | `id`, `entity_type`, `code`, `name`, `counted_qty`, `counted_at`; `system_qty`, `difference`, `difference_pct`, `within_tolerance` are null while the result is hidden |
| Counts preview | `valid` (`item_id`, `entity_type`, `code`, `counted_qty`), `valid_count`, `rejected` (`line`, `code`, `reason`) |
| List row | `slug`, `document_number`, `status`, `warehouse`, `scheduled_on`, `stock_period`, `pj`, `accuracy_pct` (null for `PLANNED` and while the result is hidden), `updated_at` |
| Count save row | `item_id`, `entity_type`, `counted_qty` |
| PJ option | `id`, `name`, `email` |

"Result hidden" means status `COUNTING` with `count_round` 1, or status `CANCELLED` with no
`finished_at` (BR10, ASSUMPTION A2, AC40).

## Count CSV

### SKU template

See the [SKU CSV plan](../../../plans/2026-12-02-stock-opname-sku-csv.md).

| Operation | Behavior |
|---|---|
| Download | Write `sku,counted_qty` with a blank count. Use the FG code or RM barcode. Omit RM items without a barcode. |
| Preview | Resolve the SKU against the items in the requested Stock Opname. Validate the quantity using the matched item type. |
| Compatibility | Accept the existing four-column and five-column headers. Accept genuine BOMs and one literal `ï»¿` prefix on the first header cell. |
| Invalid SKU | Reject missing, unknown, or ambiguous SKUs for rows with a count. Return the other valid rows. |
| SKU text | Trim both sides of the lookup. Preserve leading zeros and case. Tell Excel users to import through Data > Get Data > From File > From Text/CSV and choose Do not detect data types. [Excel detects CSV types automatically](https://support.microsoft.com/en-us/excel/import-data-from-data-sources-power-query). If Excel removes leading zeros and the altered SKU matches another item, preview cannot infer the original SKU. |
| Cell safety | Escape leading formula characters and apostrophes for the new format. Remove one matching escape on import. |
| Duplicate SKU | Keep the last valid row for an item. Reject invalid quantity rows without replacing earlier valid rows. Mark earlier valid rows as "duplikat". Legacy behavior is unchanged. |
| Save | Use the existing count request with the item ID and type returned by preview. |

### Current template and legacy upload

| Item | Rule |
|---|---|
| Template columns | `sku`, `counted_qty` (empty); use FG code or RM barcode. Omit RM items without a barcode. |
| Upload | one file, `text/csv`, at most 1 MB and 2,000 lines; header must match a supported format. The route sets `bodyLimit` and refuses a larger body with 413 before it parses (S06) |
| Excel and Sheets files | delimiter `,` or `;`, encoding UTF-8, UTF-16LE, or Windows-1252, MIME `application/vnd.ms-excel` accepted; `counted_qty` reads `,` or `.` as the decimal mark and refuses ambiguous or grouped numbers (ADR 0024 §1–§6); implemented ([plan](../../../plans/2026-12-02-csv-excel-sheets-compat.md)) |
| Legacy row match | Five-column files match by `item_id` within this opname. Four-column files match by exact `entity_type` + non-empty `code` only when unique in this opname. Other rows are rejected (AC16, L248). |
| Cell safety | New SKU cells escape leading formula characters and apostrophes; import strips one matching escape. Legacy escaping remains unchanged (AB8, S18). |
| SKU ambiguity | Template rows whose identifiers collide after trimming may appear with the same SKU. Preview rejects the collision; count those items on screen or correct the source identifiers. |
| Repeated value | The last valid row for an item wins. Invalid quantities are rejected and cannot replace an earlier valid count. Earlier valid rows are marked "duplikat". Legacy behavior is unchanged. |

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `STOCK_OPNAME_WAREHOUSE_INVALID` | The Warehouse is `QC_INCOMING`, deleted, or the tolerance target is not `STANDARD` (BR1) | implemented |
| 400 | `STOCK_INSUFFICIENT`, `STOCK_QTY_OUT_OF_RANGE` | The posting would make a later month negative or out of range (ledger rule) | implemented |
| 403 | `FORBIDDEN` | Missing key; not the PJ for a PJ action; the PJ approves or returns its own opname; approve, return, or cancel after the Role lost the key (keys read from the database, security review L2) (BR7, BR18, AB5, AB7) | implemented |
| 404 | `NOT_FOUND` | Opname or Warehouse outside the scope (AB4) | implemented |
| 409 | `STOCK_OPNAME_STATUS_CONFLICT` | The action does not fit the current status: edit after start, count after finish, post while waiting for approval, a post or approve with a new key after the posting (BR5, BR17, BR22, AB2) | implemented |
| 409 | `IDEMPOTENCY_CONFLICT` | A known `idempotency_key` with another payload (S11) | implemented |
| 409 | `STOCK_OPNAME_ACTIVE_EXISTS` | The Warehouse already has an active opname (BR6) | implemented |
| 409 | `STOCK_OPNAME_NOT_SCHEDULED` | "Mulai hitung" before `scheduled_on`, Asia/Jakarta (BR7) | implemented |
| 409 | `STOCK_OPNAME_PERIOD_INVALID` | At "Mulai hitung", `stock_period` is not the count month or the month after it; edit the plan first (BR3) | implemented |
| 409 | `STOCK_WAREHOUSE_FROZEN` | Another stock posting into a Warehouse with an active opname; the message names the opname number (BR9) | implemented |
| 422 | `VALIDATION_ERROR` | Body or query schema: unknown field, quantity scale, period outside the scheduled month or the next, tolerance outside 0–100 (BR3, BR12, BR24) | implemented |
| 422 | `STOCK_OPNAME_PJ_INVALID` | The PJ lacks `warehouse:opname:write` or the scope of the Warehouse (BR2) | implemented |
| 422 | `STOCK_OPNAME_UNCOUNTED` | "Selesai hitung" with an item without a count; `details` names the items (BR13) | implemented |
| 422 | `STOCK_OPNAME_ITEM_UNKNOWN` | A count names an item that is not on the opname (BR11) | implemented |
| 413 | `PAYLOAD_TOO_LARGE` | CSV over 1 MB | implemented |
| 429 | `RATE_LIMIT_EXCEEDED` | `count-template`, `counts/preview`, and `items` over their rate limit (security review M2) | implemented |
| 409 | `WAREHOUSE_STOCK_OPNAME_ACTIVE` | Warehouse delete or `stock_role` change while the Warehouse has an active opname (security review L5) | implemented |
## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-22 | New stock-opname endpoints, schemas, and the four `warehouse:opname:*` keys | no (new) | [plan](../../../plans/2026-11-22-stock-opname-gudang.md) |
| 2026-11-22 | `GET /api/app/warehouse/:slug` adds `opname_tolerance_pct` | no (additive) | [plan](../../../plans/2026-11-22-stock-opname-gudang.md) |
| 2026-11-22 | List rows add `accuracy_pct`; count rows and preview valid rows carry `entity_type`; the count CSV adds `item_id` | no (new contract) | [plan](../../../plans/2026-11-22-stock-opname-gudang.md) |
| 2026-11-22 | FG and RM stock import endpoints, schemas, and the queues `FG_STOCK_IMPORT`, `RM_STOCK_IMPORT` removed | yes: the web import pages (`apps/web/src/features/inventory/{fg,rm}/stock/import/`) and the Postman items go in the same change; no other caller found (grep 2026-11-22) | [plan](../../../plans/2026-11-22-stock-opname-gudang.md) |
| 2026-12-02 | Download uses `sku,counted_qty`. Upload accepts the two legacy layouts and the SKU layout. | yes for download consumers | [plan](../../../plans/2026-12-02-stock-opname-sku-csv.md) |

## S7c2: item opname delta (implemented)

Plan: [2026-12-04-item-stock-s7c2](../../../plans/2026-12-04-item-stock-s7c2.md) (approved 2026-12-04, start bundle, mode 1; implemented on `feature/item-stock-s7c2`, tracks merged at `b11b5be3f`).

Status: implemented. Sources: [ADR 0025](../../../architecture/0025-item-stock-transfer-reservations-and-opname-shortage.md), item-stock README BR8, BR13, BR30, BR31, BR49, BR57–BR64, and the [S7c2 delta](../item-stock/ui.md#s7c2-delta-opname-on-items-freeze-shortage-hold-implemented) of the item-stock screens.

Terms in this section:

- **Line**: one `StockOpnameItem` row of an opname.
- **Item**: one `Item` master record.
- **ITEM opname**: an opname with `stock_domain` `ITEM`. Every new opname is an ITEM opname.
- **LEGACY opname**: an opname with `stock_domain` `LEGACY`. It was made before S7c2.
- **Correction**: a change to a line that already has `initial_counted_qty`.

Rules for the whole API:

1. Every opname response returns `stock_domain`. The create and edit requests do not accept it.
2. The create and edit requests do not accept `stock_period`. An ITEM opname returns `stock_period` as null.
3. A LEGACY opname keeps every action except plan edit. Plan edit answers 409 `STOCK_OPNAME_DOMAIN_INVALID`.
4. Each route below names its ITEM branch. A route without an ITEM branch keeps its current behavior for both domains.

### Endpoints

| Method | Path | S7c2 change | Permission | Success | Status |
|---|---|---|---|---|---|
| POST | `/api/app/warehouse/stock-opname` | Creates an ITEM opname. The request has no `stock_domain` and no `stock_period`. The response returns `stock_domain` | `warehouse:opname:write`, scope | 201; 200 on a replay | implemented |
| PUT | `/api/app/warehouse/stock-opname/:slug` | ITEM: edits the PJ and the scheduled date. LEGACY: answers 409 `STOCK_OPNAME_DOMAIN_INVALID` | `warehouse:opname:write`, scope | 200 | implemented |
| POST | `/api/app/warehouse/stock-opname/:slug/start` | ITEM: takes the snapshot of the Warehouse type current at start. Sets `started_at` as the cutoff. Sets no `count_month` and skips the period check. LEGACY: unchanged | `warehouse:opname:write`, PJ | 200 | implemented |
| GET | `/api/app/warehouse/stock-opname/:slug/items` | ITEM: returns the item fields and `initial_counted_qty`. The default sort is `group`. LEGACY: unchanged | `warehouse:opname:read` | 200 | implemented |
| GET | `/api/app/warehouse/stock-opname/:slug/item-options` | New. Returns active items that are not yet a line. Both item types | `warehouse:opname:write`, scope | 200 | implemented |
| POST | `/api/app/warehouse/stock-opname/:slug/items` | New. Adds one active item as a line with a required count | `warehouse:opname:write`, PJ | 201; 200 on a replay | implemented |
| PUT | `/api/app/warehouse/stock-opname/:slug/counts` | ITEM: lines are named by `line_id`. Accepts an optional `reason` and `idempotency_key`. Both are required when a changed line has `initial_counted_qty`. LEGACY: unchanged | `warehouse:opname:write`, PJ | 200 | implemented |
| POST | `/api/app/warehouse/stock-opname/:slug/corrections` | New. Corrects the counts of several lines in one request | `warehouse:opname:write`, PJ | 201; 200 on a replay | implemented |
| GET | `/api/app/warehouse/stock-opname/:slug/corrections` | New. Returns the paged correction history | `warehouse:opname:read` | 200 | implemented |
| GET | `/api/app/warehouse/stock-opname/:slug/count-template` | ITEM: header `sku,counted_qty`, lines in `group` order. LEGACY: unchanged | `warehouse:opname:write` | 200 (`text/csv`) | implemented |
| POST | `/api/app/warehouse/stock-opname/:slug/counts/preview` | ITEM: matches each row by SKU among the lines. LEGACY: unchanged | `warehouse:opname:write`, PJ | 200 | implemented |
| POST | `/api/app/warehouse/stock-opname/:slug/finish` | ITEM: sets `initial_counted_qty` on each line where it is null. Recalculates the status. LEGACY: unchanged | `warehouse:opname:write`, PJ | 200 | implemented |
| POST | `/api/app/warehouse/stock-opname/:slug/post` | ITEM: posts through the opname-only item ledger entry point. LEGACY: unchanged | `warehouse:opname:write`, PJ | 200 | implemented |
| POST | `/api/app/warehouse/stock-opname/:slug/approve` | ITEM: the PJ may approve when the PJ also holds the approve key. LEGACY: the PJ may not approve | `warehouse:opname:approve` | 200 | implemented |
| POST | `/api/app/warehouse/stock-opname/:slug/return` | Unchanged for both domains. The PJ may not return an opname | `warehouse:opname:approve`, not PJ | 200 | implemented |

Unchanged routes: list `GET /`, `GET /:slug`, `GET /pic-options`, cancel, and the tolerance route.
The list and the detail add only `stock_domain`. Cancel keeps its rules for both domains (flow.md).

### Request fields

| Request | Fields |
|---|---|
| Add item | `idempotency_key` (UUID), `item_id` (Item identity), `counted_qty` (required; FG whole, RM at most two decimals) |
| Count save, ITEM | `items` (up to 1,000 entries, each `line_id` and `counted_qty`), optional `reason` (1–500, trimmed, not blank), optional `idempotency_key` (UUID) |
| Corrections | `idempotency_key` (UUID), `reason` (1–500, trimmed, not blank), `items` (1 to 500 entries, each `line_id` and `counted_qty`; `line_id` unique in the request) |
| Item options query | `search` (at most 100 characters), `take` (1–100, default 25) |
| Corrections query | `page` (1 or more), `take` (`zListTake`, ADR 0026, default 25) |
| Item list query, ITEM | `sortBy`: `group` (default), `sku`, `name`, `difference_pct`. `sortOrder` as today. LEGACY keeps `code` |

The `line_id` value is the `StockOpnameItem` identity of the line. The request field `item_id` always means the `Item` identity.

Strict bodies apply. An unknown field answers 422. A LEGACY count save with `reason` or `idempotency_key` answers 422.

### Response fields

| Part | Fields |
|---|---|
| Header | `stock_domain` (new). `stock_period` and `count_month` are null for an ITEM opname |
| Line, ITEM | `id` (line identity), `item_id`, `item_type`, `sku`, `name`, `counted_qty`, `counted_at`, `system_qty`, `difference`, `difference_pct`, `within_tolerance`, `initial_counted_qty` |
| Line, LEGACY | Unchanged: `id`, `entity_type`, `code`, `name`, and the count fields |
| Item option | `id` (Item identity), `sku`, `name`, `item_type`, `cutoff_good_qty` |
| Add item result | `item` (the line as above), `status`, `replayed` |
| Corrections result | `status`, `corrections` (the correction rows of the request), `replayed` |
| Correction row | `id`, `line_id`, `sku`, `name`, `before_qty`, `corrected_qty`, `reason`, `actor` (`id`, `name`), `created_at`. One query per page joins the line and its item; `actor.name` comes from the stored actor snapshot, so no account lookup runs per row (D09) |
| Count preview, ITEM | `valid` (`line_id`, `sku`, `counted_qty`), `valid_count`, `rejected` (`line`, `sku`, `reason`) |
| List row | Adds `stock_domain`. `stock_period` is null for an ITEM opname and shows as a dash |

### Masking (L414)

While `isResultHidden(opname)` is true, these fields are null or empty in every response path:

| Field or part | Response paths |
|---|---|
| `system_qty`, `difference`, `difference_pct`, `within_tolerance` | Detail, items, add item result |
| `initial_counted_qty` | Items, add item result |
| `outside_count`, `accuracy_pct` | Detail summary, list row |
| `cutoff_good_qty` | Item options |
| `corrections` | Corrections result. The history query answers an empty page |

`isResultHidden` is the rule in `stock-opname.shared.ts` (line 146). The count template and the count preview never return a system quantity.

### Idempotency and replay

| Action | Key storage | First answer | Replay with the same key and payload | Same key, other payload or actor |
|---|---|---|---|---|
| Add item | The new line stores the key and the request hash | 201, `replayed: false` | 200, the stored line, the current status, `replayed: true` | 409 `IDEMPOTENCY_CONFLICT` |
| Corrections | Each correction row stores the request key and the hash. One key covers every line of the request | 201, `replayed: false` | 200, the stored rows, `replayed: true`. No new row | 409 `IDEMPOTENCY_CONFLICT` |
| Count save with a key | Each correction row of that save stores the key | 200 | 200, no new correction row | 409 `IDEMPOTENCY_CONFLICT` |
| Post and approve | Existing S11 pair on the opname | 200 | 200, `replayed: true` | Existing rule |

The request hash covers the actor, as it does today. A key that answers a new post or approve on a posted opname still answers 409 `STOCK_OPNAME_STATUS_CONFLICT`.

FS12 applies to add item and corrections. A client that loses the answer retries with the same key. It gets the stored result, not a second write. Other opname actions stay in backlog B5 (S7c1 decision m).

### Count CSV, ITEM

| Operation | Behavior |
|---|---|
| Template | Header `sku,counted_qty`. One row for each line, in `group` order. The count cell is empty |
| Preview | Matches each row to a line by Item `sku`. An unknown SKU, or an item that is not a line, is a row error |
| Save | Uses the count save request with `line_id` values from the preview. A changed line with an initial count needs `reason` |
| Encoding and delimiter | ADR 0024 rules, as for the current count CSV. The duplicate and cell-safety rules of the current count CSV apply |

LEGACY template, preview, and save keep their current behavior.

### Error cases

| Status | `code` | When |
|---|---|---|
| 409 | `STOCK_OPNAME_DOMAIN_INVALID` | Plan edit of a LEGACY opname. An ITEM-only route (add item, item options, corrections) on a LEGACY opname |
| 409 | `STOCK_OPNAME_ITEM_EXISTS` | Add item: the item is an active line of this opname already |
| 400 | `STOCK_OPNAME_ITEM_INVALID` | Add item: the item is inactive, or it is in the trash |
| 409 | `STOCK_OPNAME_STATUS_CONFLICT` | Add item outside `COUNTING`, `COUNTED`, or `WAITING_APPROVAL`. Corrections outside `COUNTED` or `WAITING_APPROVAL`. Finish, post, or approve from another status |
| 422 | `VALIDATION_ERROR`, `path` `reason` | Count save or corrections: a changed line with an initial count has no `reason`. Corrections: `reason` is blank |
| 422 | `VALIDATION_ERROR`, one detail per line | Corrections: a line has no change, a `line_id` is unknown or repeated, or the line is not in this opname. Add item: `counted_qty` is missing |
| 422 | `STOCK_OPNAME_ITEM_UNKNOWN` | Count save names a line that is not in this opname (existing code) |
| 409 | `STOCK_WAREHOUSE_FROZEN` | Backstop only. The item ledger refuses a posting into a Warehouse with another active opname. The one-active index makes this case unreachable for the own opname |
| 409 | `WAREHOUSE_STOCK_OPNAME_ACTIVE` | Warehouse type change while an active ITEM opname exists at that Warehouse |
| 409 | `IDEMPOTENCY_CONFLICT` | A known key with another payload or actor (existing) |

### Contract (stock-opname part)

Names only. The contract lock writes the schemas.

- Reuse `StockDomainEnumSchema` (`packages/shared/src/enums.ts:220`) for `stock_domain`.
- Remove `stock_period` from `RequestCreateStockOpnameSchema` and `RequestUpdateStockOpnameSchema`.
- Add `stock_domain` to the detail and list response schemas. Make `stock_period` nullable there.
- Add an ITEM branch to `StockOpnameCountRowSchema`, next to the FG and RM branches.
- Add `line_id` to the ITEM branch of the count row. Add optional `reason` and `idempotency_key` to `RequestSaveStockOpnameCountsSchema`.
- Add `RequestAddStockOpnameItemSchema` and `ResponseAddStockOpnameItemSchema`.
- Add `RequestStockOpnameCorrectionsSchema` and `ResponseStockOpnameCorrectionsSchema`.
- Add `QueryStockOpnameCorrectionSchema` and the paged correction response schema.
- Add `QueryStockOpnameItemOptionSchema` and `ResponseStockOpnameItemOptionSchema`.
- Add `group` and `sku` to `STOCK_OPNAME_ITEM_SORT_KEYS`. Keep `code`.
- Add the ITEM identity and `initial_counted_qty` to `ResponseStockOpnameItemSchema`. Make the LEGACY identity fields optional there.
- Add the ITEM branch to the count preview response schema.

### ARC decisions on the draft open points (2026-12-04, ARC)

1. The item-stock `ui.md` S7c2 delta uses the names of this section: `initial_counted_qty`, `before_qty`, `corrected_qty`, `created_at`. The SA text is aligned in the same commit.
2. The bulk correction request replaces the `:line_id` correction path of ADR 0025 (design Q1). ADR 0025 → Clarifications records it.
3. An ITEM count save names its lines with `line_id`; the LEGACY count save keeps `item_id` (A30, no LEGACY contract change). The two request schemas are separate branches.
4. `GET /:slug/items` defaults to `group` for ITEM only. LEGACY keeps its `code` order (A30).
5. A LEGACY count save with `reason` or `idempotency_key` answers 422 (unknown field for that branch).
6. ITEM-only routes on a LEGACY opname answer 409 `STOCK_OPNAME_DOMAIN_INVALID`. A same-key count save replay writes no new correction row.

### As built (records, 2026-12-04)

- `forbidActAs` guards approve and return (ADR 0007 line 48, BR7; T15 F1). The count save, add item, corrections, and post routes decide no approval; ADR 0007 risk R1 applies to them.
- The count save, add item, and corrections routes have a 128 KiB `bodyLimit` (413 above it; T15 F3).
- An "active" item for start and add is `deleted_at` null; a DISCONTINUE item stays countable. A trashed item answers 400 `STOCK_OPNAME_ITEM_INVALID`, an unknown id 404 (plan decision s).
- `item-options` outside COUNTING, COUNTED, and WAITING_APPROVAL answers 409 `STOCK_OPNAME_STATUS_CONFLICT`. Replay is checked after the PJ check and before the status guard (L232).
- The ITEM PJ who holds `warehouse:opname:approve` gets the next step DECIDE with `can_act` true and sees the opname in "Perlu Tindakan Saya" (BR60); return stays not-PJ.
- A replay of add item, corrections, or a returned-round count save writes no second activity log.
- `outside_only` and `sortBy=difference_pct` filter and sort in SQL before LIMIT and OFFSET, for ITEM and LEGACY, with the rules of `itemResult` (plan decision u, `4f2d44408`). A page reads at most `take` rows.

## Revision 2026-12-28: count upload review and extreme differences (implemented)

Sources: README BR28–BR32, AB10–AB12; [ui.md](ui.md#revision-2026-12-28-count-upload-review-and-extreme-differences-implemented).
Status: implemented ([plan](../../../plans/2026-12-28-so-upload-review.md)). Additive contract (H06): no field is removed or renamed.

### Extreme rule (BR29)

`is_extreme(system, counted)` = counted is not null AND ((system = 0 AND counted > 0) OR (system ≠ 0 AND |difference_pct| ≥ 100)),
with `difference_pct` rounded as BR14. One TypeScript helper next to `itemResult` and one SQL fragment next to
`itemResultJoinSql`, with the same rounding.

### Changed endpoints

| Method | Path | Change |
|---|---|---|
| GET | `/:slug` | `summary.extreme_count`: integer, null while the result is hidden |
| GET | `/:slug/items` | Row adds `is_extreme` (null while hidden). Query adds `extreme_only` (boolean, default false; ignored while hidden, like `outside_only`) and the sort key `abs_difference` (only after the first finish, like `difference_pct`; ties by `sku`/`code`) |
| POST | `/:slug/counts/preview` | Each valid row adds `line` (the CSV line number) and `name`. When the result is visible (not `isResultHidden`): `system_qty`, `difference`, `is_extreme`; while hidden these three are absent |
| POST | `/:slug/post` | 409 `STOCK_OPNAME_STATUS_CONFLICT` when one item is extreme (BR30, AB12) |
| POST | `/:slug/approve` | Body adds `extreme_confirmed_count` (integer ≥ 0, optional, default 0). The server counts the extreme items inside the transaction after the opname lock; a different number answers 422 `STOCK_OPNAME_EXTREME_UNCONFIRMED` and posts nothing (BR32, AB11). The S11 request hash (`requestHashOf`, today slug + action + actor) adds the new field, so a replay with another count answers 409 `IDEMPOTENCY_CONFLICT` |

The finish, count save, and corrections responses keep their shape; their status rule changes (flow.md).

### Masking update

Masking rule (replaces the older line "The count template and the count preview never return a system quantity" above):
the count template never returns a system quantity; the count preview returns it only when the result is visible.

### Error cases (new)

| HTTP | `code` | When |
|---|---|---|
| 422 | `STOCK_OPNAME_EXTREME_UNCONFIRMED` | Approve with extreme items and a confirmed number that differs from the server count (BR32) |
| 409 | `STOCK_OPNAME_STATUS_CONFLICT` | Post of an opname with an extreme item (BR30) |

### Contract changes

| Date | Change | Breaking | Plan |
|---|---|---|---|
| 2026-12-28 | Summary `extreme_count`; item row `is_extreme`; item query `extreme_only`, sort `abs_difference`; preview valid row `line`, `name`, `system_qty`, `difference`, `is_extreme`; approve body `extreme_confirmed_count` | no (additive; an old client that sends no count gets 422 only for an opname with extreme items) | [plan](../../../plans/2026-12-28-so-upload-review.md) |
