# QC Incoming — arrival document and forecast Open PO — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/purchase/tracking/`,
`packages/shared/src/qc/incoming/`, `packages/shared/src/forecast/discontinue/`) and the route
files. This file lists only the endpoints that this change touches. Error envelope and codes:
`apps/api/docs/ERROR_HANDLING.md`. The base contracts stay in
[arrival-sj-document/api.md](../arrival-sj-document/api.md) and
[receipt-flow/api.md](../../purchase/receipt-flow/api.md).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` | `Tandai Tiba`. New file rule (BR1); optional SJ number and date (BR2). Consumer: `Tandai Tiba` sheet | unchanged: `purchase:tracking:read` + `purchase:tracking:write` (route); `qc:incoming:create` + PO category receive key (service) | 201, 200 on a replay | 400, 401, 403, 404, 409, 413, 422 | implemented (changed) |
| POST | `/api/app/qc/incoming/:slug/receive` | `Terima Fisik` with the SJ number, the SJ date, and new SJ files in one multipart request (BR3, BR4). Consumer: `Terima Fisik` dialog | unchanged: `qc:incoming:receive` (route) + PO category receive key (service) | 201, 200 on a replay | 400, 401, 403, 404, 409, 413, 422 | implemented (changed: JSON → multipart) |
| DELETE | `/api/app/qc/attachment/:owner_type/:owner_slug/:attachment_slug` | New guard for owner `INCOMING` (BR5). Consumer: `Hapus Lampiran` dialog | unchanged: `qc:incoming:create` | 200 | 400, 401, 403, 404, 409 | implemented (changed) |
| GET | `/api/app/qc/incoming`, `/api/app/qc/incoming/:slug` | `sj_number` and `sj_date` become nullable (BR2). Consumers: QC Incoming list, detail, PO QC coverage | `qc:incoming:read` | 200 | 401, 403, 404 | implemented (changed) |
| POST | `/api/app/qc/incoming` | Message text only (BR10) | `qc:incoming:create` | – | 409 `ARRIVAL_VIA_TRACKING` | implemented (text) |
| GET | `/api/app/forecast/rm` and the RM detail and report reads | `open_po_quantity` and `open_po_monthly` hold the forecast Open PO (BR6). No shape change | `forecast:rm:read` | 200 | unchanged | implemented (values) |
| GET | `/api/app/forecast/discontinue/materials` | New row field `in_qc`; `recommendation` subtracts it (BR8) | `forecast:rm:read` | 200 | unchanged | implemented (additive) |
| GET | `/api/app/forecast/discontinue/fg/:fg_slug/loss` | New row field `in_qc`; `need_to_buy` subtracts it and `remaining` adds it (BR8, A3) | `forecast:rm:read` | 200 | unchanged | implemented (additive) |
| POST | `/api/app/forecast/discontinue/materials/report/csv` | New report column key `in_qc` ("Di QC") | `forecast:rm:read` | 200 | unchanged | implemented (additive) |
| Several | `purchase/tracking` writes | Message texts only (BR10) | unchanged | – | unchanged codes | implemented (text) |

## Arrival request (multipart, changed)

The parts and limits of arrival-sj-document stay, with these changes:

- Part `payload`: `sj_number` and `sj_date` are optional. An empty or missing value stores NULL.
  `sj_number`, when present, is trimmed, 1–100 characters.
- Parts `sj_files`: 0 to 5 files of type `SURAT_JALAN`.
- Parts `packing_list_files`: 0 to 5 files of type `PACKING_LIST`.
- `sj_files` and `packing_list_files` together hold 1 to 5 files. Zero files answer 400
  `QC_ARRIVAL_DOCUMENT_REQUIRED` with `details` path `["documents"]` (BR1, AC3). A part with another
  name (for example a `Lainnya` file) answers 422 `VALIDATION_ERROR`, as today (AC4).
- The server sets the title: `Surat Jalan <sj_number>` or `Packing List <sj_number>`; without an
  SJ number, `<type> <incoming_number>`.
- The new `QCIncoming` keeps `sj_document_required = true`. The changed trigger of [data.md](data.md)
  reads it.
- The order of work, the Redis lock, the replay, and the object cleanup stay as in
  arrival-sj-document.

## Receive request (multipart, new encoding)

Since 2026-12-17 this request needs a Packing List file, and the SJ fields and file are optional. Read
[final-decision api.md](../final-decision/api.md) → Packing List at Terima Fisik for the present rule. `QC_SJ_DOCUMENT_REQUIRED` is no longer an answer of the receive.

- Part `payload`: one JSON text, at most 128 KiB (final-decision BR22). It holds the present receive fields
  (`expected_version`, `expected_po_version`, `idempotency_key`, `received_on`, `notes`, `items`)
  plus `sj_number` (required, trimmed, 1–100 characters) and `sj_date` (required, business date).
  An invalid field answers 422 (AC9).
- Parts `sj_files`: 0 to 5 files of type `SURAT_JALAN`. Each file is at most 50 MB; the files of one
  request are at most 100 MB in total. A part with another name answers 422.
- After the request, the incoming has at least one active `SURAT_JALAN` file: the stored files plus
  the new ones. Otherwise the request answers 400 `QC_SJ_DOCUMENT_REQUIRED` with `details` path
  `["sj_files"]` (BR3, AC8). The check runs in the transaction, under the incoming row lock.
- `received_on` before `sj_date` answers 400 `STOCK_DATE_INVALID` with the present message, now
  checked against the SJ date of the request (AC10).
- A JSON body answers 400 `VALIDATION_ERROR` (old client). An open tab with the old bundle must reload.
- The route sets `bodyLimit` to 100 MiB plus 1 MiB before the body is parsed (S06, S22); over the limit
  answers 413 and stores nothing.
- The request hash of the idempotency key covers the payload and the SHA-256 of each file (S11).
- Order of work (as the arrival, arrival-sj-document api.md):
  1. Check the file counts and sizes.
  2. Check the route key and, in the service, the PO category receive grant before any file is read.
  3. Read and hash the files.
  4. Look for a replay of the key; an identical replay returns the first result and stores nothing.
  5. Store the new files in object storage.
  6. Run the transaction: lock the incoming, check status `AWAITING_RECEIPT`, `expected_version`, and
     `expected_po_version`; write `sj_number`, `sj_date`, and `sj_document_required = true`; insert the
     attachment rows (type `SURAT_JALAN`, uploader = the actor, title `Surat Jalan <sj_number>`); check
     BR3; then run the present receive (receipt, lots, HOLD posting, status `QUANTITY_CHECK`).
  7. On any refusal after step 5, delete the stored objects (best effort, warning log, as today).
- The response shape does not change. The incoming in the response holds the SJ data and the files.
- The audit event of the receive adds `sj_number`, `sj_date`, and the new attachment slugs with their
  type (AB1, S02).

## Response changes

- `ResponseQCIncomingSchema.sj_number`: `string | null`. `sj_date`: business date or `null`. Null only
  while the status is `AWAITING_RECEIPT` or `CANCELLED` (DB CHECK of [data.md](data.md)).
- `QCLotReferenceSchema.sj_number` and the handover print references stay non-null: a lot exists only
  after the receive, and the DB CHECK keeps the SJ data from that point.
- Discontinue material row and loss row: new field `in_qc` (number, ≥ 0).
- `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS`: new key `in_qc` after `stock`.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `QC_ARRIVAL_DOCUMENT_REQUIRED` | The arrival request has no `sj_files` and no `packing_list_files` part. `details` path `["documents"]` | implemented (new) |
| 400 | `QC_ARRIVAL_DOCUMENT_REQUIRED` | A delete would leave an `AWAITING_RECEIPT` arrival without an active Surat Jalan or Packing List file | implemented (replaces the SJ-only guard) |
| 400 | `QC_SJ_DOCUMENT_REQUIRED` | The receive would leave the incoming without an active Surat Jalan file. `details` path `["sj_files"]` | removed; final-decision BR24 answers `QC_PACKING_LIST_REQUIRED` |
| 400 | `STOCK_DATE_INVALID` | The receive date is before the SJ date of the request | implemented (source of `sj_date` changes) |
| 400 | `VALIDATION_ERROR` | The receive request is not multipart, or its `payload` part is missing or not JSON | implemented |
| 422 | `VALIDATION_ERROR` | The receive `payload` lacks `sj_number` or `sj_date`, has an invalid field, an unknown part, or is over 128 KiB | implemented |
| 409 | `QC_ATTACHMENT_LOCKED` | A delete after the receive | implemented |
| 413 | `DOCUMENT_FILE_TOO_LARGE` | A file over 50 MB, or the files of one request over 100 MB | implemented (now also on receive) |
| 400 | existing file codes | Content not PDF, JPEG, PNG, or WebP; `details` path names the part and the index | implemented (now also on receive) |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-10 | Arrival: `sj_number` and `sj_date` optional; `sj_files` 0–5 and `packing_list_files` 0–5, together 1–5 | request: looser, no consumer breaks. Web form updated in the same change | `docs/plans/2026-12-10-po-arrival-document-open-po.md` |
| 2026-12-10 | Receive: JSON → multipart with `payload` and `sj_files`; `sj_number` and `sj_date` required | yes — one consumer (`incoming-receive-dialog.tsx`), updated in the same change. The integration API has no receive endpoint | same |
| 2026-12-17 | Receive: `packing_list_files` 0–5 and one active Packing List file required; `sj_number`, `sj_date`, and the SJ file optional | yes — one consumer (`incoming-receive-dialog.tsx`), updated in the same change | `docs/plans/2026-12-17-qc-final-decision.md` |
| 2026-12-10 | QC Incoming response: `sj_number`, `sj_date` nullable | yes — consumers `incoming-list-table.tsx`, `incoming-detail.tsx`, `po-qc-coverage.tsx`, updated in the same change. Integration API: no QC Incoming read | same |
| 2026-12-10 | Discontinue: `in_qc` on material and loss rows, report key `in_qc` | no — additive | same |
| 2026-12-10 | Forecast RM `open_po_quantity`, `open_po_monthly`: value excludes the received but not counted quantity | no shape change; value change, announced to planners | same |
| 2026-12-10 | Visible messages and permission labels say "PO Tracking" | no — text only; error codes stay | same |

## Part B — destination warehouse

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/purchase/tracking/destination-warehouses` | Destinations for `Tandai Tiba`: active STANDARD warehouses with `{ slug, name, kind }`, `kind` RM (type RAW_MATERIAL) or FG (type FINISH_GOODS). Replaces `GET /purchase/tracking/qc-warehouses` (removed: no consumer left). Consumer: `Tandai Tiba` | `purchase:tracking:write` + `qc:incoming:create` (as the removed lookup) | 200 | 401, 403 | implemented |
| GET | `/api/app/qc/incoming/destination-warehouses` | The same destination list for the `Terima Fisik` dialog (BR14) and the `Keputusan Akhir` dialog (final-decision BR26); response `ResponsePurchaseTrackingDestinationWarehouseListSchema`. Added after fe security finding FS01-B1: the warehouse role holds `qc:incoming:receive` only. Consumer: `Terima Fisik` | `qc:incoming:receive` or `qc:incoming:decide` | 200 | 401, 403 | implemented |
| POST | `.../shipments/:shipmentSlug/arrival` | Payload: `qc_warehouse_slug` removed; `destination_warehouse_slug` required (kind RM); `items` optional array `{ po_item_slug, destination_warehouse_slug }` overriding the destination of a Kertas Tester item (kind FG, the paired FG must be active) | as today | 201, 200 replay | 400, 401, 403, 404, 409, 413, 422 (`WAREHOUSE_STOCK_ROLE_INVALID`, `QC_DESTINATION_NOT_ALLOWED` on `items.N.destination_warehouse_slug`) | implemented |
| POST | `/api/app/qc/incoming/:slug/receive` | Payload: `items[].destination_warehouse_slug` optional per row (QC change, BR14). New-flow incoming: posts GOOD on the destination (BR15). The request hash covers the normalized per-item destinations (S11) | as today | 201, 200 replay | + 409 idempotency conflict (same key, other destination), 409 `STOCK_WAREHOUSE_FROZEN` from the ledger | implemented |
| POST | `/api/app/qc/incoming/:slug/counts`, `/decisions`, `/corrections`; `/api/app/qc/issue` | New-flow lots post on their destination: count delta GOOD, REJECT moves GOOD → REJECT, a receive correction removes GOOD, a goods issue takes GOOD (A4). Shortage → 400 `STOCK_INSUFFICIENT` (BR19, existing ledger code) | as today | as today | + 400 `STOCK_INSUFFICIENT` | implemented |
| POST | `/api/app/qc/handover` | A new-flow lot is refused as a source: 422 `HANDOVER_SOURCE_DIRECT` | as today | as today | + 422 | implemented |
| GET | `/api/app/qc/incoming/:slug`, list; PO and Tracking reads | Additive: `coverage_rule` may be `DIRECT`; each incoming item and lot carries `destination_warehouse` `{ slug, name, kind }` (nullable for old rows) | as today | 200 | as today | implemented |

Contract changes (part B):

| Date | Change | Breaking (H06) |
|---|---|---|
| 2026-12-10 | Arrival: `qc_warehouse_slug` → `destination_warehouse_slug` + `items[]` overrides | yes — one consumer (`tracking-arrival-sheet.tsx`), updated in the same change; Postman updated |
| 2026-12-10 | Lookup `qc-warehouses` replaced by `destination-warehouses` | yes — one consumer, same change |
| 2026-12-10 | Receive payload `items[].destination_warehouse_slug` optional | no — additive |
| 2026-12-10 | Enum `QCIncomingCoverageRule` adds `DIRECT`; destinations on items and lots in responses | additive for readers; web narrowings updated |
