# Item stock — API

Changed on 2026-12-08 for the stock module refactor (ARC; plan [2026-12-08-stock-module-refactor](../../../plans/2026-12-08-stock-module-refactor.md), BR1–BR3, BR16, BR19; status `planned`): every path under `/api/app/warehouse/item-stock` becomes `/api/app/warehouse/stock`, and the Detail Gudang tab `GET /api/app/warehouse/:slug/item-stock` becomes `GET /api/app/warehouse/:slug/stock`. Methods, keys, bodies, status codes, and error codes do not change. The old paths answer 404 (no alias). See "Paths after the stock module refactor" at the end of this file. The rows below keep the old path text as history: read `item-stock` in a path as `stock`.

Status: designed (ARC, 2026-11-30) for S7a, S7b, and S7d. S7a implemented (QA pending; plan [S7a](../../../plans/2026-11-30-item-stock-s7a.md)). S7d implemented on branch `feature/item-stock-opening-import` (QA pending; plan [S7d](../../../plans/2026-12-02-item-stock-opening-import.md)). S7b implemented on branch `feature/item-stock-fg-reject` (QA pending; plan [S7b](../../../plans/2026-12-02-item-stock-fg-reject.md)). S7c is out.

Changed on 2026-12-02 for S7d by [ADR 0024](../../../architecture/0024-csv-import-excel-sheets.md) (Accepted; merged into main in #672, into staging by the back-merge of #672) (ARC, user decision of the same day): the import preview decodes the file, detects the delimiter from the first CSV record, accepts the MIME type `application/vnd.ms-excel`, and refuses an `.xlsx` file renamed to `.csv` (`XLSX_NOT_SUPPORTED`). Only the S7d import uses these rules in this branch. See "Behavior rules → CSV rules of ADR 0024 (S7d only)"; each changed row says "changed for S7d: ADR 0024 rules (2026-12-02)".

Changed on 2026-12-02 for S7d on the live model (ARC, branch `feature/item-stock-opening-import`): the import endpoints, their request rules, the response shapes, the behavior rules, the error codes, and the rate limits. Each changed row says "changed for S7d on the live model (2026-12-02)". The Daftar, Ringkasan, tab, and adjust rows keep the S7a text here; [item stock live api.md](../item-stock-live/api.md) is the current design for them.

Changed on 2026-12-02 for S7b on the live model (ARC, `feature-design` step 6 part B; branch `feature/item-stock-fg-reject`): the six reject endpoints, the reject and reverse request rules, the response shapes, the behavior rules (reject, reverse, attachments, reads), the rate limits, the error cases, and the contract log. Each changed row says "changed for S7b on the live model (2026-12-02)". The month text of the adjust, Daftar, and Ringkasan rows stays the S7a text; [item stock live api.md](../item-stock-live/api.md) is the current design for them. No S7b endpoint takes a month, a time, or a date that moves a movement (README BR15, ADR 0023 decision 3).

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/warehouse/item-stock/`) and the route files in
`apps/api/src/modules/application/warehouse/item-stock/`. This file lists endpoints, permissions, and error
cases. It does not copy Zod fields. Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`.

Base path: `/api/app/warehouse/stock` (planned; was `/api/app/warehouse/item-stock`). `{T}` is `fg` or `rm`. Each type has its own keys, so each type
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
| GET | `/fg/reject` | Riwayat Reject: documents, search, page (BR37, A28, A29). Consumer: the list of `ui.md` → Riwayat Reject | `fg:read` and `fg:reject` | 200 | 401, 403, 422, 429 | implemented (S7b branch; changed for S7b on the live model (2026-12-02): query, 429) |
| POST | `/fg/reject` | Reject: GOOD → REJECT with a condition document (BR15). The body limit is 16 KB. Consumer: "Simpan" of the Reject panel | `fg:reject` | 201 (first), 200 (replay) | 400, 401, 403, 404, 409, 413, 422, 429 | implemented (S7b branch; changed for S7b on the live model (2026-12-02): body, 413) |
| GET | `/fg/reject/:slug` | One document with its balance change, posting time, links, and attachments (BR37, A27). Consumer: the document page | `fg:read` and `fg:reject` | 200 | 401, 403, 404, 429 | implemented (S7b branch; changed for S7b on the live model (2026-12-02): `posted_at`, 429) |
| POST | `/fg/reject/:slug/reverse` | Reverse a document once (BR15). The body limit is 16 KB. Consumer: the confirmation "Balik Dokumen" | `fg:reverse-reject` | 201 (first), 200 (replay) | 400, 401, 403, 404, 409, 413, 422, 429 | implemented (S7b branch; changed for S7b on the live model (2026-12-02)) |
| POST | `/fg/reject/:slug/attachments` | Add a file to a document (multipart: `file`, `title`, `idempotency_key`; one file, 50 MiB). Consumer: the upload step of "Simpan" | `fg:reject` | 201 (first), 200 (replay) | 400, 401, 403, 404, 409, 413, 422, 429 | implemented (S7b branch; changed for S7b on the live model (2026-12-02): no `expected_version`, replay 200, 409, 429) |
| GET | `/fg/reject/:slug/attachments/:attachment_slug/download` | Download a file: a presigned link. Consumer: the section Lampiran | `fg:read` and `fg:reject` | 200 | 401, 403, 404, 429 | implemented (S7b branch; changed for S7b on the live model (2026-12-02): 429) |

The reverse route needs `warehouse:item-stock:fg:reverse-reject` only, as the old route does (`reject.route.ts:42`), and the key depends on the read key only (`permission-dependencies.ts:129`). The reject pages need the read key and the reject key together (`reject.route.ts:39-41`). A holder of the reverse key and no reject key can call the reverse route but has no screen for it (README S7b-11; `ui.md` → Permission matrix). `ARC` keeps the split: a change of the dependency table is a contract change for every role that holds the key.
| GET | `/{T}/import/template` | CSV template: header `SKU,QTY`, one row per live item of the type, comma-delimited, at most 10,000 rows (BR41, A20). Consumer: "Unduh Template" (`ui.md` → Import page) | `write` | 200 `text/csv` | 400 (`IMPORT_TEMPLATE_TOO_LARGE`), 401, 403, 429 | implemented (S7d branch; changed for S7d on the live model (2026-12-02): cap, 429) |
| POST | `/{T}/import/preview` | Upload a CSV and a Warehouse; classify every row; keep the result in Redis for one hour. The response has no month (BR42, BR43, BR46). Consumer: "Pilih File" | `write` | 200 | 400, 401, 403, 404, 413, 422, 429 | implemented (S7d branch; changed for S7d on the live model (2026-12-02): no `period_month`) |
| GET | `/{T}/import/preview/:import_id` | Read the preview again after a reload (owner only). Consumer: the preview table after a reload | `write` | 200 | 401, 403, 404, 422, 429 | implemented (S7d branch; changed for S7d on the live model (2026-12-02): own rate limit) |
| POST | `/{T}/import/execute` | Queue the posting job for a preview. The first execute and every repeat of one `import_id` answer 202 with `{ import_id, state }`, where `state` is the state of the job (L358; BR44, BR45). Consumer: "Jalankan Import" | `write` | 202 | 400, 401, 403, 404, 409, 422, 429 | implemented (S7d branch; changed for S7d on the live model (2026-12-02)) |
| GET | `/{T}/import/status/:import_id` | Progress and result (owner only). Consumer: the progress (step 3) and the result (step 4) | `write` | 200 | 401, 403, 404, 422, 429 | implemented (S7d branch; changed for S7d on the live model (2026-12-02): own rate limit, `failed_reason`) |

The five import routes need `warehouse:item-stock:fg:write` for `/fg/import/...` and `warehouse:item-stock:rm:write` for `/rm/import/...` (`packages/shared/src/rbac/permissions.ts:152`, `:156`, checked 2026-12-02). No new key and no `import` key exist (A15). The write key depends on the read key (`permission-dependencies.ts`, keys `…:fg:write` and `…:rm:write`), so a holder of the write key can call the `GET /{T}/locations` lookup that the first step needs. Each route has its own `requirePerm` (S01).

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
(Changed on 2026-12-08, stock module refactor: the old route `GET /api/app/warehouse/:slug/stock`, its backend module, its contract, and its tests are removed now, not in the last slice. The tab takes the path `GET /api/app/warehouse/:slug/stock` and keeps the key `warehouse:stock:read`. The `inventory/*/stock` routes and their keys stay.)

## Request rules

- **Month.** `period_month` is `YYYY-MM` (`PeriodMonthSchema`). Daftar and the tab default to the current
  Asia/Jakarta month. `period_month_to` of Ringkasan is at least `period_month`, and the range is at most 12 months.
- **List query (Daftar).** `search` (SKU or name, max 100), `period_month`, `location_slug`, `stock_condition`
  (`GOOD`, `HOLD`, `REJECT`), `page`, `take` (1–100, default 25), `sortBy`, `sortOrder`, in `withListWindow`
  (ADR 0013: `page × take` at most 10,000). `sortBy` is an enum mapped to fixed columns (D05): `group` (default since S7c1,
  see "Row order" below), `sku`, `name`, `total_qty`. A filter on `location_slug` or `stock_condition` keeps only items with a balance above 0 that
  matches in the month (AC63). Without a filter, every live item of the type shows (BR35). A trashed item never shows (BR40).
- **Adjust body.** `item_id`, `location_slug`, `period_month` (the current month or one of the 6 before it, BR14),
  `mode` (`IN` or `OUT`), `qty` (above 0; FG whole, RM two decimals, BR3), `reason` (1–500, trimmed), `idempotency_key` (UUID, S11).
  The body has no `stock_condition` field: the server posts GOOD (BR2). A strict schema refuses unknown fields (AB8).
- **Reject body** (changed for S7b on the live model (2026-12-02)). A strict object: `item_id`, `location_slug` (1–255, trimmed), `occurred_on`
  (`YYYY-MM-DD`, a real calendar date), `qty` (a whole number above 0, at most 1,000,000,000), `reason` (1–500, trimmed), `notes`
  (optional, at most 2,000, trimmed), `idempotency_key` (UUID). The body has no month, no time, no `stock_condition`, no
  `location_type`, and no item slug: an unknown field answers 422 (AB8, AC98). The server sets GOOD → REJECT, the actor, the status, and the
  version. The route belongs to FG: an RM item id answers 404 `STOCK_ITEM_NOT_FOUND` (AB15). The date rule lives in a pure function of
  `@erp/shared` (`rejectDateBounds(today)`, returns `{ min, max }`), so the server and the date picker of `ui.md` use one rule. `max` is today and
  `min` is the first day of the month six months before the current month, both in Asia/Jakarta (`ui.md` → Field "Tanggal Kejadian"; AC98;
  README Q1). The window counts calendar months, as the old code did (`reject.service.ts:64-78`). Attachments come after the create, one request per file.
  The body limit is 16 KB (`ITEM_STOCK_REJECT_MAX_BODY_BYTES`): the fixed fields, a reason of 500 characters, and notes of 2,000 stay under 4 KB (S06, L380: the
  adjust route has the same bound).
- **Reverse body** (changed for S7b on the live model (2026-12-02)). A strict object: `expected_version` (a whole number above 0), `reason`
  (1–500, trimmed, required, AC58), `idempotency_key` (UUID). The path parameter `:slug` is 1–255. The body has no date: the reversal posts at its
  own posting time and its document date is the Jakarta date of the posting (README BR15). The body limit is 16 KB.
- **Riwayat Reject query** (new for S7b on the live model (2026-12-02)). `search` (at most 100, trimmed; a part of the document number, or the SKU or the
  name of the item, ignoring case, A28), `page`, `take` (1–100, default 25), `sortBy` (`created_at`, `occurred_on`, `document_number`, mapped to fixed columns,
  D05; default `created_at`), `sortOrder` (default `desc`), in `withListWindow` (ADR 0013: `page × take` at most 10,000). The old filters (`status`, the date range, the
  item, the location) are not part of S7b (README → old behaviors, row 11).
- **Upload request** (changed for S7b on the live model (2026-12-02)). `multipart/form-data` with one `file`, `title` (1–120, trimmed), and `idempotency_key`
  (UUID). The fields have no `expected_version` (`Attachments` below gives the reason). Other fields are ignored by the multipart reader. The route sets its body limit
  before the body is read: `DOCUMENT_FILE_MAX_BYTES` plus 1 MiB of multipart overhead, and a larger body answers 413 `DOCUMENT_FILE_TOO_LARGE`
  (S06, L404: `formData` buffers a whole body before any size check). The handler reads the fields with `c.req.parseBody`, as the old handler does
  (`reject.controller.ts:59-61`). Bun sets `File.type` from the file extension and ignores the part `Content-Type` (L402), so the type is never trusted alone: the
  service passes `file.type` to `assertDocumentFile`, which accepts the file only when the magic bytes give the same MIME type. A PNG named `scan.jpg` therefore answers
  400 `DOCUMENT_FILE_INVALID`, and a file with no known extension too (AB23).
- **Report body.** A strict body with `query` (the same fields as the list query without `page`, `take`, and the window)
  and optional `columns` (a unique list of the column keys of the screen). It has no `selected_ids` and no `scope`: a
  report always covers every row of the view. Unknown fields answer 422 (AB13). Body limit `REPORT_MAX_BODY_BYTES`.
- **Import preview** (changed for S7d on the live model (2026-12-02)). `multipart/form-data` with the fields `location_slug`
  (1–255, trimmed) and `file`. The body has no month and no date field; an unknown field is ignored by the multipart
  reader, and the movement time is the posting time of the worker (BR44, A21). The checks run in this order, and the first
  failure answers:
  1. The body limit of the route: 5 MiB plus 64 KiB of multipart overhead, set before the body is read (S06; 413,
     `PayloadTooLargeError`).
  2. `GetUploadedFile(c, 413)`: a multipart body with a `file` and a CSV MIME type. The MIME list also
     holds `application/vnd.ms-excel`, and a file that starts with the ZIP signature `50 4B 03 04` (an `.xlsx` file renamed
     to `.csv`) or the OLE2 signature `D0 CF 11 E0 A1 B1 1A E1` (a legacy `.xls` file renamed to `.csv`) answers 400 `XLSX_NOT_SUPPORTED`. Any other type answers 400 (AC71, AC91, AC92). Changed for S7d: ADR 0024
     rules (2026-12-02); see "CSV rules of ADR 0024 (S7d only)" below. The service checks the file against 5 MiB again before
     it parses (413).
  3. The Warehouse by `location_slug`: no row answers 404 `STOCK_LOCATION_NOT_FOUND`. A Warehouse in Trash, the QC
     Warehouse, or the "Dalam Perjalanan" Warehouse answers 400 `STOCK_LOCATION_INVALID`, the check of adjust
     (`stock.service.ts:425`: `deleted_at` or `stock_role` other than `STANDARD`; BR45, AC73).
  4. The decode of the bytes to UTF-8 text (`DecodeCsv`), then the column delimiter from the first CSV record of that text
     (`DetectCsvDelimiter`, `flow.md` → Import → Delimiter): a comma, or a semicolon when it has more hits than the comma.
     The step has no error of its own: a header with no delimiter, or with a tie, fails the exact header check of step 6
     with 400 `IMPORT_HEADER_INVALID` (BR46, A24, AC71, AC93). Changed for S7d: ADR 0024 rules (2026-12-02).
  5. The parse of the decoded text with that delimiter. A record whose cell count differs from the header refuses the whole file: 400
     `IMPORT_FILE_INVALID` "Format CSV tidak valid" (an unquoted comma decimal in a comma file, or a comma row in a semicolon
     file; AC71, AC88). A file with a header and no data row answers 400 `IMPORT_FILE_EMPTY` (a separate code, so the web tells the two cases apart).
  6. The header after a trim and in upper case (A19): exactly the columns `SKU` and `QTY`, each once, in any order. Another or
     empty column name, a repeated name, or a missing name answers 400 `IMPORT_HEADER_INVALID` and names the first
     offending column, cut at 100 characters (S22). The check is one function of `@erp/shared`
     (`import.schema.ts`, `flow.md` → Import → Contract in `@erp/shared`).
  7. More than 10,000 data rows answers 413 (BR46, AC71). A row of only blank cells is not a data row, but the parser still
     counts it as a record. The parse of step 5 stops at the record above the header and 10,000 records and answers 413
     (`parseCsv` in `import.service.ts`, `ParseCSV` option `maxRecords`, S22). So a line of only separators (`,`) counts for
     this cap, and a truly empty line does not. A file of 9,000 data rows and 2,000 lines of `,` answers 413 although it
     holds 9,000 data rows. The 413 comes before the header check, because the parse runs first (BR46, security review F1).
     The row number of a row is its physical line of the file, so empty lines count there and the number may be above
     10,001 (contract `ITEM_STOCK_IMPORT_MAX_LINE_NUMBER`, the byte limit; fix `02b720dc8`, I8).
- **Import execute.** `{ import_id }` (a UUID, strict body). The body has no `idempotency_key`. The execute of one import is
  idempotent by its `import_id`, a UUID that the preview made and that only its owner can read: the status is created with
  `SET NX`, the job is added with `jobId = import_id`, and every repeat finds the status and answers 202 with its current
  state (S11, J03). The execute stores nothing in the movement table. The row keys are separate (Behavior rules →
  Idempotency). A preview with no valid row answers 400 `IMPORT_NO_VALID_ROWS`. The execute does not check the Warehouse or the
  items again: the worker decides under the locks, so a Warehouse or an item that went to Trash after the preview shows as
  failed rows in the result (L142, AC86).
- **Import status and preview reload.** `:import_id` is a UUID (422 otherwise). The owner is the account email of the
  preview. A foreign, expired, or other-type `import_id` answers 404 (S05, S09).
- **Import template.** No query. The service counts the live items of the type first and answers 400
  `IMPORT_TEMPLATE_TOO_LARGE` above 10,000 before it reads any row (S18, A20, AC87).

## Response shapes (names only)

The Zod fields live in `@erp/shared`. The names below are the Consumer rule data names of `ui.md`.

| Endpoint | Top-level fields |
|---|---|
| Daftar | `items[]` (`item_id`, `sku`, `name`, `balances[]` (`location_slug`, `good_qty`, `hold_qty`, `reject_qty`, `total_qty`), `good_qty`, `hold_qty`, `reject_qty`, `total_qty`, `last_balance` (`period_month`, `total_qty`; null when the month has a row)), `locations[]` (`slug`, `name`: the Warehouses that have stock on the page, in name order), `period_month`, `total`, `page`, `take` |
| Ringkasan | `items[]` (`item_id`, `sku`, `name`, `months[]` (`period_month`, `total_qty`, `available_qty`, `good_qty`, `hold_qty`, `reject_qty`)), `period_month`, `period_month_to`, `total`, `page`, `take` |
| Tab | the old tab shape for one Warehouse with `item_type` of each row: `items[]` (`item_id`, `sku`, `name`, `item_type`, `good_qty`, `hold_qty`, `reject_qty`, `total_qty`, `updated_at`), `warehouse` (`slug`, `name`), `totals`, `period_month`, `total`, `page`, `take`. Query: `item_type` (both when omitted), `search`, `period_month`, `include_zero`, `page`, `take`, `sortBy`, `sortOrder` |
| Adjust | `movement` (`id`, `item_id`, `location_slug`, `period_month`, `movement_type`, `qty`, `qty_before`, `qty_after`), `replayed` |
| Reject create, reverse, detail (changed for S7b on the live model (2026-12-02): `posted_at` is new, `created_at` and `posting_group_id` are not part of the shape) | `document` (`slug`, `document_number`, `status`, `operation`, `version`, `item` (`id`, `sku`, `name`), `location` (`slug`, `name`), `occurred_on` (the document date), `posted_at` (the posting time of the movements of the document: the smallest `created_at` among them, A27), `qty`, `reason`, `notes`, `created_by`, `balances` (`good` and `reject`, each with `before` and `after`, read from the two movements by `condition_document_id`), `reversal_of`, `reversed_by` (`document_number`, `slug`), `attachments[]` (`slug`, `title`, `original_name`, `mime_type`, `size_bytes`)), `replayed` (create and reverse only) |
| Riwayat Reject | `items[]` (the document without `balances`, `attachments`, `posted_at`, `reversal_of`, and `reversed_by`), `total`, `page`, `take` (the paged envelope of ADR 0013) |
| Attachment upload | `attachment` (`slug`, `title`, `original_name`, `mime_type`, `size_bytes`, `uploaded_by`, `created_at`), `replayed`. The shape has no `deleted_at` (the table has no tombstone) |
| Attachment download | `url` (a presigned link), `expires_at` |
| Locations | `locations[]` (`slug`, `name`) |
| Import preview (changed for S7d on the live model (2026-12-02): no `period_month`, S7d-3) | `import_id`, `location` (`slug`, `name`), `counts` (`valid`, `skipped`, `error`), `rows[]` (`row_number`, `sku`, `qty` (a number, or null when the cell is empty or not a number), `result` (`VALID`, `SKIPPED`, `ERROR`), `message` (the row error, the skip reason, or null for a skip with no reason)). `rows[]` holds every data row in file order, at most 10,000. The preview reload returns the same shape |
| Import execute | `import_id`, `state` (`QUEUED` for the first execute; the current state for a repeat) |
| Import status (changed for S7d on the live model (2026-12-02)) | `import_id`, `state` (`QUEUED`, `RUNNING`, `DONE`, `FAILED`), `total` (every data row of the preview), `processed`, `posted`, `skipped`, `failed`, `failed_reason` (a fixed Indonesian text when `state` is `FAILED`, else null), `rows[]` (in `DONE` and `FAILED` only, empty before: the rows that carry a reason and did not post: `row_number`, `sku`, `result` (`SKIPPED`, `FAILED`), `message`) |
| Import template | the file only (`text/csv`, a UTF-8 BOM, CRLF line ends): the header `SKU,QTY` and one line per live item of the type, `<sku>,`, sorted by SKU. The file name is the fixed text `template-saldo-awal-fg.csv` or `template-saldo-awal-rm.csv` |

Import counts (BR46, changed for S7d on the live model (2026-12-02)). Every data row of the preview is in one counter, so
`posted + skipped + failed = total` when the state is `DONE`: `posted` is a row with a movement of this import (the rows of an
earlier attempt included, AC70); `skipped` is a row with an empty QTY, or a row refused by BR43 in the worker (AC69); `failed` is a
preview error row, or a row that the worker could not post for a state reason (AC86). A preview error row is therefore
counted as failed, so the sentence "Saldo awal selesai. 95 diposting, 0 dilewati, 5 gagal." never hides rows that did not load. A row with an empty QTY
has no reason and is not in `rows[]`; every other row that did not post is.

A reject document that was created by a reversal has `operation = REVERSAL`, `balances` in the opposite direction (REJECT falls and GOOD rises),
and `reversal_of` set. The tab and the lists never return the old `fg_id`, `rm_id`, or an old code.

## Behavior rules

- **Posting.** Every write goes through the item ledger (`lib/item-stock-ledger.ts`, `flow.md` → Ledger). The
  controller calls the service, then `logActivity` (BR23), then `sendSuccess`.
- **Idempotency (S11, BR9).** Adjust stores `(idempotency_scope, idempotency_key, request_hash)` on its movement, with
  the scope `ITEM_STOCK_ADJUST:<actor id>`. Reject and reverse store them on the condition document, with the scopes
  `ITEM_STOCK_REJECT:<actor id>` and `ITEM_STOCK_REVERSE:<actor id>`. Import stores them on each row movement: scope
  `ITEM_STOCK_IMPORT`, key `UUIDv5(ITEM_STOCK_IMPORT_KEY_NAMESPACE, import_id + ":" + item_id)` (RFC 4122, SHA-1, written
  as a canonical lower-case UUID into the `uuid` column), and one `request_hash` for the whole import: the SHA-256
  (`hashRequest`, `lib/idempotency.ts`) of the list `["item-stock-import", import_id, item_type, warehouse_id, fingerprint]`.
  The `fingerprint` is the SHA-256 of the sorted JSON tuples `[item_id, qty text]` of every valid preview row. The preview
  computes it and stores it with the preview, and the worker recomputes it at the start of each attempt (a difference fails
  the job with no post). Changed for S7d on the live model (2026-12-02), and by design review r1 (F1): the earlier design
  stored a hash of `(item_id, qty)` per row, but the ledger takes one hash per call and compares only that hash for a stored
  key (`lib/item-stock-ledger.ts:30`, `:226-229`), so a hash without row content would replay a changed QTY as idempotent.
  A stored row of an import counts as posted only when its `request_hash` equals the hash of this import; another hash is
  `IDEMPOTENCY_CONFLICT`. `flow.md` → Import → Request hash gives the reason for one hash per import. The import scope has no actor id, unlike adjust: the key is derived
  from a server-made `import_id` that only its owner can read, so no client can pick or collide a key. The execute of the
  import as a whole has no stored key: it is idempotent by `import_id` (Import execute above). Attachment upload stores
  `(document_id, idempotency_key, request_hash)` on its row (Attachments below). The request hash of an adjust includes
  `item_type`, because FG and RM adjusts share one scope (`stock-write.shared.ts` `adjustRequestHash`). The replay lookup runs
  before the month, version, and balance checks. In the adjust it also runs before the live-target and state checks: first
  before the transaction, and again after the Warehouse and item locks (`stock.service.ts` `adjust`; the ledger repeats it in
  `lib/item-stock-ledger.ts`). A retry therefore gets the first result after the item or the Warehouse went to Trash. The same key and payload answer the first result with 200 and `replayed: true`.
  The same key with another payload answers 409 `IDEMPOTENCY_CONFLICT`. A concurrent identical request that loses the
  unique key returns the winner (as `reject.service.ts` `resolveConcurrent`).
- **Reject and reverse** (changed for S7b on the live model (2026-12-02)). `flow.md` → Reject and reverse (S7b) gives the checks in order and
  the lock of each. Reject creates the document and two movements (GOOD out, REJECT in) in one transaction. The movements go through
  `postItemStockEntries` with the context `{ posting_group_id: <document id>, condition_document_id: <document id>, actor, reason }` and no idempotency pair:
  the document holds the key (`data.md` → Link from a movement to its document). The movement time is the database time of the insert
  (`item-stock-ledger.ts:327-328`); the body has no way to set it (BR15, AC98). The reason of the movements is "Reject FG <document number>" and, for a
  reversal, "Pembalik reject FG <document number>", as the old text (`reject.service.ts:268`, `:330`); the Kartu Stok shows it. The request hash is
  `hashRequest(["item-stock-reject", item_id, location_slug, occurred_on, qty, reason, notes])` for a reject and
  `hashRequest(["item-stock-reverse", slug, expected_version, reason])` for a reversal, the JSON tuple form (L267); the scope is
  `ITEM_STOCK_REJECT:<actor id>` or `ITEM_STOCK_REVERSE:<actor id>` and fits the `VarChar(64)` column (19 + 36 characters at most). The replay lookup by `(scope, key)` runs first,
  outside the transaction, and again inside it after the locks; an identical request answers 200 with the first document and `replayed: true`, also when its date
  has since left the window or its Warehouse went to Trash (S11, L232; the replay runs before every guard below). Another hash answers 409
  `IDEMPOTENCY_CONFLICT`. A concurrent identical request that loses the unique key re-reads by scope and key and returns the winner (L393;
  `reject.service.ts:214-221`). A reversal checks `expected_version` and the status (D12) after the replay: a stale version answers 409 `STALE_VERSION`; a reversed
  document answers 409 `STOCK_DOCUMENT_REVERSED`; a reversal document answers 400 `STOCK_DOCUMENT_STATE_INVALID`. A retry that arrives after the
  version changed returns the first reversal, not 409 (L363: the replay is a stored key, and a stale-version answer is a different case). The reversal posts the opposite
  movements at its own posting time, and answers 400 `STOCK_INSUFFICIENT` when the REJECT balance fell below the quantity (on the live balance, README BR5). The ledger
  refuses a Warehouse or an item in Trash: 400 `STOCK_LOCATION_INVALID` or 404 `STOCK_ITEM_NOT_FOUND` (AC96; `item-stock-ledger.ts:200`, `:205`). The Warehouse
  role needs no check on a reversal: a Warehouse with stock history keeps its role (README BR18). A reject checks the Warehouse role in the service:
  only a live STANDARD Warehouse is accepted, `STOCK_LOCATION_INVALID` otherwise (A26, S7b-1; `stock.service.ts:424-425` is the adjust check). The date window and
  `STOCK_DATE_INVALID`: one code, two messages, "Tanggal tidak boleh melewati hari ini" and "Tanggal kejadian maksimal 6 bulan ke belakang" (`ui.md` → Messages). The
  document number is allocated before the transaction, only after the replay lookup and the read-only pre-check pass, so a refused request uses no number; a request
  that loses a race inside the transaction leaves a gap (`flow.md` → Document number). The reject and reverse routes share one budget with the adjust (Rate limits).
- **Attachments** (changed for S7b on the live model (2026-12-02)). The multipart fields are `file`, `title` (1–120, trimmed), and `idempotency_key` (UUID, S11). The row stores
  `idempotency_key` and `request_hash`, with the unique key `(document_id, idempotency_key)`. `request_hash` covers `title`,
  the original file name, the MIME type, the size in bytes, and the SHA-256 of the content (as the old attachment, `reject.service.ts:438-441`). The same key
  and hash answer 200 with the first attachment and `replayed: true`, without a second S3 upload. The same key with another hash
  answers 409 `IDEMPOTENCY_CONFLICT`. A concurrent identical upload that loses the unique key returns the winner and deletes
  its own S3 object. The upload follows `lib/document-file.ts` (type sniffing, 50 MiB, `DOCUMENT_FILE_TOO_LARGE`), stores
  the file in S3 and the row in Postgres, and compensates (deletes the object) when the row insert fails. There is no
  delete route (BR37). An upload does not change the document `version`: the old design bumped it per upload (`reject.service.ts:473`), which made a
  reversal confirmation stale when a file arrived during it, and the new page has no second upload to protect (Q2). The cap of 30 files per document (`DOCUMENT_ATTACHMENT_MAX_ACTIVE`)
  is checked twice: before S3 as advice, and again inside the transaction under the document row `FOR UPDATE` (the check is a count, so it needs the lock, D14, L233; the
  lock does not change the version). A refused cap answers 400 `DOCUMENT_LIMIT_REACHED` and the object of that request is deleted. The upload needs the reject key
  and works on any document, also a reversed one or a reversal (the old behavior, `reject.service.ts:433`).
- **Reads in one snapshot** (new for S7b on the live model (2026-12-02), L389). The detail runs its statements (the document with its item and Warehouse, the two movements, the attachments,
  the reversal links) in one read-only `RepeatableRead` transaction opened with `beginItemStockRead(tx, "page")` (`stock-read.shared.ts:233-237`), so a reversal that commits during the read is
  fully in it or fully out: a document never shows `REVERSED` without its `reversed_by`. The list and its count run in one such transaction. The response of a create and of a reverse is
  read the same way after the commit. The download reads one attachment row and needs no transaction.
- **Reports (BR36).** The service counts the rows first and answers 400 above `REPORT_MAX_ROWS` (50,000) with
  "Data terlalu besar. Persempit filter; maksimal 50.000 baris." (`assertReportSize`). The CSV has a UTF-8 BOM, CRLF line
  ends, raw numbers, and formula-safe cells. The print response is `ResponseTableReportSchema`. The log line names the type, tab, format, and column count; it holds no
  SKU or quantity.
- **Import (S7d, changed for S7d on the live model (2026-12-02)).** `flow.md` → Import describes the steps. Preview and execute
  each write one activity log row (`logActivity`, `CREATE`) in the controller: the preview row names the type, the Warehouse slug,
  and the three counts; the execute row names the type, the Warehouse slug, and the `import_id`. No row holds a SKU or a
  quantity (SOP 21, S02, S03, AC74). The template, the preview reload, and the status write no row (reads, A04).
  The execute answers 409 `IMPORT_IN_PROGRESS` while the Redis lock of the Warehouse and type is held by another `import_id` (BR45).
  A foreign, expired, or other-type `import_id` answers 404 `IMPORT_NOT_FOUND` for the preview, the reload, the execute, and the
  status (S05, S09). The reason of every movement is the fixed text "Impor saldo awal" (A22); no request field sets it.
  The status shows a fixed Indonesian `failed_reason`, never the raw error (E04).
- **Import messages (changed for S7d on the live model (2026-12-02)).** The `message` of an error or a row follows
  `ui.md` → Messages. Codes below are the ones the web maps. The web shows the server `message`, except the 400 cases where
  `ui.md` has its own longer text and the web picks it by `code`.

| Status | `code` | `message` | `ui.md` → Messages row |
|---|---|---|---|
| 413 | `PAYLOAD_TOO_LARGE` | "Berkas terlalu besar. Maksimal 5 MB dan 10.000 baris." (the body limit, the file size, and the row cap) | "Import file over 5 MiB or 10,000 rows" |
| 400 | `IMPORT_HEADER_INVALID` | "Header harus SKU dan QTY, dipisah koma atau titik koma. Kolom lain tidak boleh ada." and, when a column is named, " Kolom tidak dikenal: NOTE." (AC71) | "Import header with another delimiter or a wrong column" (the sentence with the column name is new) |
| 400 | `IMPORT_FILE_INVALID` | "Format CSV tidak valid" (the parser refuses the file, a record above 100 KiB after the decode included). The web picks the long text of `ui.md` by this code. Changed for S7d: ADR 0024 rules (2026-12-02): this is the S7d code for ADR 0024 §3; `INVALID_CSV_FORMAT` is not used on this path | "Import file with the wrong format" |
| 400 | `XLSX_NOT_SUPPORTED` | "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV." (the file starts with the ZIP signature or the OLE2 signature; ADR 0024 §5). The web shows the server message as it is. New for S7d: ADR 0024 rules (2026-12-02) | "Import file is an `.xlsx` file renamed to `.csv`" |
| 400 | `IMPORT_FILE_EMPTY` | "File kosong atau hanya berisi header". The web shows the server message as it is | "Import file empty or with a header and no data row" |
| 400 | `BAD_REQUEST` | "Format file tidak valid. Hanya .csv yang diterima" and "File CSV wajib dilampirkan" (the text of `GetUploadedFile`, unchanged; the type `application/vnd.ms-excel` is now accepted on this route, AC92) | none (a user cannot pick another type in the file picker) |
| 400 | `STOCK_LOCATION_INVALID` | "Gudang tidak dapat dipakai untuk stok item" (the text of adjust) | none: the select never offers such a Warehouse |
| 400 | `IMPORT_NO_VALID_ROWS` | "Tidak ada baris yang valid untuk diimpor." | "Preview with no valid row" (States) |
| 400 | `IMPORT_TEMPLATE_TOO_LARGE` | "Template tidak bisa dibuat: item aktif lebih dari 10.000." | "Template above 10,000 live items" |
| 404 | `IMPORT_NOT_FOUND` | "Pratinjau tidak ditemukan. Unggah file lagi." for the preview, the reload, and the execute; "Status impor tidak ditemukan atau sudah kedaluwarsa." for the status | "Alert" of step 2 (Forms) |
| 409 | `IMPORT_IN_PROGRESS` | "Import untuk gudang ini sedang berjalan. Coba lagi nanti." | Forms, step 2 |
| 429 | `RATE_LIMITED` | the limiter text is English; the web maps it to "Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi." (AC75) | "Import rate limit", "Template rate limit" |

The row texts (`SKU tidak dikenal.`, `Jumlah bukan angka. Pakai angka saja, contoh 12 atau 2,5.`, `Item sudah punya stok di gudang ini. Pakai Adjust.`,
`Item ada di Sampah.`, `Gudang tidak dapat dipakai.`, and the others) are the texts of `ui.md` → Messages. The server writes
them as constants in the import service, and the cause of a QTY error is one code of the shared QTY function
(`flow.md` → Import → QTY text). The `failed_reason` of a failed job is "Import gagal diproses. Baris yang sudah diposting tetap
tersimpan. Hubungi admin jika masalah berlanjut."; of a preview that expired during the job it is "Pratinjau tidak
ditemukan atau sudah kedaluwarsa." Both texts are in `ui.md` → Messages now. The empty-QTY skip sends `message` null, and the web
shows its own fixed text (`ui.md` → Messages).

Wording rule (design review r1, SA open point 2). The CSV header is `QTY` and stays `QTY`: it is the contract name of the column
(`ITEM_STOCK_IMPORT_HEADERS`, `QTY` in the template, the header check, and the messages that name the column). The words that a
user reads on screen follow `ux-writing.md:16` ("Never \"Qty\" or \"Jml\"") and `docs/DESIGN.md` DS-W02 (labels in title case,
messages in sentence case) and DS-W03 (say what happened and what to do): the word for the amount is "Jumlah". The import row texts
of `ui.md` start with "Jumlah" (and the preview table column is "Jumlah"), as `SA` changed them (commit 5fea5ed43). The server
constants of the import service equal the `ui.md` texts word for word, and the flow table of the QTY causes quotes the same texts.
The S7a texts "as built" (the Adjust field "Qty") are outside S7d and stay.

- **Tab.** The service answers 404 for a Warehouse outside the scope and for a trashed or system Warehouse (BR24, BR40),
  like the old tab. `include_zero` lists every live item (as the old tab) and is off by default.
- **Rate limits (S15, per account; `NODE_ENV=test` skips them, L190).** Daftar, Ringkasan, and tab reads: 60 per minute.
  Reports: 30 per minute per account and per client IP (the issuance precedent). Adjust, reject, and reverse: 30 per
  minute. Over the limit the answer is 429. Changed for S7b on the live model (2026-12-02) (S7b-6, AB23, AC41):
  - Riwayat Reject list, the document detail, and the download share the read budget of Daftar (60 per minute, namespace `warehouse-item-stock-read`).
  - Reject and reverse share the write budget of the adjust (30 per minute, namespace `warehouse-item-stock-write`), so one user cannot post more than 30
    stock changes a minute through the three routes together.
  - The upload has its own budget: 10 per minute per account (namespace `warehouse-item-stock-reject-upload`). L380 compared the input bound: the
    upload takes up to 50 MiB plus 1 MiB and the server buffers the whole multipart body (L404), while an adjust or a reject body is under 16 KB. The 30 of the write
    budget would allow 1.5 GiB of buffered upload per account per minute. The neighbors with the same 50 MiB bound have no limit at all (the old reject route,
    `reject.route.ts:43-49`, and `qc/attachment/attachment.route.ts:39`), so this is a new limit. A user saves one document with at most one file, so 10 is above
    any real use. The route order is `requirePerm`, the limiter, `bodyLimit`, then the handler that reads the body. Import, changed for S7d on the live model (2026-12-02) (S7d-13, BR47, AC75):
  - Template: 30 per minute per account and per client IP (`limitTableReports`, namespace `warehouse-item-stock-import-template`;
    the issuance template precedent, `issuance/import/import.route.ts:25`).
  - Preview and execute: 10 per minute per account, one shared budget (namespace `warehouse-item-stock-import`). A user who fixes
    a file and uploads it again uses one request each time, so 10 is above any real use and below a flood of parses.
  - Status and preview reload: 120 per minute per account (namespace `warehouse-item-stock-import-status`). The web polls the
    status once per second, which is 60 per minute; the sliding window and a second open tab or a reload need the room, so the
    limit is twice the poll. It is its own budget: the 60 of the list reads does not fit a one-second poll.
  - The locations lookup keeps no limit (S7a, unchanged).
  A 429 on the status poll says nothing about the job: the job runs in the worker and the next poll after the window shows it.

### CSV rules of ADR 0024 (S7d only)

Superseded on 2026-12-02 by the back-merge of #672 into staging: the rules below apply to every CSV import. `GetUploadedFile` has no `excelCompat` option; the gate is always on, and `ParseCSV` decodes and detects the delimiter on every call (ADR 0024 §8). The text below keeps the S7d design as it was approved.

Added by ARC on 2026-12-02 (user decision, README A25). [ADR 0024](../../../architecture/0024-csv-import-excel-sheets.md) (Accepted; merged into main in #672, into staging by the back-merge of #672) is `Proposed` on the branch `bugfix/csv-excel-sheets-compat`. This branch builds the shared primitives at the places the ADR names and wires them into the S7d import only. The other eight CSV imports keep their behavior until that branch moves them. The preview route runs these steps, in this order, inside the checks of "Request rules → Import preview":

| Step | Rule | Code of the refusal | ADR |
|---|---|---|---|
| Upload gate | `GetUploadedFile(c, 413, { excelCompat: true })` accepts the MIME type `application/vnd.ms-excel` too. After the size check, a file that starts with the ZIP bytes `50 4B 03 04` (.xlsx) or the OLE2 bytes `D0 CF 11 E0 A1 B1 1A E1` (.xls) is refused | 400 `XLSX_NOT_SUPPORTED`, "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV." | §5 |
| Decode | `DecodeCsv(buffer)` returns UTF-8 text with no BOM: `FF FE` at the start reads as UTF-16 LE; valid UTF-8 (`TextDecoder("utf-8", { fatal: true })`, with or without BOM) reads as UTF-8; any other bytes read as Windows-1252 (`TextDecoder("windows-1252")`). The decode never throws | none | §1 |
| Delimiter | `DetectCsvDelimiter(text)` reads the first CSV record (blank lines first are skipped; a quote toggles the quoted state and `""` inside quotes is one literal quote; the record ends at the first CR or LF outside quotes) and counts `,` and `;` outside quotes. `;` wins only with more hits than `,`; otherwise `,`. It returns `,` or `;` and never fails | none (a bad header fails the header check) | §2 |
| Parse | `ParseCSV(Buffer.from(text, "utf8"), onRecord, { delimiter, maxRecords })`: the parser gets the re-encoded UTF-8 buffer. `max_record_size` of 100 KiB applies to that buffer, so a record of 40,000 `€` (40,000 bytes in Windows-1252, 120,000 in UTF-8) is refused | 400 `IMPORT_FILE_INVALID`, "Format CSV tidak valid" (the S7d code; the service catches the parser error as before) | §3, §8 rule 2 |
| Number | `parseItemStockImportQty` delegates the separator rule to `parseCsvNumber` (`flow.md` → Import (S7d) → CSV rules of ADR 0024) | a row error, never a request error | §6, §8 rule 5 |

Decisions:

- **Mechanism of the upload gate: an options argument of `GetUploadedFile`, not a check in the import service.** The MIME check runs inside `GetUploadedFile`, before the service sees the file, so the service cannot accept `application/vnd.ms-excel` alone. One options argument (`excelCompat`, default `false`) covers the MIME type and the ZIP signature together. With the default, the function behaves byte for byte as today, so the eight other imports and every other caller do not change (`get.file.test.ts` keeps its cases and adds the opt-in cases). The ADR branch removes the option and makes both rules the default.
- **Order of the gate.** The MIME check comes first, then the size check, then the ZIP check (ADR 0024 §5). A real `.xlsx` file that the browser sends with its own type (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`) is refused by the MIME check with the generic 400 "Format file tidak valid. Hanya .csv yang diterima"; the ZIP check catches the renamed file, which is the case of the ADR (AC17, AC91).
- **`INVALID_CSV_FORMAT` is not added.** ADR 0024 §3 changes `ParseCSV` to throw it for every caller, which would change the other imports. The S7d service already catches the parser error and answers 400 `IMPORT_FILE_INVALID` with the same message "Format CSV tidak valid". The S7d code name stays stable (the shared contract holds it in the import error codes, `flow.md` → Contract in `@erp/shared`). After the ADR branch merges, the S7d catch still runs first, so the S7d answer does not change.
- **ADR 0024 §8 rule 2 (decode for every call) is applied to the S7d call only in this branch.** `ParseCSV` itself does not change here: it keeps its UTF-8 and BOM-based UTF-16 reading, so the other callers do not change. The S7d service decodes first and gives `ParseCSV` the UTF-8 buffer. Rules 1, 3, 4, and 5 of §8 hold: `ParseCsvOptions`, `maxRecords`, and `CsvRecordLimitError` stay; `options.delimiter` set means "use it" (S7d sets it from the detection); `DetectCsvDelimiter` reads the decoded text; `parseItemStockImportQty` keeps its scale check. Rule 6 is `ui.md`.
- **Names for the merge.** `DecodeCsv`, `DetectCsvDelimiter(text)`, and the option `excelCompat` are the names of this branch. The ADR branch may fold `DecodeCsv` into `ParseCSV` and drop the S7d call to it; the exported names stay valid for FG recipe (ADR 0024 §4).
- **Security.** The 5 MiB limit counts the uploaded bytes (checked before the decode, 413). A Windows-1252 file grows at most three times when it is re-encoded, so the transient memory of one preview is bounded by 15 MiB plus the parse. The record limit and `maxRecords` apply after the decode (S22). The decode never throws on hostile bytes, and the exact header check refuses a file that is not a SKU and QTY file (AB18).

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `STOCK_INSUFFICIENT` | an OUT, a reject, or a reversal would make the live balance negative (BR5). Changed for S7b on the live model (2026-12-02): the live row of the key only; the message names the condition of the entry, for example "Saldo REJECT di gudang ini 4. Jumlah 5 melebihi saldo itu." | implemented (S7a; raised in `lib/item-stock-ledger.ts`) |
| 400 | `STOCK_QTY_INVALID` | the service refuses a qty that is 0, negative, or not finite (`stock.service.ts` `adjust`), and the ledger refuses a value Decimal cannot read. A qty with too many decimals or an FG qty that is not whole never reaches the service: the route answers 422 `VALIDATION_ERROR` (see below). The 400 stays as the backstop (BR3) | implemented (S7a) |
| 400 | `STOCK_QTY_OUT_OF_RANGE` | the change or the balance would exceed `QTY_LIMIT` 9,999,999,999,999.99 (lowered in S7c2, decision u, so refusal details stay exact) | implemented (S7a; limit S7c2) |
| 400 | `STOCK_PERIOD_INVALID` | the month is in the future or older than the 6 months before the current month (BR14) | implemented (S7a) |
| 400 | `STOCK_DATE_INVALID` | `occurred_on` of a reject is after today ("Tanggal tidak boleh melewati hari ini"), or older than the first day of the month six months before the current month ("Tanggal kejadian maksimal 6 bulan ke belakang"), in Asia/Jakarta (BR15, AC98). One code, two messages: the web shows the message at the field. Changed for S7b on the live model (2026-12-02): the old code gave the window no code (`BAD_REQUEST`, `reject.service.ts:74-76`) | implemented (S7b branch) |
| 400 | `STOCK_LOCATION_INVALID` | the Warehouse is the QC Warehouse, the system "Dalam Perjalanan" Warehouse, or in Trash (BR14, BR15, BR45). On a reversal only the Trash case can occur, from the ledger (AC96) | implemented (S7a, adjust; S7d branch; S7b branch) |
| 400 | `STOCK_LOCATIONS_TOO_MANY` | `GET /{T}/locations` finds more than 500 live STANDARD Warehouses (`ITEM_STOCK_LOCATIONS_MAX`, `stock.service.ts`). The lookup is bounded (S22, D10) | implemented (S7a) |
| 400 | `STOCK_DOCUMENT_STATE_INVALID` | a reversal document is reversed again | implemented (S7b branch) |
| 400 | `DOCUMENT_FILE_INVALID` | the upload is not a PDF, JPEG, PNG, or WebP, its content does not match the type, it is empty, or Bun gave it no known type from its extension (L402). New for S7b on the live model (2026-12-02); `lib/document-file.ts:35` | implemented (S7b branch) |
| 400 | `DOCUMENT_LIMIT_REACHED` | the document has 30 files (`DOCUMENT_ATTACHMENT_MAX_ACTIVE`), checked under the document lock. New for S7b on the live model (2026-12-02) | implemented (S7b branch) |
| 400 | `IMPORT_FILE_INVALID` | the parser refuses the file (a record with a cell count that differs from the header, AC71, AC88). Changed for S7d on the live model (2026-12-02): the header case moved to `IMPORT_HEADER_INVALID`, the empty case moved to `IMPORT_FILE_EMPTY` (design review r1), and a non-CSV file answers the default 400 of `GetUploadedFile` | implemented (S7d branch) |
| 400 | `IMPORT_FILE_EMPTY` | the file has a header and no data row. New for S7d on the live model (2026-12-02), split from `IMPORT_FILE_INVALID` so that the web maps each case by its code | implemented (S7d branch) |
| 400 | `XLSX_NOT_SUPPORTED` | the uploaded file starts with the ZIP signature `50 4B 03 04` (an `.xlsx` file renamed to `.csv`) or the OLE2 signature `D0 CF 11 E0 A1 B1 1A E1` (a legacy `.xls` file). New for S7d: ADR 0024 rules (2026-12-02); raised by `GetUploadedFile` when the S7d route sets `excelCompat` (AC91). It is a code of `src/lib/`, not of the import service, and the other CSV imports do not raise it in this branch | implemented (S7d branch) |
| 400 | `IMPORT_HEADER_INVALID` | the header is not `SKU` and `QTY` with one comma or semicolon delimiter: another delimiter, both delimiters, an extra, empty, repeated, or missing column. The message names the first offending column (AC71). New for S7d on the live model (2026-12-02) | implemented (S7d branch) |
| 400 | `IMPORT_NO_VALID_ROWS` | the execute of a preview with `counts.valid` 0. New for S7d on the live model (2026-12-02) | implemented (S7d branch) |
| 400 | `IMPORT_TEMPLATE_TOO_LARGE` | the template of a type with more than 10,000 live items (A20, AC87). New for S7d on the live model (2026-12-02) | implemented (S7d branch) |
| 400 | the default code of `assertReportSize` | a report matches more than 50,000 rows (fixed message, BR36) | planned |
| 404 | `STOCK_ITEM_NOT_FOUND` | the item is missing, is in Trash, or has the other type (AB15). Also a reversal whose item is in Trash (AC96, from the ledger, `item-stock-ledger.ts:205`) | implemented (S7a) |
| 404 | `STOCK_LOCATION_NOT_FOUND` | no live Warehouse has the slug | implemented (S7a) |
| 404 | `STOCK_DOCUMENT_NOT_FOUND` | no document or attachment has the slug | implemented (S7b branch) |
| 404 | `IMPORT_NOT_FOUND` | the preview or the status expired, belongs to another user, or has the other item type (S05, AC72) | implemented (S7d branch) |
| 409 | `STOCK_DOCUMENT_REVERSED` | the document is already reversed | implemented (S7b branch) |
| 409 | `STALE_VERSION` | `expected_version` differs from the document | implemented (S7b branch) |
| 409 | `IDEMPOTENCY_CONFLICT` | the same key with another payload. The hash of an adjust includes the item type, so the same key for an FG item and an RM item is a conflict. S7b: the same key on a reject, a reversal, or an upload with another payload | implemented (S7a, adjust; S7d branch; S7b branch) |
| 409 | `STOCK_POSTING_CONFLICT` | a parallel posting changed the balance; the client may retry | implemented (S7a) |
| 409 | `STOCK_WAREHOUSE_FROZEN` | S7c only (an item opname holds the Warehouse, BR8); no S7a, S7b, or S7d code raises it | planned (S7c) |
| 409 | `IMPORT_IN_PROGRESS` | another `import_id` holds the Redis lock of this Warehouse and type (BR45, AC73). A repeat of the same `import_id` is not a conflict: it answers 202 | implemented (S7d branch) |
| 409 | `ITEM_HAS_STOCK` | a permanent delete of an item that has stock history (BR19). `item-trash.shared.ts` `deleteTrashedItem` reads the reasons under the Trash row lock and raises it from that read. The Restrict foreign key stays as the backstop and answers the generic 409 `CONFLICT` | implemented (S7a) |
| 409 | `WAREHOUSE_HAS_ITEM_STOCK` | a delete of a Warehouse reaches the Restrict foreign key of item stock (the backstop of BR48); message "Gudang punya riwayat stok item". Clean Trash itself skips such a Warehouse and answers 200 | implemented (S7a) |
| 400 | `WAREHOUSE_STOCK_ROLE_LOCKED` | the role change of a Warehouse that has item stock (BR18, existing code) | implemented (S7a) |
| 413 | `PAYLOAD_TOO_LARGE` | an adjust body is above 16 KB (`ITEM_STOCK_ADJUST_MAX_BODY_BYTES`, `stock.route.ts`, S06), or a report body is above 16 MiB. Planned (S7b, S7d): the import body is above 5 MiB plus the multipart overhead, the file is above 5 MiB, the file has more than 10,000 data rows (S7d, BR46, AC71). Changed for S7b on the live model (2026-12-02): a reject or reverse body is above 16 KB (`ITEM_STOCK_REJECT_MAX_BODY_BYTES`) | implemented (S7a, adjust and reports; S7d branch; S7b branch, reject and reverse bodies) |
| 413 | `DOCUMENT_FILE_TOO_LARGE` | the upload body is above 50 MiB plus 1 MiB (the route `bodyLimit`, before the body is read, L404), or the file is above 50 MiB (`assertDocumentFile`). Message "Ukuran file maksimal 50 MB". New for S7b on the live model (2026-12-02) | implemented (S7b branch) |
| 422 | `VALIDATION_ERROR` | an unknown field, a missing field, a bad UUID, a bad month, a qty above the limit, an FG qty that is not whole, or a qty with more than 2 decimals on an RM item, or `HOLD` in an adjust or reject body (AB8), or a reject body with `period_month` or another unknown field (AC98). The locked shared schema checks the qty with `int()` for FG, so a non-whole FG qty answers 422 at the route (`packages/shared/src/warehouse/item-stock/stock/stock.schema.ts:89`) | implemented (S7a) |
| 429 | `RATE_LIMITED` | over the rate limit of the route | implemented (S7a) |

The 400 versus 409 split follows the old stock (`STOCK_INSUFFICIENT` is 400 there). New codes in this module:
`IMPORT_FILE_EMPTY`, `IMPORT_FILE_INVALID`, `IMPORT_HEADER_INVALID`, `IMPORT_IN_PROGRESS`, `IMPORT_NO_VALID_ROWS`, `IMPORT_NOT_FOUND`,
`IMPORT_TEMPLATE_TOO_LARGE`, `ITEM_HAS_STOCK`, `WAREHOUSE_HAS_ITEM_STOCK`, `XLSX_NOT_SUPPORTED` (a code of `src/lib/get.file.ts`, ADR 0024),
`STOCK_PERIOD_INVALID`, `STOCK_QTY_INVALID`, and `STOCK_LOCATION_INVALID`. S7b adds no new code name: its codes (`STOCK_DATE_INVALID`,
`STOCK_DOCUMENT_NOT_FOUND`, `STOCK_DOCUMENT_REVERSED`, `STOCK_DOCUMENT_STATE_INVALID`, `STALE_VERSION`, `DOCUMENT_FILE_INVALID`,
`DOCUMENT_FILE_TOO_LARGE`, `DOCUMENT_LIMIT_REACHED`) exist in the old reject (`reject.service.ts:50-52`, `:67`, `:141`, `:145`, `:409-415`) and keep their names; only the
date window gets a code (`STOCK_DATE_INVALID`, Error cases). T24 added the seven `IMPORT_*` codes and
`XLSX_NOT_SUPPORTED` to `apps/api/docs/ERROR_HANDLING.md` (the subsection "Item stock import (S7d)"). The other codes
exist in the old stock or the item module.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-30 | New module contract `@erp/shared/warehouse/item-stock` (S7a, S7b, S7d). Six new permission keys. New route `GET /api/app/warehouse/:slug/item-stock`. `item-stock` reserved as a Warehouse slug. The old stock routes, schemas, and keys do not change | no | [S7a](../../../plans/2026-11-30-item-stock-s7a.md) (implemented) |
| 2026-11-30 | `DELETE /api/app/warehouse/clean` answers `{ deleted, skipped }` (BR48). The field `skipped` is new; the response had no shared schema, and the web service reads `deleted` only, so the change is additive. The plan adds `ResponseCleanWarehouseSchema` and updates the web toast in the same change (H06) | no | [S7a](../../../plans/2026-11-30-item-stock-s7a.md) (implemented) |
| 2026-12-02 | S7d on the live model: the import contract of the 2026-11-30 design loses `period_month` from the preview response and the stored preview, and the status gains `failed_reason`. The import has no code yet (`packages/shared/src/warehouse/item-stock/` holds `stock` and `tab` only, checked 2026-12-02), so no client reads the earlier shape. The contract lock adds `packages/shared/src/warehouse/item-stock/import/` (`import.schema.ts`, `import-qty.ts`). Five new error codes (`IMPORT_FILE_EMPTY` added by design review r1), three new rate-limit namespaces. No new key. The preview request has no month or date field | no | [`docs/plans/2026-12-02-item-stock-opening-import.md`](../../../plans/2026-12-02-item-stock-opening-import.md) |
| 2026-12-02 | S7d takes the CSV rules of ADR 0024 (user decision, README A25). `@erp/shared` gains the pure function `parseCsvNumber` in `packages/shared/src/lib/csv-number.ts` (a new file, copied verbatim from the ADR branch; the first source was the commit `2026a8d07`, the copy of T30 is the final commit `9b0a0a97a`, which also maps `-0` to 0) and `parseItemStockImportQty` calls it. No DTO, no schema field, no cause, and no Indonesian text of the import changes, so the wire shape is the same. The server gains one code, `XLSX_NOT_SUPPORTED`, and the option `excelCompat` of `GetUploadedFile`; `IMPORT_FILE_INVALID` stays the code of a malformed file. No new key | no | [`docs/plans/2026-12-02-item-stock-opening-import.md`](../../../plans/2026-12-02-item-stock-opening-import.md) (T30–T33) |
| 2026-12-02 | S7b on the live model (ARC design): the reject contract of the 2026-11-30 design changes before any code exists (`packages/shared/src/warehouse/item-stock/` holds `stock`, `tab`, and `import` only, checked 2026-12-02), so no client reads the earlier shape. The contract lock adds `packages/shared/src/warehouse/item-stock/reject/` (`reject.schema.ts`: request, response, query, and param pairs for create, reverse, list, and detail; `reject-attachment.schema.ts`; `reject-date.ts` with the pure function `rejectDateBounds`). The schemas import the primitives of `inventory/stock-condition` and `inventory/document-attachment` (date, reason, notes, FG quantity, size and type constants), never their DTOs or the old document shapes (BR21). The reject body has no month, no time, no `location_type`, and no item slug; the response has `posted_at` and no `created_at`, `posting_group_id`, or `deleted_at`. The upload has no `expected_version` and no version bump. `ItemStockContext` of `lib/item-stock-ledger.ts` gains the optional field `condition_document_id` (`data.md` → Link from a movement to its document); adjust and import do not send it. One migration (additive: two tables, the column `condition_document_id` with its foreign key, index, and CHECK on `item_stock_movements`, the enum values `IRJ` and `IRR`). No new error code name (`STOCK_DATE_INVALID` now covers the window), no new permission key, two new rate-limit uses (the upload namespace `warehouse-item-stock-reject-upload`, and the reject routes on the existing read and write namespaces) | no | TBD (`feature-plan`) |
| 2026-12-02 | S7d contract fix I8 (commit `02b720dc8`, found by the BE security checkpoint): `row_number` of the preview rows and the status rows is the physical line of the file, so empty lines count. The bound moves from 10,001 to `ITEM_STOCK_IMPORT_MAX_LINE_NUMBER`, equal to the byte limit. The preview of a file with 9,000 data rows and 1,500 empty lines between them answers 200 and not 500. The change loosens a bound on a response, and no client existed before this branch | no | [`docs/plans/2026-12-02-item-stock-opening-import.md`](../../../plans/2026-12-02-item-stock-opening-import.md) |

## S7c1 delta (implemented)

Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md). This section lists the S7c1 changes to the item-stock reads, the writes that check stock, the item Trash rule, and the contract. Endpoints of the transfer are in the transfer `api.md`. Rows that do not appear here keep their text above.

### Reads and reports

| Endpoint | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|
| GET `/{T}` (Daftar) | Each row adds `good_reserved_qty`, `good_available_qty`, and `good_shortage_qty`. Each `locations[].balances` entry adds the same three. A row adds the per-Warehouse values of the listed STANDARD Warehouses (BR51). QC and IN_TRANSIT Warehouses add 0 | `read` | 200 | 401, 403, 422, 429 | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| GET `/api/app/warehouse/:slug/item-stock` (Detail Gudang tab) | Each row adds the same three fields | `warehouse:stock:read` and Warehouse scope | 200 | 401, 403, 404, 422, 429 | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| POST `/{T}/report/csv` and POST `/{T}/report/print` (Daftar) | The columns "Good", "Good Dipesan", "Good Tersedia", and "Good Kurang" (BR55). The Print PDF uses the same columns | `read` | 200 | 400, 401, 403, 413, 422, 429 | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| GET `/{T}/summary` (Ringkasan) | "Tersedia" is the current Tersedia when the range ends in the current Asia/Jakarta month. For a range that ends before the current month, the value is `null` (`available_qty` is `number | null`). Reservation history is not stored (ADR 0025) | `read` | 200 | 401, 403, 422, 429 | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| Row order of the reads above (decision k) | The query `sortBy` takes the new key `group`, the default of the Daftar, the Ringkasan, the Detail Gudang tab, and the reports (`stock.schema.ts`, `tab.schema.ts`). FG: item name A–Z, then the Forecast category rank, size descending, parfum before EXT, SKU. RM: category A–Z, then name, then SKU. The keys `sku` and `name` stay. The report keeps the order of the Daftar it exports. Rule: [ui.md](ui.md) → S7c1 Screen design decisions | `read`, unchanged | 200 | unchanged | implemented (docs/plans/2026-12-04-item-stock-s7c1.md, T31 `d5cda837e`) |

The field name of the Ringkasan value is set by the contract lock.

### Writes that check stock

| Endpoint | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|
| POST `/{T}/adjust` and POST `/fg/reject` | An OUT or a reject that takes booked GOOD stock answers 400 `STOCK_INSUFFICIENT`. The `details` hold `on_hand_qty`, `reserved_qty`, and `available_qty` (`flow.md` → S7c1, rule 2). The adjust and reject panels read `available_qty` | `write` and `fg:reject` | as today | 400, 401, 403, 404, 409, 413, 422, 429 | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| Item soft Trash (existing route of the item module, `item/shared/item-trash.shared.ts:91-123`) | Refuses an item that an ITEM transfer names with a status other than COMPLETED or CANCELLED, or that has `reserved_qty > 0`. The item module owns this route. The rule is listed here because it reads stock | as today | 200 | 409 `ITEM_HAS_ACTIVE_TRANSFER` (new) | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |

### Error cases (S7c1)

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `STOCK_INSUFFICIENT` | The code and its status 400 stay (H06). The ledger raises it for an OUT, a reject, or a reservation that the balance cannot cover (`flow.md` → S7c1). Each entry of `details` holds `on_hand_qty`, `reserved_qty`, and `available_qty`, and the index of the request line when the caller gives one | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| 409 | `ITEM_HAS_ACTIVE_TRANSFER` | Soft Trash of an item in an active ITEM transfer, or of an item with `reserved_qty > 0`. Message "Item masih dipakai transfer stok yang belum selesai" | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |

### Contract (item-stock part)

Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).

- `packages/shared/src/warehouse/item-stock/stock/stock.schema.ts`: the three GOOD fields on each Daftar row and each `locations[].balances` entry, and the report column list.
- `packages/shared/src/warehouse/item-stock/tab/tab.schema.ts`: the three GOOD fields on each tab row.
- The `details` shape of `STOCK_INSUFFICIENT` names the three fields above.
- The enum `StockDomain` is in `data.md` → S7c1: reservations on item stock (implemented).
- The item options query and response, and the transfer fields, are in the transfer `api.md`.

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-04 | S7c1 on item stock: the three GOOD fields on the Daftar and the tab, the report columns, and the `details` of `STOCK_INSUFFICIENT`. The status of `STOCK_INSUFFICIENT` stays 400. The item Trash answers 409 `ITEM_HAS_ACTIVE_TRANSFER`. | The three fields and the new code are additive. The status change is breaking for a client that reads 400 | docs/plans/2026-12-04-item-stock-s7c1.md (implemented) |

## S7c2: freeze, opname posting, and guards (implemented)

Plan: [2026-12-04-item-stock-s7c2](../../../plans/2026-12-04-item-stock-s7c2.md) (approved 2026-12-04, start bundle, mode 1; implemented on `feature/item-stock-s7c2`, tracks merged at `b11b5be3f`).

Status: implemented. The plan is not written yet. This section lists the S7c2 changes to the item-stock responses, the freeze errors, and the guards. Opname endpoints are in the stock-opname `api.md`. Transfer endpoints are in the transfer `api.md`. Rows that do not appear here keep their text above and in "S7c1 delta".

### Changed responses

| Endpoint | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|
| GET `/api/app/warehouse/:slug` (Warehouse detail) | Adds `active_opname`: an object with `slug`, `document_number`, `status`, and `stock_domain`, or null. The UI label names no domain, and the link uses the one opname detail route of both domains. It names the one opname of the Warehouse in the active set (`COUNTING`, `COUNTED`, `WAITING_APPROVAL`) of any `stock_domain`. A `PLANNED` opname is not active. The read takes one query, not one per row | the existing Warehouse detail read key, Warehouse scope | 200 | 401, 403, 404, 422, 429 | implemented (S7c2) |
| POST `/{T}/adjust` | Answers 409 `STOCK_WAREHOUSE_FROZEN` when an active opname holds the Warehouse. A stored replay still answers 200, because the replay check runs first (`flow.md` → S7c2 Entries) | `write` | 201 (first), 200 (replay) | adds 409 | implemented (S7c2) |
| POST `/fg/reject` | Answers 409 `STOCK_WAREHOUSE_FROZEN` in the same case. A stored replay still answers 200 | `fg:reject` | 201 (first), 200 (replay) | adds 409 | implemented (S7c2) |
| POST `/fg/reject/:slug/reverse` | Answers 409 `STOCK_WAREHOUSE_FROZEN` in the same case. The reversal changes qty, so the ledger refuses it | `fg:reverse-reject` | 201 (first), 200 (replay) | adds 409 | implemented (S7c2) |
| POST `/{T}/import/preview` | Answers 409 `STOCK_WAREHOUSE_FROZEN` when an active opname holds the Warehouse. No preview is stored. The check is advice; the worker repeats it | `write` | 200 | adds 409 | implemented (S7c2) |
| POST `/{T}/import/execute` | Answers 409 `STOCK_WAREHOUSE_FROZEN` before the status and the job are written | `write` | 202 | adds 409 | implemented (S7c2) |
| GET `/{T}/import/status/:import_id` | When the job stops by a freeze, `state` is `FAILED` and `failed_reason` is the fixed text of "Failed reason of a freeze" below. The `posted` count keeps the rows of the chunks that committed | `write` | 200 | unchanged | implemented (S7c2) |

The 409 body holds the code and the Indonesian message of the error envelope (`apps/api/docs/ERROR_HANDLING.md`). The message names the Warehouse and the opname number. The text matches the legacy freeze message (`lib/stock-ledger.ts:202`).

Failed reason of a freeze: "Gudang sedang stock opname. Baris yang sudah diposting tetap tersimpan." The text is fixed. It never shows the raw error (E04).

### Error cases (S7c2)

| Status | `code` | When | Status |
|---|---|---|---|
| 409 | `STOCK_WAREHOUSE_FROZEN` | An active opname of any `stock_domain` holds the Warehouse. The item ledger raises it for a write that changes qty or raises `reserved_qty`. The adjust, reject, reverse, and import services raise it before a write. A release-only reservation change passes. The S7c-only note of the S7a table no longer applies | implemented (S7c2) |
| 409 | `ITEM_HAS_ACTIVE_OPNAME` | Soft Trash of an item that has a line in an active `ITEM` opname. The message is proposed as "Item masih dipakai stock opname yang belum selesai". It follows `ITEM_HAS_ACTIVE_TRANSFER` (`apps/api/src/modules/application/item/shared/item-trash.shared.ts:39`). New code | implemented (S7c2) |
| 409 | `WAREHOUSE_STOCK_OPNAME_ACTIVE` | A type change of a Warehouse that has an active opname of either domain. The code is the existing code of the role change guard (`apps/api/src/modules/application/warehouse/warehouse.service.ts:107-115`). No new code | existing, extended to type change (S7c2) |
| 409 | `WAREHOUSE_REFERENCED` | Clean Trash of a Warehouse that has an opname header. The check runs before the delete. The foreign key stays as the backstop | existing, precheck added (S7c2) |
| 409 | `ITEM_HAS_STOCK` | Permanent delete of an item that has a line in any opname, of any status. The existing reason read gives the result (`apps/api/src/modules/application/item/shared/item-trash.shared.ts:134`) | existing, reason extended (S7c2) |

Clean Trash of items and the retention job skip such an item. They answer no error for it (`apps/api/src/modules/application/item/shared/item-trash.shared.ts:208`, `apps/api/src/modules/application/item/retention/item-retention.service.ts:20-26`).

### Contract (item-stock part, S7c2)

- `active_opname` on the Warehouse detail is additive. No client breaks.
- Three codes gain a new source: `STOCK_WAREHOUSE_FROZEN` for the import and the item writers, `WAREHOUSE_STOCK_OPNAME_ACTIVE` for the type change, and `WAREHOUSE_REFERENCED` for the precheck. `ITEM_HAS_ACTIVE_OPNAME` is new. All are additive.
- The `failed_reason` text is server text. It adds no wire field.

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-04 | S7c2 on item stock: `active_opname` on the Warehouse detail, the 409 `STOCK_WAREHOUSE_FROZEN` on the writers and the import, the frozen `failed_reason`, and the item Trash and Warehouse guards. Codes `ITEM_HAS_ACTIVE_OPNAME` (new) and the reused codes above | No. Additive fields and codes | plan pending (`feature-plan`) |

## S7e delta: condition documents, outlet return receipts, disposals, transfer conditions (implemented, [plan](../../../plans/2026-12-05-item-stock-s7e.md))

Decisions: ADR 0027. Requirements: README BR65–BR75, AC124–AC143. Base path `/api/app/warehouse/item-stock`. Every route has `validate(...)` and `requirePerm(...)` before its handler, the existing limiters (`warehouse-item-stock-read` 60/min, `warehouse-item-stock-write` 30/min, `warehouse-item-stock-reject-upload` 10/min, renamed `…-document-upload`), and writes the activity log on every non-replayed write (BR74).

### Keys (`packages/shared/src/rbac/permissions.ts`, group "Gudang — Stok Item")

| Key | Description (UI) | Level | Depends on |
|---|---|---|---|
| `warehouse:item-stock:fg:return` | "Pindah kondisi FG item: Good ke Return, Return ke Reject" | full | `…:fg:read` |
| `warehouse:item-stock:fg:outlet-return` | "Terima retur outlet ke Gudang Return" | manage | `…:fg:read` |
| `warehouse:item-stock:fg:dispose` | "Buat, ubah, dan batalkan pemusnahan Gudang Reject" | manage | `…:fg:read` |
| `warehouse:item-stock:fg:approve-dispose` | "Setujui pemusnahan Gudang Reject" | full | `…:fg:read` |
| `warehouse:item-stock:fg:reverse-reject` (existing) | changed: "Balik dokumen kondisi dan retur outlet FG item" | full | `…:fg:read` |

Each new key gets a line in `permission-dependencies.ts`, `permission-levels.ts`, and the web permission editor scopes. No grant migration (ADR 0027 D7).

### Endpoints

| Method and path | Permission | Body or query | Result | AC |
|---|---|---|---|---|
| GET `/fg/condition` | `fg:read` and any of (`fg:reject`, `fg:return`) | `search`, `move` (`GOOD_REJECT`, `GOOD_RETURN`, `RETURN_REJECT`), `page`, `take` (`zListTake`) | paged list; replaces GET `/fg/reject` | AC130 |
| POST `/fg/condition` | any of (`fg:reject`, `fg:return`); the service answers 403 when the move needs the other key (GOOD→REJECT: reject key; other moves: return key) | `item_id`, `location_slug`, `from_condition`, `to_condition`, `occurred_on`, `qty`, `reason`, `notes?`, `idempotency_key` | 201 document (200 on replay); replaces POST `/fg/reject` | AC124, AC127–AC129, AC140 |
| GET `/fg/condition/:slug` | as the list | – | document with `balances` of the two conditions of the move | AC130 |
| POST `/fg/condition/:slug/reverse` | `fg:reverse-reject` | `expected_version`, `reason`, `idempotency_key` | 201 reversal document | AC130, AC131 |
| POST `/fg/condition/:slug/attachments`, GET `…/attachments/:attachment_slug/download` | as the S7b reject routes, with the key of the move | multipart as S7b | as S7b | AC124 |
| GET `/fg/outlet-return` | `fg:read` and `fg:outlet-return` | `search` (number, outlet code or name, SKU), `page`, `take` | paged list | AC132 |
| GET `/fg/outlet-return/outlet-options` | `fg:outlet-return` | `location_slug` | live outlets supplied by the Warehouse: `slug`, `code`, `name`; at most 500, ordered by name (security review be F3) | AC132, AC133 |
| POST `/fg/outlet-return` | `fg:outlet-return` | `location_slug`, `outlet_slug`, `occurred_on`, `reason`, `notes?`, `lines[]` (`item_id`, `qty`; 1–100), `idempotency_key` | 201 document | AC132, AC133, AC140 |
| GET `/fg/outlet-return/:slug` | `fg:read` and `fg:outlet-return` | – | header, lines with RETURN before and after, attachments | AC132 |
| POST `/fg/outlet-return/:slug/reverse` | `fg:reverse-reject` | `expected_version`, `reason`, `idempotency_key` | 200 document, status `REVERSED` | AC130, AC131 |
| POST `/fg/outlet-return/:slug/attachments`, GET download | `fg:outlet-return` (upload); read keys (download) | multipart | as S7b | AC132 |
| GET `/fg/disposal` | `fg:read` and any of (`fg:dispose`, `fg:approve-dispose`) | `search`, `status`, `page`, `take` | paged list | AC134 |
| GET `/fg/disposal/item-options` | `fg:dispose` | `location_slug`, `search`, `take` ≤ 100 | FG items with REJECT `Sisa` > 0: `item_id`, `sku`, `name`, `reject_qty`, `reject_reserved_qty`, `reject_available_qty` | AC134, AC139 |
| POST `/fg/disposal` | `fg:dispose` | `location_slug`, `occurred_on`, `reason`, `notes?`, `lines[]` (`item_id`, `qty`; 1–100), `idempotency_key` | 201 document, status `WAITING_APPROVAL` | AC134, AC135, AC139 |
| PUT `/fg/disposal/:slug` | `fg:dispose` | `expected_version`, `occurred_on`, `reason`, `notes?`, `lines[]` | 200 document; reservation diff | AC135 |
| POST `/fg/disposal/:slug/cancel` | `fg:dispose` | `expected_version`, `reason` | 200 document, `CANCELLED` | AC135 |
| POST `/fg/disposal/:slug/approve` | `fg:approve-dispose` | `expected_version` | 200 document, `APPROVED` | AC134–AC136 |
| GET `/fg/disposal/:slug` | as the list | – | header, lines with REJECT on hand and Dipesan, attachments | AC134 |
| POST `/fg/disposal/:slug/attachments`, GET download | `fg:dispose` (upload, only while `WAITING_APPROVAL`); read keys (download) | multipart | as S7b | AC134, AC135 |

### Changed endpoints

| Endpoint | Change | AC |
|---|---|---|
| GET `/fg`, `/rm`, report CSV and print, GET `/api/app/warehouse/:slug/item-stock` | add per item, per balance, and in totals: `return_qty`, `reject_reserved_qty`, `reject_available_qty`, `return_reserved_qty`, `return_available_qty` (FG; RM rows carry 0); `total_qty` adds RETURN; filter `stock_condition` accepts `RETURN`; report labels "Gudang Reject Saldo", "Gudang Reject Dipesan", "Gudang Return Saldo", "Gudang Return Dipesan" | AC124, AC142 |
| Kartu Stok query | `stock_condition` accepts `RETURN` for FG items (new `ItemFGStockCondition`) | AC142 |
| POST, PUT `/api/app/warehouse/transfer` | line `stock_condition`: `GOOD` (default), `REJECT`, `RETURN`; REJECT and RETURN only on an FG document; HOLD refused | AC137, AC138 |
| GET `/api/app/warehouse/transfer/item-options` | query `stock_condition` (default GOOD); answers `qty`, `reserved_qty`, `available_qty` of that condition (the `good_*` fields stay for compatibility) | AC137 |
| GET `/api/app/warehouse/transfer/warehouse-options?purpose=destination` | adds Warehouses that supply the source; each row gets `route`: `SUPPLY` (destination ← source) or `REVERSE` (source ← destination). A `REVERSE` row only takes REJECT and RETURN | AC143 |
| Warehouse Clean Trash, item delete guards | count receipts, receipt lines, disposals, and disposal lines as stock history | – |
| Outlet Clean Trash | keeps an outlet that has a receipt | – |

### Request rules

- `qty`: FG whole number above 0 (`FGStockQuantity`); `occurred_on`: the S7b window (not after today in Asia/Jakarta, not before the first day of the month six months back).
- `from_condition` → `to_condition` must be one of the three moves; RETURN→GOOD answers 422 (validation), HOLD answers 422.
- Lines: unique `item_id` per receipt or disposal; a transfer document is unique by `item_id` and condition (a Good and a Reject line of one item may coexist, BR71); at most 100; the body limit is 16 KB for condition moves and 64 KB for documents with lines.
- `expected_version` is required on every write that changes the state or the lines of an existing document: reverse, disposal edit, cancel, and approve.
- Attachment uploads take no `expected_version` and do not bump `version`, as S7b (`reject.service.ts:397`: an upload changes no quantity and no document state). Each upload locks the document row `FOR UPDATE`, so it serializes with a reversal, an approval, or a cancel of the same document. A disposal upload is refused unless the status is `WAITING_APPROVAL` under that lock; a receipt or condition document upload is allowed in any status, as S7b.

### Error cases

| Case | Status, code |
|---|---|
| Quantity above Tersedia (GOOD) or Sisa (REJECT, RETURN) | 400 `STOCK_INSUFFICIENT` with `details[]` (existing) |
| Warehouse not live or not STANDARD | 400 `STOCK_LOCATION_INVALID` (existing) |
| Outlet not live, or not supplied by the Warehouse | 400 `STOCK_OUTLET_NOT_SUPPLIED` (`BadRequestError`, as the transfer route refusal) |
| Item not FG, trashed, or missing | 404 `STOCK_ITEM_NOT_FOUND` (existing); an RM item in a condition move or a REJECT/RETURN transfer line answers 400 `STOCK_CONDITION_INVALID` |
| Frozen Warehouse | 409 `STOCK_WAREHOUSE_FROZEN` (existing) |
| Version mismatch, already reversed, wrong status | 409 `STALE_VERSION`, 409 `STOCK_DOCUMENT_REVERSED`, 409 `DISPOSAL_STATUS` (as built, records task 2026-12-05) |
| A condition document without the movement of its from or to condition | 500 `STOCK_DOCUMENT_INTEGRITY` (data integrity guard, code review be r1 B2-F1) |
| An RM report that names `reject_reserved_qty`, `return_qty`, or `return_reserved_qty` | 400 (FG-only report keys, code review be r1 E-F1) |
| Disposal approve in an act-as session | 403 (`forbidActAs`, security review be F1) |
| Approval without an attachment | 400 `STOCK_DISPOSAL_ATTACHMENT_REQUIRED` |
| Move needs the other key | 403 |
| Transfer route outside BR71 | 400 `STOCK_TRANSFER_ROUTE_INVALID` (existing `routeInvalid`, `transfer.shared.ts:42`); for a REJECT/RETURN-only document the text is "Gudang tujuan tidak memiliki rute pasokan dengan gudang asal" |
| Replay with another body | 409 `IDEMPOTENCY_CONFLICT` (existing) |

### Contract (`packages/shared`)

- `enums.ts`: `StockCondition` adds `RETURN` (it mirrors Prisma for `check:parity`). `FGStockCondition` and `RMStockCondition` stay unchanged: the old FG and RM stock screens and the old stock condition schema read them (`apps/web/src/features/inventory/{fg,rm}/stock/`, `packages/shared/src/inventory/stock-condition/stock-condition.schema.ts:112-125`, `apps/web/src/test/inventory/stock-condition/stock-contract.test.ts:61-63`). New `ItemFGStockCondition` = GOOD, REJECT, RETURN for item stock FG filters, the Kartu Stok, and transfer lines. New `ItemStockOutletReturnStatus`, `ItemStockDisposalStatus`.
- `warehouse/item-stock/condition/` replaces `reject/` (schemas renamed `…ItemStockCondition…`); new `warehouse/item-stock/outlet-return/` and `warehouse/item-stock/disposal/`.
- `warehouse/transfer/transfer.schema.ts`: `StockTransferItemConditionSchema` = GOOD, REJECT, RETURN; `STOCK_TRANSFER_CONDITIONS` adds RETURN; item options query and response; destination option `route`.
- Additive for every read; breaking for the reject write and read paths (web only, same branch).

## S7f delta: outlet item stock and outlet transfers (implemented, [plan](../../../plans/2026-12-05-item-stock-s7f-outlet.md))

Decisions: ADR 0028. Requirements: README BR76–BR87, AC144–AC163. Base path `/api/app/warehouse/item-stock/outlet` (backend in `warehouse/item-stock/outlet/`, design Q1). Every route has `validate(...)` and `requirePerm(...)` before its handler, the item stock limiters, and the activity log on every non-replayed write (BR85).

### Keys (`packages/shared/src/rbac/permissions.ts`, group "Outlet — Stok Item")

| Key | Description (UI) | Level | Depends on |
|---|---|---|---|
| `outlet:item-stock:read` | "Lihat stok item FG di outlet" | view | – |
| `outlet:item-stock:write` | "Adjust stok item FG di outlet" | manage | `outlet:item-stock:read` |
| `outlet:item-stock:return` | "Pindah Good ke Return di outlet dan balik dokumennya" | full | `outlet:item-stock:read` |
| `outlet:item-stock:transfer` | "Buat dan kirim retur outlet, terima kiriman di outlet" | manage | `outlet:item-stock:read` |

### Endpoints

| Method and path | Permission | Body or query | Result | AC |
|---|---|---|---|---|
| GET `/outlet` | `outlet:item-stock:read` | `search`, `outlet` (slug), `page`, `take` (`zListTake`) | paged rows: `outlet {slug, code, name}`, `item {id, sku, name}`, `good_qty`, `return_qty`, `return_reserved_qty`, `return_available_qty`, `total_qty` | AC144, AC159 |
| GET `/outlet/report` | read | the list query plus `format` (`csv`, `print`) | the S7a report pattern, cap 50,000 (BR36) | AC159 |
| GET `/outlet/options` | read | `search`, `take` ≤ 500 | live outlets: `slug`, `code`, `name` | AC159 |
| GET `/outlet/:itemId/card` | read | `outlet` (slug), the Kartu Stok range and `stock_condition` (GOOD, RETURN) | the Kartu Stok shape of `item-stock-live/api.md`, location = outlet | AC147, AC156 |
| POST `/outlet/adjust` | `outlet:item-stock:write` | `item_id`, `outlet_slug`, `qty` (signed whole number, not 0), `reason`, `idempotency_key` (no `notes`, as the Gudang adjust; ARC fix 1, 2026-12-06) | 201 movement summary (200 on replay) | AC156, AC157 |
| POST `/outlet/condition` | `outlet:item-stock:return` | `item_id`, `outlet_slug`, `occurred_on`, `qty`, `reason`, `notes?`, `idempotency_key` | 201 document (GOOD→RETURN) | AC153, AC154 |
| GET `/outlet/condition/:slug` | read | – | document with GOOD and RETURN before and after | AC153 |
| POST `/outlet/condition/:slug/reverse` | `outlet:item-stock:return` | `expected_version`, `reason`, `idempotency_key` | 201 reversal document | AC155 |

### Changed endpoints

| Endpoint | Change | AC |
|---|---|---|
| GET `/api/app/warehouse/transfer` | permission: any of (`warehouse:transfer:read`, `outlet:item-stock:read`); query `outlet` (slug), `direction` (`SHIPMENT`, `RETURN`), and `has_outlet_end` (true: only transfers with an outlet end; false: only Gudang-to-Gudang transfers; ARC fix 2, 2026-12-06); an actor with only the outlet key sees only transfers with an outlet end | AC147, AC150 |
| GET `/api/app/warehouse/transfer/:slug` | any transfer key or `outlet:item-stock:read`; the outlet-only actor sees only a transfer with an outlet end (404 otherwise) | AC147 |
| POST, PUT `/api/app/warehouse/transfer`, POST `/:slug/cancel`, `/:slug/reservation-reductions`, `/:slug/send` | any of (the S7c1 key of the step, `outlet:item-stock:transfer`); the service allows the outlet key only on a Retur (outlet source) and refuses the S7c1 key without the scope of the Warehouse end (ADR 0028 D6) | AC149, AC151, AC160, AC161 |
| POST `/api/app/warehouse/transfer/:slug/outlet-receipt` (new) | `outlet:item-stock:transfer` | `expected_version`, `lines[]` (`item_id`, `received_qty`), `idempotency_key` | one-step receipt of a Kiriman at the outlet (BR77) | AC147 |
| POST `/:slug/resolutions/:id/confirm` | any of (`warehouse:transfer:send`, `outlet:item-stock:transfer`); the outlet key only when the source is an outlet | AC150 |
| Create and edit body | the source is `source_warehouse_slug` or `source_outlet_slug`; the destination is `destination_warehouse_slug` or `destination_outlet_slug`; exactly one of each (schema refine) | AC146, AC149 |
| Transfer responses | `source` and `destination` become `{ kind: "WAREHOUSE" \| "OUTLET", slug, name }`; the old `source_warehouse` and `destination_warehouse` stay non-null and carry the outlet `{slug, name}` for an outlet end, so the response stays additive (ARC, 2026-12-06, T12: the shared response keeps them non-null). Clients read the kind from `source` and `destination` and never link an outlet end as a Gudang | AC147 |
| GET `/transfer/warehouse-options?purpose=destination` | adds outlet rows supplied by the source with `route: "OUTLET"` | AC146, AC148 |
| GET `/transfer/outlet-warehouse-options` (new) | `outlet:item-stock:transfer`; `outlet_slug` | Warehouses that supply the outlet | AC149, AC152 |
| GET `/transfer/outlet-item-options` (new; changed at the contract lock, 2026-12-06: `source_warehouse_slug` of `/item-options` stays required, so the outlet source gets its own additive query) | `outlet:item-stock:transfer`; `source_outlet_slug`, `search`, `take` ≤ 100 | FG items with RETURN Sisa > 0 at the outlet: `item_id`, `sku`, `name`, `qty`, `reserved_qty`, `available_qty` | AC149 |
| POST `/api/app/warehouse/item-stock/fg/outlet-return` | 409 `STOCK_OUTLET_RETURN_RETIRED` (BR83); reads and reverse unchanged | AC158 |
| Outlet DELETE (soft delete) | 409 `OUTLET_ITEM_STOCK_EXISTS` (A34) | – |

### Error cases

| Case | Status, code |
|---|---|
| Outlet not live | 400 `STOCK_LOCATION_INVALID` (existing) |
| Warehouse does not supply the outlet | 400 `STOCK_TRANSFER_ROUTE_INVALID` (existing) with the text "Gudang ini tidak memasok outlet terpilih" |
| Wrong line condition for the direction, an RM item, outlet to outlet | 400 `STOCK_CONDITION_INVALID` or `STOCK_TRANSFER_ROUTE_INVALID` |
| Result below 0, quantity above Sisa | 400 `STOCK_INSUFFICIENT` (existing) |
| Outlet key on a Warehouse step, or Warehouse key without scope | 403 |
| Frozen Warehouse end | 409 `STOCK_WAREHOUSE_FROZEN` (existing) |
| Version, replay | 409 `STALE_VERSION`, `IDEMPOTENCY_CONFLICT` (existing) |

### Contract (`packages/shared`)

- `enums.ts`: `StockTransferLocationKind` (`WAREHOUSE`, `OUTLET`), `StockTransferOutletDirection` (`SHIPMENT`, `RETURN`).
- `warehouse/item-stock/outlet/` (new): list, report, options, card query, adjust, condition, reverse schemas.
- `warehouse/transfer/transfer.schema.ts`: the source and destination fields, the location reference, the list query, the outlet receipt request, the outlet item options query, and the destination option row with `route: OUTLET` (`ResponseStockTransferDestinationOptionSchema`; the existing warehouse option route enum stays unchanged, as built at the lock `93dad1b12`). The create body keeps `RequestStockTransferSchema` unrefined; `validateStockTransferEnds` is the refine (L397).
- `rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts`: the four keys.
- Additive for reads; the transfer create body gains optional fields with a refine (the web is the only consumer).

## S7g delta: daily sales import per outlet (implemented, [plan](../../../plans/2026-12-06-item-stock-s7g-outlet-sales.md))

Requirements: README BR88–BR96, AC164–AC176. Base path `/api/app/warehouse/item-stock/outlet/sales-import` (backend in `warehouse/item-stock/outlet-sales/`, a new feature folder beside `outlet/` and `import/`). Every route has `validate(...)` and `requirePerm(...)` before its handler. Preview, execute, and cancel write the activity log. Rate limits as S7d (BR47): template 30 per minute; preview, execute, and cancel 10 per minute in one budget; status and preview reload under the S7d read limit.

### Keys (`packages/shared/src/rbac/permissions.ts`, group "Outlet — Stok Item")

| Key | Description (UI) | Level | Depends on |
|---|---|---|---|
| `outlet:item-stock:sales-import` | "Impor penjualan harian outlet dan batalkan impornya" | manage | `outlet:item-stock:read` |

No grant migration: no role gets the key by default (ADR 0028 D8 pattern).

### Endpoints

| Method and path | Permission | Body or query | Result | AC |
|---|---|---|---|---|
| GET `/template` | `outlet:item-stock:sales-import` | – | `text/csv`, the header `OUTLET,SKU,QTY`, no rows (A38) | AC165 |
| POST `/preview` | import key | multipart: `sales_date` (`zDate`, not after today in Asia/Jakarta), `file` (CSV, ADR 0024 rules, 5 MiB checked before parsing, 10,000 data rows) | 200 preview (Response shapes) | AC165, AC166, AC168, AC170 |
| GET `/preview/:import_id` | import key | `import_id` UUID | 200 the same preview, owner only (404 otherwise) | AC174 |
| POST `/execute` | import key | `{ import_id }` (strict) | 202 `{ import_id, state }`; a repeat answers 202 with the current state (L358). 400 `SALES_IMPORT_HAS_ERRORS` when the preview has an error row; 400 `SALES_IMPORT_EMPTY` when it has 0 valid rows (A43) | AC164, AC169, AC171 |
| GET `/status/:import_id` | import key | `import_id` UUID | 200 `state` (`QUEUED`, `RUNNING`, `DONE`, `FAILED`), `failed_reason`, `failed_rows[]` (`row_number`, `outlet_code`, `sku`, `message`), `slug` when `DONE`; owner only | AC164, AC169 |
| GET `/` | `outlet:item-stock:read` | `sales_date_from`, `sales_date_to` (`zDate`), `outlet` (slug), `status` (`POSTED`, `CANCELLED`), `page`, `take` (`zListTake`) | paged rows: `slug`, `document_number`, `sales_date`, `status`, `outlet_count`, `line_count`, `sales_qty`, `customer_return_qty`, `created_by`, `posted_at` | AC176 |
| GET `/:slug` | read | – | the list row plus `version`, `original_filename`, `cancelled_by`, `cancelled_at`, `cancel_reason`, `outlets[]` (`slug`, `code`, `name`, `sales_qty`, `customer_return_qty`) | AC172, AC176 |
| GET `/:slug/lines` | read | `search` (SKU or name), `outlet` (slug), `page`, `take` | paged lines: `outlet {slug, code, name}`, `item {id, sku, name}`, `qty` (signed), `kind` (`SALE`, `CUSTOMER_RETURN`) | AC176 |
| POST `/:slug/cancel` | import key | `reason` (required, trimmed, 1–500), `expected_version`, `idempotency_key` | 200 the import, status `CANCELLED` (200 on replay) | AC172, AC173 |

### Changed endpoints

| Endpoint | Change | AC |
|---|---|---|
| GET `/api/app/warehouse/item-stock/outlet/:itemId/card` | each row adds `sales_import` (`slug`, `document_number`, `sales_date`) or null; additive | AC164, AC167 |

### Response shapes

- Preview: `import_id`, `sales_date`, `counts` (`valid`, `skipped`, `error`), `outlets[]` (`slug`, `code`, `name`, `sales_qty`, `customer_return_qty`, valid rows only), `rows[]` (`row_number`, `outlet_code`, `sku`, `qty` (number or null), `kind` (`SALE`, `CUSTOMER_RETURN`, or null), `good_qty` (GOOD on hand at the outlet for a SALE row, else null), `result` (`VALID`, `SKIPPED`, `ERROR`), `message`). `rows[]` holds every data row in file order.
- A row error never stops the preview; the preview stores every row, and execute refuses a preview with `counts.error > 0`.

### Error cases

| Case | Status, code |
|---|---|
| `sales_date` after today | 400 `STOCK_DATE_INVALID` (existing code of BR15) |
| File rules (size, rows, header, delimiter, `.xlsx`) | the S7d codes (413, 400 `IMPORT_*`, `XLSX_NOT_SUPPORTED`) |
| Execute of a preview with errors | 400 `SALES_IMPORT_HAS_ERRORS` |
| Execute of a preview with 0 valid rows | 400 `SALES_IMPORT_EMPTY` (A43) |
| Foreign or expired `import_id` | 404 |
| Execute fails at the worker | status `FAILED` with `failed_reason` `STOCK_INSUFFICIENT`, `SALES_IMPORT_DUPLICATE`, `STOCK_LOCATION_INVALID`, `ITEM_INVALID`, `IMPORT_PREVIEW_EXPIRED`, or `IMPORT_FAILED` (as built: a code; the web maps each code to an Indonesian text); nothing posts |
| Cancel of a cancelled import | 409 `SALES_IMPORT_CANCELLED` |
| Cancel with an old version, replay with another body | 409 `STALE_VERSION`, `IDEMPOTENCY_CONFLICT` (existing) |
| Cancel above RETURN Sisa | 400 `STOCK_INSUFFICIENT` (existing) |
| Empty reason | 422 |

### Contract (`packages/shared`)

- `enums.ts`: `ItemStockSalesImportStatus` (`POSTED`, `CANCELLED`), `ItemStockSalesImportLineKind` (`SALE`, `CUSTOMER_RETURN`), `ItemStockSalesImportState` (`QUEUED`, `RUNNING`, `DONE`, `FAILED`).
- `warehouse/item-stock/outlet-sales/` (new): preview form fields, preview, execute, status, list query and row, detail, lines query and row, cancel request.
- `warehouse/item-stock/outlet/`: the card row gains `sales_import` (additive).
- `rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts`: the key.

## Paths after the stock module refactor (2026-12-08, planned)

Plan: [2026-12-08-stock-module-refactor](../../../plans/2026-12-08-stock-module-refactor.md) (BR1–BR3, BR11, BR16, BR19, AC1–AC10, AB1–AB7). The module moves from `warehouse/item-stock` to `warehouse/stock`. Nothing else in the contract changes.

| Before | After | Key (unchanged) |
|---|---|---|
| `/api/app/warehouse/item-stock/{fg,rm}` (list, summary, locations, adjust, report, `/:itemId/card`) | `/api/app/warehouse/stock/{fg,rm}/...` | `warehouse:item-stock:{fg,rm}:*` |
| `/api/app/warehouse/item-stock/fg/condition`, `/fg/disposal`, `/fg/outlet-return`, `/{fg,rm}/import/*` | `/api/app/warehouse/stock/fg/condition`, `.../fg/disposal`, `.../fg/outlet-return`, `.../{fg,rm}/import/*` | the same keys |
| `/api/app/warehouse/item-stock/outlet/*`, `/outlet/sales-import/*` | `/api/app/warehouse/stock/outlet/*`, `.../outlet/sales-import/*` | `outlet:item-stock:*` |
| `GET /api/app/warehouse/:slug/item-stock` (Detail Gudang tab) | `GET /api/app/warehouse/:slug/stock` | `warehouse:stock:read` + Warehouse scope |
| `GET /api/app/warehouse/:slug/stock` (old tab, removed) | answered by the new tab | – |

- Mount: `warehouse.route.ts` mounts the module at `/stock` before the `/:slug` routes (Hono runs handlers in registration order). The tab route `/:slug/stock` registers once. `RESERVED_WAREHOUSE_SLUGS` holds `stock` and keeps `item-stock` (BR16). The development database has no Warehouse with either slug (orchestrator check, 2026-12-08). The check on a production clone is a Rollout note for the user.
- Old paths: `/api/app/warehouse/item-stock/...` and `GET /api/app/warehouse/:slug/item-stock` answer 404 `NOT_FOUND`. No alias, no redirect (user, Q1).
- Stored identifiers do not change (BR12): the queue names `ITEM_STOCK_IMPORT` and `ITEM_STOCK_SALES_IMPORT`, the Redis key prefixes `item-stock-import:*`, the rate-limit namespaces `warehouse-item-stock-*`, the hash namespace `item-stock-outlet-return-attachment`, and the S3 key prefix `item-stock/outlet-return`.
- Clients: the web app is the only client. The integration API (`/api/integration/v1`) has no such path, and no client outside this repository calls these paths (user, Q4). The Postman collection of this repository shows the new paths.
- Backend files (design): the content of `item-stock/stock/` moves to the module root (`stock.service.ts`, `stock.controller.ts`, `stock.schema.ts`, `stock-read.shared.ts`, `stock-report.shared.ts`, `stock-write.shared.ts`). The former `stock/stock.route.ts` becomes `stock-list.route.ts`. The former `item-stock.route.ts` becomes the module aggregator `stock.route.ts`. `shared/document-attachment.shared.ts` becomes `stock-document-attachment.service.ts` and `shared/document-date.shared.ts` becomes `stock-document-date.utils.ts`, both at the module root.
