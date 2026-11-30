# Item stock — API

Status: designed (ARC, 2026-11-30) for S7a, S7b, and S7d. S7a is implemented (plan [S7a](../../../plans/2026-11-30-item-stock-s7a.md)). S7b and S7d rows stay planned. S7c is out.

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/warehouse/item-stock/`) and the route files in
`apps/api/src/modules/application/warehouse/item-stock/`. This file lists endpoints, permissions, and error
cases. It does not copy Zod fields. Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`.

Base path: `/api/app/warehouse/item-stock`. `{T}` is `fg` or `rm`. Each type has its own keys, so each type
has its own routes (as the item issuance routes). The routes of one type never accept an item of the other type:
the service answers 404 `STOCK_ITEM_NOT_FOUND` (AB15). Item routes name an item by its `id` (an item has no slug).
A Warehouse is named by its `slug` in the body and the query, and by `id` in the stored rows.

Keys (A3, `packages/shared/src/rbac/permissions.ts`, group `warehouse`): `warehouse:item-stock:fg:read`,
`warehouse:item-stock:fg:write`, `warehouse:item-stock:fg:reject`, `warehouse:item-stock:fg:reverse-reject`,
`warehouse:item-stock:rm:read`, `warehouse:item-stock:rm:write`. Below, `read` and `write` mean the key of the type
`{T}`. The scope of these routes is every Warehouse (README → Actors and permissions); the tab route uses the
Warehouse access scope (ADR 0008).

## Endpoints

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/{T}` | Daftar: one page of live items of the type with the balances of one month, per Warehouse and condition (BR1, BR7, BR35, BR40) | `read` | 200 | 401, 403, 422, 429 | implemented (S7a) |
| GET | `/{T}/summary` | Ringkasan: one page of items with Fisik, Tersedia, Good, Reject (Hold) per month of a range (BR10) | `read` | 200 | 401, 403, 422, 429 | implemented (S7a) |
| GET | `/{T}/locations` | Lookup: live STANDARD Warehouses (no QC, no "Dalam Perjalanan", no Trash) for the filter, the panels, and the import page. Bounded at 500 Warehouses | `read` | 200 | 400 (`STOCK_LOCATIONS_TOO_MANY`), 401, 403 | implemented (S7a) |
| POST | `/{T}/adjust` | Adjust: one IN or OUT of GOOD for one item at one Warehouse (BR14). The body limit is 16 KB | `write` | 201 (first), 200 (replay) | 400, 401, 403, 404, 409, 413, 422, 429 | implemented (S7a) |
| POST | `/{T}/report/csv` | CSV of Daftar, all rows of the view (BR36) | `read` | 200 `text/csv` | 400, 401, 403, 413, 422, 429 | implemented (S7a) |
| POST | `/{T}/report/print` | Table JSON of Daftar for the print window (BR36) | `read` | 200 | 400, 401, 403, 413, 422, 429 | implemented (S7a) |
| POST | `/{T}/summary/report/csv` | CSV of Ringkasan (BR36) | `read` | 200 `text/csv` | 400, 401, 403, 413, 422, 429 | implemented (S7a) |
| POST | `/{T}/summary/report/print` | Table JSON of Ringkasan (BR36) | `read` | 200 | 400, 401, 403, 413, 422, 429 | implemented (S7a) |
| GET | `/api/app/warehouse/:slug/item-stock` | Detail Gudang tab: items of both types in one Warehouse, one month (BR20, BR24, BR33) | `warehouse:stock:read` + Warehouse scope | 200 | 401, 403, 404, 422, 429 | implemented (S7a) |
| GET | `/fg/reject` | Riwayat Reject: documents, search, page (BR37) | `fg:read` and `fg:reject` | 200 | 401, 403, 422 | planned (S7b) |
| POST | `/fg/reject` | Reject: GOOD → REJECT with a condition document (BR15) | `fg:reject` | 201 (first), 200 (replay) | 400, 401, 403, 404, 409, 422, 429 | planned (S7b) |
| GET | `/fg/reject/:slug` | One document with its balance change, links, and attachments (BR37) | `fg:read` and `fg:reject` | 200 | 401, 403, 404 | planned (S7b) |
| POST | `/fg/reject/:slug/reverse` | Reverse a document once (BR15) | `fg:reverse-reject` | 201 (first), 200 (replay) | 400, 401, 403, 404, 409, 422, 429 | planned (S7b) |
| POST | `/fg/reject/:slug/attachments` | Add a file to a document (multipart: `file`, `title`, `idempotency_key`; one file, 50 MiB) | `fg:reject` | 201 | 400, 401, 403, 404, 413, 422 | planned (S7b) |
| GET | `/fg/reject/:slug/attachments/:attachment_slug/download` | Download a file | `fg:read` and `fg:reject` | 200 | 401, 403, 404 | planned (S7b) |
| GET | `/{T}/import/template` | CSV template: header `SKU,QTY`, one row per live item of the type (BR41) | `write` | 200 `text/csv` | 401, 403 | planned (S7d) |
| POST | `/{T}/import/preview` | Upload a CSV and a Warehouse; classify every row; keep the result in Redis (BR42, BR43, BR46) | `write` | 200 | 400, 401, 403, 404, 413, 422, 429 | planned (S7d) |
| GET | `/{T}/import/preview/:import_id` | Read the preview again after a reload (owner only) | `write` | 200 | 401, 403, 404 | planned (S7d) |
| POST | `/{T}/import/execute` | Queue the posting job for a preview (BR44, BR45) | `write` | 202 | 400, 401, 403, 404, 409, 422, 429 | planned (S7d) |
| GET | `/{T}/import/status/:import_id` | Progress and result (owner only) | `write` | 200 | 401, 403, 404 | planned (S7d) |

### Changed Warehouse endpoints (S7a, BR18, BR48)

These endpoints exist today. Their path and key do not change.

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| DELETE | `/api/app/warehouse/clean` | Clean Trash keeps a Warehouse with item stock history in Trash. The answer adds `skipped` (the number kept): `{ deleted, skipped }`. A batch with only protected Warehouses answers 200 with `deleted` 0 (AC79). The 409 of the outlet, supply, QC, and transfer references stays and ignores a protected Warehouse | `warehouse:read`, `warehouse:delete`, all-Warehouse access | 200 | 400 (nothing in Trash), 401, 403, 409 (`WAREHOUSE_HAS_ITEM_STOCK` as backstop, and the existing codes) | implemented (S7a) |
| DELETE | `/api/app/warehouse/:slug` | none: the soft delete to Trash stays allowed for a Warehouse with item stock (BR48, AC80) | `warehouse:delete` | 200 | as today | exists |
| PATCH | `/api/app/warehouse/restore/:slug` | none (AC80) | `warehouse:restore` | 200 | as today | exists |
| PUT | `/api/app/warehouse/:slug` | the role check also reads item stock history: 400 `WAREHOUSE_STOCK_ROLE_LOCKED` (BR18, AC20) | `warehouse:update` | 200 | as today, plus the new case | implemented (S7a) |

Route order in each file: static paths (`/locations`, `/summary`, `/report/*`, `/import/*`, `/reject`) before any
path with a parameter. The router has no `/{T}/:id`. The module mounts at `/item-stock` in
`warehouse.route.ts` before the `/:slug` routes. `item-stock` is added to `RESERVED_WAREHOUSE_SLUGS`
(`warehouse.service.ts:186`), so a generated Warehouse slug never equals the segment. The plan checks
that no existing Warehouse has the slug `item-stock`.

The old routes stay: `GET /api/app/warehouse/:slug/stock`, the `inventory/*/stock` routes, and their keys
(BR30). The Detail Gudang tab moves to the new path `GET /:slug/item-stock`, so the old route, its contract,
and its tests do not change (AC23). The old route has no web consumer after S7a; the last slice removes it.

## Request rules

- **Month.** `period_month` is `YYYY-MM` (`PeriodMonthSchema`). Daftar and the tab default to the current
  Asia/Jakarta month. `period_month_to` of Ringkasan is at least `period_month`, and the range is at most 12 months.
- **List query (Daftar).** `search` (SKU or name, max 100), `period_month`, `location_slug`, `stock_condition`
  (`GOOD`, `HOLD`, `REJECT`), `page`, `take` (1–100, default 25), `sortBy`, `sortOrder`, in `withListWindow`
  (ADR 0013: `page × take` at most 10,000). `sortBy` is an enum mapped to fixed columns (D05): `sku`, `name`,
  `total_qty`. A filter on `location_slug` or `stock_condition` keeps only items with a balance above 0 that
  matches in the month (AC63). Without a filter, every live item of the type shows (BR35). A trashed item never shows (BR40).
- **Adjust body.** `item_id`, `location_slug`, `period_month` (the current month or one of the 6 before it, BR14),
  `mode` (`IN` or `OUT`), `qty` (above 0; FG whole, RM two decimals, BR3), `reason` (1–500, trimmed), `idempotency_key` (UUID, S11).
  The body has no `stock_condition` field: the server posts GOOD (BR2). A strict schema refuses unknown fields (AB8).
- **Reject body.** `item_id`, `location_slug`, `occurred_on` (a date, not after today in Asia/Jakarta), `qty`
  (whole, above 0), `reason`, `notes` (optional, max 2,000), `idempotency_key`. The server sets GOOD → REJECT, the actor,
  and the status. Attachments come after the create, one request per file.
- **Reverse body.** `expected_version`, `reason`, `idempotency_key`.
- **Report body.** A strict body with `query` (the same fields as the list query without `page`, `take`, and the window)
  and optional `columns` (a unique list of the column keys of the screen). It has no `selected_ids` and no `scope`: a
  report always covers every row of the view. Unknown fields answer 422 (AB13). Body limit `REPORT_MAX_BODY_BYTES`.
- **Import preview.** `multipart/form-data` with the fields `location_slug` and `file`. The body limit is 5 MiB plus the
  multipart overhead, checked before parsing (413, `PayloadTooLargeError`). The header must be exactly `SKU,QTY` (upper
  case, two columns, 400 with the extra column name otherwise). More than 10,000 data rows answer 413.
- **Import execute.** `{ import_id }`. The body has no `idempotency_key`. The execute of one import is idempotent by its
  `import_id` (a UUID that the preview made): the first execute creates the status with `SET NX` and adds the job with
  `jobId = import_id`, and every repeat finds the status and returns it (S11, J03). The execute stores nothing in the movement
  table. The per-row keys are separate (Behavior rules → Idempotency).

## Response shapes (names only)

The Zod fields live in `@erp/shared`. The names below are the Consumer rule data names of `ui.md`.

| Endpoint | Top-level fields |
|---|---|
| Daftar | `items[]` (`item_id`, `sku`, `name`, `balances[]` (`location_slug`, `good_qty`, `hold_qty`, `reject_qty`, `total_qty`), `good_qty`, `hold_qty`, `reject_qty`, `total_qty`, `last_balance` (`period_month`, `total_qty`; null when the month has a row)), `locations[]` (`slug`, `name`: the Warehouses that have stock on the page, in name order), `period_month`, `total`, `page`, `take` |
| Ringkasan | `items[]` (`item_id`, `sku`, `name`, `months[]` (`period_month`, `total_qty`, `available_qty`, `good_qty`, `hold_qty`, `reject_qty`)), `period_month`, `period_month_to`, `total`, `page`, `take` |
| Tab | the old tab shape for one Warehouse with `item_type` of each row: `items[]` (`item_id`, `sku`, `name`, `item_type`, `good_qty`, `hold_qty`, `reject_qty`, `total_qty`, `updated_at`), `warehouse` (`slug`, `name`), `totals`, `period_month`, `total`, `page`, `take`. Query: `item_type` (both when omitted), `search`, `period_month`, `include_zero`, `page`, `take`, `sortBy`, `sortOrder` |
| Adjust | `movement` (`id`, `item_id`, `location_slug`, `period_month`, `movement_type`, `qty`, `qty_before`, `qty_after`), `replayed` |
| Reject create, reverse, detail | `document` (`slug`, `document_number`, `status`, `operation`, `version`, `item` (`id`, `sku`, `name`), `location` (`slug`, `name`), `occurred_on`, `qty`, `reason`, `notes`, `created_by`, `created_at`, `balances` (`good` and `reject`, each with `before` and `after`), `reversal_of`, `reversed_by` (`document_number`, `slug`), `attachments[]` (`slug`, `title`, `original_name`, `size_bytes`)), `replayed` |
| Riwayat Reject | a paged list of the same document without `balances` and `attachments` |
| Locations | `locations[]` (`slug`, `name`) |
| Import preview | `import_id`, `location` (`slug`, `name`), `period_month`, `counts` (`valid`, `skipped`, `error`), `rows[]` (`row_number`, `sku`, `qty`, `result` (`VALID`, `SKIPPED`, `ERROR`), `message`) |
| Import status | `state` (`QUEUED`, `RUNNING`, `DONE`, `FAILED`), `total`, `processed`, `posted`, `skipped`, `failed`, `rows[]` (the rows that did not post, with `message`) |

A reject document that was created by a reversal has `operation = REVERSAL`, no `balances` change of its own beyond
the opposite direction, and `reversal_of` set. The tab and the lists never return the old `fg_id`, `rm_id`, or an old code.

## Behavior rules

- **Posting.** Every write goes through the item ledger (`lib/item-stock-ledger.ts`, `flow.md` → Ledger). The
  controller calls the service, then `logActivity` (BR23), then `sendSuccess`.
- **Idempotency (S11, BR9).** Adjust stores `(idempotency_scope, idempotency_key, request_hash)` on its movement, with
  the scope `ITEM_STOCK_ADJUST:<actor id>`. Reject and reverse store them on the condition document, with the scopes
  `ITEM_STOCK_REJECT:<actor id>` and `ITEM_STOCK_REVERSE:<actor id>`. Import stores them on each row movement: scope
  `ITEM_STOCK_IMPORT`, key `UUIDv5(ITEM_STOCK_IMPORT_KEY_NAMESPACE, import_id + ":" + item_id)` (RFC 4122, SHA-1, written
  as a canonical lower-case UUID into the `uuid` column), and the `request_hash` of `(item_id, qty)`. The execute of the
  import as a whole has no stored key: it is idempotent by `import_id` (Import execute above). Attachment upload stores
  `(document_id, idempotency_key, request_hash)` on its row (Attachments below). The request hash of an adjust includes
  `item_type`, because FG and RM adjusts share one scope (`stock-write.shared.ts` `adjustRequestHash`). The replay lookup runs
  before the month, version, and balance checks. In the adjust it also runs before the live-target and state checks: first
  before the transaction, and again after the Warehouse and item locks (`stock.service.ts` `adjust`; the ledger repeats it in
  `lib/item-stock-ledger.ts`). A retry therefore gets the first result after the item or the Warehouse went to Trash. The same key and payload answer the first result with 200 and `replayed: true`.
  The same key with another payload answers 409 `IDEMPOTENCY_CONFLICT`. A concurrent identical request that loses the
  unique key returns the winner (as `reject.service.ts` `resolveConcurrent`).
- **Reject and reverse.** Reject creates the document and two movements (GOOD out, REJECT in) in one transaction. A
  reversal checks `expected_version` and the status (D12): a stale version answers 409 `STALE_VERSION`; a reversed
  document answers 409 `STOCK_DOCUMENT_REVERSED`; a reversal document answers 400 `STOCK_DOCUMENT_STATE_INVALID`.
  The reversal posts the opposite movements at the current month and may fail with `STOCK_INSUFFICIENT` when the
  REJECT balance fell (as the old reversal). The document number is allocated before the transaction, only after a
  read-only pre-check passes (no number burned by a request that cannot post).
- **Attachments.** The multipart fields are `file`, `title` (1–120, trimmed), and `idempotency_key` (UUID, S11). The row stores
  `idempotency_key` and `request_hash`, with the unique key `(document_id, idempotency_key)`. `request_hash` covers `title`,
  the original file name, the MIME type, the size in bytes, and the SHA-256 of the content (as the old attachment). The same key
  and hash answer 200 with the first attachment and `replayed: true`, without a second S3 upload. The same key with another hash
  answers 409 `IDEMPOTENCY_CONFLICT`. A concurrent identical upload that loses the unique key returns the winner and deletes
  its own S3 object. The upload follows `lib/document-file.ts` (type sniffing, 50 MiB, `DOCUMENT_FILE_TOO_LARGE`), stores
  the file in S3 and the row in Postgres, and compensates (deletes the object) when the row insert fails. There is no
  delete route (BR37).
- **Reports (BR36).** The service counts the rows first and answers 400 above `REPORT_MAX_ROWS` (50,000) with
  "Data terlalu besar. Persempit filter; maksimal 50.000 baris." (`assertReportSize`). The CSV has a UTF-8 BOM, CRLF line
  ends, raw numbers, and formula-safe cells. The print response is `ResponseTableReportSchema`. The log line names the type, tab, format, and column count; it holds no
  SKU or quantity.
- **Import (S7d).** `flow.md` → Import describes the steps. Preview and execute write the activity log (BR47).
  The execute answers 409 `IMPORT_IN_PROGRESS` while the Redis lock of the Warehouse and type is held (BR45).
  A foreign `import_id` answers 404 `IMPORT_NOT_FOUND` for the preview and the status (S09).
- **Tab.** The service answers 404 for a Warehouse outside the scope and for a trashed or system Warehouse (BR24, BR40),
  like the old tab. `include_zero` lists every live item (as the old tab) and is off by default.
- **Rate limits (S15, per account; `NODE_ENV=test` skips them, L190).** Daftar, Ringkasan, and tab reads: 60 per minute.
  Reports: 30 per minute per account and per client IP (the issuance precedent). Adjust, reject, and reverse: 30 per
  minute. Import preview and execute: 10 per minute. Over the limit the answer is 429.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `STOCK_INSUFFICIENT` | an OUT or a reversal would make the balance negative in the month or in any later month (BR5) | implemented (S7a; raised in `lib/item-stock-ledger.ts`) |
| 400 | `STOCK_QTY_INVALID` | the service refuses a qty that is 0, negative, or not finite (`stock.service.ts` `adjust`), and the ledger refuses a value Decimal cannot read. A qty with too many decimals or an FG qty that is not whole never reaches the service: the route answers 422 `VALIDATION_ERROR` (see below). The 400 stays as the backstop (BR3) | implemented (S7a) |
| 400 | `STOCK_QTY_OUT_OF_RANGE` | the balance would exceed the column range | implemented (S7a) |
| 400 | `STOCK_PERIOD_INVALID` | the month is in the future or older than the 6 months before the current month (BR14) | implemented (S7a) |
| 400 | `STOCK_DATE_INVALID` | `occurred_on` is after today | planned |
| 400 | `STOCK_LOCATION_INVALID` | the Warehouse is the QC Warehouse, the system "Dalam Perjalanan" Warehouse, or in Trash (BR14, BR15, BR45) | implemented (S7a, adjust), planned (S7b, S7d) |
| 400 | `STOCK_LOCATIONS_TOO_MANY` | `GET /{T}/locations` finds more than 500 live STANDARD Warehouses (`ITEM_STOCK_LOCATIONS_MAX`, `stock.service.ts`). The lookup is bounded (S22, D10) | implemented (S7a) |
| 400 | `STOCK_DOCUMENT_STATE_INVALID` | a reversal document is reversed again | planned |
| 400 | `IMPORT_FILE_INVALID` | not CSV, wrong header, or an extra column (the message names it) | planned |
| 400 | the default code of `assertReportSize` | a report matches more than 50,000 rows (fixed message, BR36) | planned |
| 404 | `STOCK_ITEM_NOT_FOUND` | the item is missing, is in Trash, or has the other type (AB15) | implemented (S7a) |
| 404 | `STOCK_LOCATION_NOT_FOUND` | no live Warehouse has the slug | implemented (S7a) |
| 404 | `STOCK_DOCUMENT_NOT_FOUND` | no document or attachment has the slug | planned |
| 404 | `IMPORT_NOT_FOUND` | the preview or the status expired, or belongs to another user | planned |
| 409 | `STOCK_DOCUMENT_REVERSED` | the document is already reversed | planned |
| 409 | `STALE_VERSION` | `expected_version` differs from the document | planned |
| 409 | `IDEMPOTENCY_CONFLICT` | the same key with another payload. The hash of an adjust includes the item type, so the same key for an FG item and an RM item is a conflict | implemented (S7a, adjust), planned (S7b, S7d) |
| 409 | `STOCK_POSTING_CONFLICT` | a parallel posting changed the balance; the client may retry | implemented (S7a) |
| 409 | `STOCK_WAREHOUSE_FROZEN` | S7c only (an item opname holds the Warehouse, BR8); no S7a, S7b, or S7d code raises it | planned (S7c) |
| 409 | `IMPORT_IN_PROGRESS` | another execute holds the lock of this Warehouse and type (BR45) | planned |
| 409 | `ITEM_HAS_STOCK` | a permanent delete of an item that has stock history (BR19). `item-trash.shared.ts` `deleteTrashedItem` reads the reasons under the Trash row lock and raises it from that read. The Restrict foreign key stays as the backstop and answers the generic 409 `CONFLICT` | implemented (S7a) |
| 409 | `WAREHOUSE_HAS_ITEM_STOCK` | a delete of a Warehouse reaches the Restrict foreign key of item stock (the backstop of BR48); message "Gudang punya riwayat stok item". Clean Trash itself skips such a Warehouse and answers 200 | implemented (S7a) |
| 400 | `WAREHOUSE_STOCK_ROLE_LOCKED` | the role change of a Warehouse that has item stock (BR18, existing code) | implemented (S7a) |
| 413 | `PAYLOAD_TOO_LARGE` | an adjust body is above 16 KB (`ITEM_STOCK_ADJUST_MAX_BODY_BYTES`, `stock.route.ts`, S06), or a report body is above 16 MiB. Planned (S7b, S7d): the import body is above 5 MiB, the file has more than 10,000 rows, or an attachment is above 50 MiB (`DOCUMENT_FILE_TOO_LARGE`) | implemented (S7a, adjust and reports), planned (S7b, S7d) |
| 422 | `VALIDATION_ERROR` | an unknown field, a missing field, a bad UUID, a bad month, a qty above the limit, an FG qty that is not whole, or a qty with more than 2 decimals on an RM item, or `HOLD` in an adjust or reject body (AB8). The locked shared schema checks the qty with `int()` for FG, so a non-whole FG qty answers 422 at the route (`packages/shared/src/warehouse/item-stock/stock/stock.schema.ts:89`) | implemented (S7a) |
| 429 | `RATE_LIMITED` | over the rate limit of the route | implemented (S7a) |

The 400 versus 409 split follows the old stock (`STOCK_INSUFFICIENT` is 400 there). New codes in this module:
`IMPORT_FILE_INVALID`, `IMPORT_IN_PROGRESS`, `IMPORT_NOT_FOUND`, `ITEM_HAS_STOCK`, `WAREHOUSE_HAS_ITEM_STOCK`,
`STOCK_PERIOD_INVALID`, `STOCK_QTY_INVALID`, and `STOCK_LOCATION_INVALID`. The plan adds each to
`apps/api/docs/ERROR_HANDLING.md`. The other codes exist in the old stock or the item module.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-30 | New module contract `@erp/shared/warehouse/item-stock` (S7a, S7b, S7d). Six new permission keys. New route `GET /api/app/warehouse/:slug/item-stock`. `item-stock` reserved as a Warehouse slug. The old stock routes, schemas, and keys do not change | no | [S7a](../../../plans/2026-11-30-item-stock-s7a.md) (implemented) |
| 2026-11-30 | `DELETE /api/app/warehouse/clean` answers `{ deleted, skipped }` (BR48). The field `skipped` is new; the response had no shared schema, and the web service reads `deleted` only, so the change is additive. The plan adds `ResponseCleanWarehouseSchema` and updates the web toast in the same change (H06) | no | [S7a](../../../plans/2026-11-30-item-stock-s7a.md) (implemented) |
