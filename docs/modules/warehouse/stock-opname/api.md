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
- **PJ**: the actor is the `pj_account_id` of the opname, or a system position (BR7).
- **Not PJ**: the actor is not the `pj_account_id` of the opname. A system position counts as not
  PJ only when it is not the PJ account (BR18).

Every write body is a strict object: an unknown field such as `system_qty`, `status`, or
`tolerance_pct` answers 422 (AB1, AB9).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/` | List of opnames in the scope, paged (D10). Consumer: list | `warehouse:opname:read` | 200 | 401, 403, 422 | implemented |
| GET | `/pj-options?warehouse=<slug>` | Accounts that can be PJ of that Warehouse (BR2), with search, at most 50. Consumer: Plan dialog | `warehouse:opname:write` | 200 | 401, 403, 404, 422 | implemented |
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
| `page`, `take` | page ≥ 1; take 1–500 (ADR 0026, planned) | 1, 25 |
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
