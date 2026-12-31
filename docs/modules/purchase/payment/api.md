# Purchase — Purchase Payment (slice PU5) — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/purchase/payment/`, new) and the
route file `apps/api/src/modules/application/purchase/payment/payment.route.ts` (new), mounted in
`apps/api/src/modules/application/purchase/purchase.route.ts:7-10` as `.route("/payment", paymentRoute)`. This file
lists endpoints, permissions, and error cases. It does not copy Zod fields. Error envelope and codes:
`apps/api/docs/ERROR_HANDLING.md`.

Status of every item: implemented. Each endpoint comes from an `Elements` row of [ui.md](ui.md) (Consumer
rule).

## Endpoints

Base path `/api/app/purchase/payment`. Every read runs `authenticate`, `requireActive`,
`requirePerm(PERMISSIONS.purchase.paymentRead)`, and `requireAnyPerm(...PURCHASE_ORDER_READ_PERMISSIONS)` (the three
category read keys), then `validate("query", <schema>, 400)` as PO Tracking (`tracking.route.ts:63`). The service
limits every read to the categories whose read key the token holds; a system position reads all (S05, BR17).

| Method | Path | Purpose (consumer) | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/summary` | Six cards over the filtered PO set (cards) | `purchase:payment:read` + any category read | 200 | 401, 403, 400 query | implemented |
| GET | `/terms` | Term rows, infinite (tabs `Termin` and `Monitoring Invoice`) | same | 200 | 401, 403, 400 query or list window | implemented |
| GET | `/payments` | Payment rows, infinite (tab `Riwayat Pembayaran`) | same | 200 | 401, 403, 400 query or list window | implemented |
| GET | `/forecast` | Forecast of one month (tab `Forecast`) | same | 200 | 401, 403, 400 query (month format, month before the current month) | implemented |
| GET | `/suppliers` | Supplier options of listed PO, server search (filter `Supplier`) | same | 200 | 401, 403, 400 query | implemented |

Writes stay on the resources that own the invariants (D12–D14, S10, S11):

| Method | Path | Owner | Change in PU5 | Status |
|---|---|---|---|---|
| POST | `/api/app/purchase/po/:slug/payments` | `purchase/po/payment-term/` (termin-tracking) | none; the page opens the existing dialog (BR18) | implemented |
| GET | `/api/app/purchase/po/:slug` | `purchase/po/` | none; the page loads it before it opens `Catat Pembayaran` | implemented |
| POST | `/api/app/purchase/po/:slug/payment-terms/:term_slug/documents` (multipart) | `purchase/po/term-document/` | request adds `idempotency_key` (required, D1), `invoice_number`, and `invoice_date` (BR11); replay rules below | changed, implemented |
| GET | `/api/app/me/notifications` | `me/notification/` | response adds the optional field `payment_term_reminder`; reminder rows need `purchase:payment:read` (delta in [notification/api.md](../../notification/api.md)) | changed, implemented |

The PO payment and document routes keep their permissions: `purchase:po:<category>:pay` (BR19) and
`requireAnyPerm(<category>:document keys)` with the category check in the service (`term-document.route.ts:24-29`,
`term-document.service.ts:46`, `:63`).

## Shared filters (all five reads except where noted)

| Param | Values | Default | Note |
|---|---|---|---|
| `search` | string, trim, 0–100 characters | none | PO number or supplier name, case-insensitive contains (`ILIKE` with escaped `%` and `_`) |
| `category` | `FRAGRANCE`, `IMPORT`, `LOCAL` | all readable | a category the token cannot read gives an empty result, not 403 (AB1) |
| `supplier_slug` | string 1–255 | none | not on `/suppliers` |
| `currency` | `SupplierCurrency` | none | PO currency |
| `set` | `open`, `all` | `open` | BR22; not on `/forecast` (unpaid terms only) and not on `/suppliers` |

Month filters (planned, [plan](../../../plans/2026-12-31-purchase-payment-month-filter.md)), optional, `YYYY-MM`, year 2000–2100 (as `po_year`), else 400:

| Param | Reads | Effect |
|---|---|---|
| `due_month` | `/summary`, `/terms` | keeps the terms with `due_date` in that month; a PO without terms is out (BR25, BR27). With `due_from` or `due_to`, both conditions apply |
| `paid_month` | `/payments` | keeps the payments with `paid_on` in that month (BR28) |

`/forecast` and `/suppliers` take neither; the strict query answers 400.

The listed PO are those in `MUTABLE_ORDERED_PO_STATUSES` (`purchase-order.shared.ts:27-31`: `ORDERED`,
`PARTIALLY_RECEIVED`, `RECEIVED`) with `deleted_at` null (BR1, A3). `set=open` keeps a PO with
`supplier_payable_amount − Σ active payments > 0` (BR22).

"Today" is `jakartaDay(new Date())` (`apps/api/src/lib/business-day.ts:9`), read once per request.

## `GET /summary`

| Field | Value |
|---|---|
| `total_value`, `total_paid`, `outstanding` | `{ lines: { currency, amount }[], amount_idr }`. Value = Σ `supplier_payable_amount`; paid = Σ active payment `amount`; outstanding = value − paid, per currency. IDR = Σ `supplier_payable_amount_idr`, Σ payment `amount_idr`, and their difference (BR5, BR6) |
| `due_today`, `upcoming`, `overdue` | `{ lines: { currency, amount }[], amount_idr, term_count }`. Σ `amount − paid_amount` and Σ `amount_idr − paid_amount_idr` of the terms in that status (BR3) |
| `as_of` | today (YYYY-MM-DD, Asia/Jakarta), so the client can show the reference day |

With `due_month` the six cards sum the terms of that month: value = Σ term `amount`, paid = Σ term `paid_amount`,
outstanding = value − paid, and the same with the `_idr` columns (BR26). A line then exists only for a currency with a term
in that month.

A line exists only for a currency with at least one PO in the set. `lines` is `[]` when the set is empty; `amount_idr`
is `0`. Amounts are numbers with 2 decimals, as the PO responses.

## `GET /terms`

Extra query:

| Param | Values | Default | Note |
|---|---|---|---|
| `status` | `NOT_SCHEDULED`, `SCHEDULED`, `UPCOMING`, `DUE_TODAY`, `OVERDUE`, `PAID` | none (all) | derived status of BR3 |
| `invoice` | `all`, `missing`, `present` | none | set by tab `Monitoring Invoice`. When set, rows without a term (`NOT_SCHEDULED`) are excluded. `missing` = `flags.missing_invoice` true; `present` = at least one active `SUPPLIER_INVOICE` document |
| `due_from`, `due_to` | YYYY-MM-DD | none | inclusive; `due_from` ≤ `due_to` else 400; rows without a term are excluded when either is set |
| `page`, `take` | `withListWindow`, take 1–100 | 1, 50 | D10, ADR 0013: `GetPagination(page, take)` and the standard paged response (`items`, `total`, `page`, `take`), as `/payments` |

Order: `due_date` ascending with nulls last, `po_number` ascending, `term_number` ascending, `po.slug` (stable
tie-break).

Row fields: `po { slug, po_number }`, `supplier { slug, name }`, `category`, `currency`, `po_remaining_amount`
(supplier payable − Σ active payments; the client hides `Catat Pembayaran` at 0), `term_slug` (null for
`NOT_SCHEDULED`), `term_number` (1-based position by `sort_order`; null for `NOT_SCHEDULED`), `term_count` (0 for
`NOT_SCHEDULED`), `due_date` (null for `NOT_SCHEDULED`), `days_to_due` (`due_date − today` in days; null for
`NOT_SCHEDULED`), `amount`, `paid_amount`, `remaining_amount`, `remaining_amount_idr`, `status`,
`flags { partially_paid, missing_invoice }`, `invoices[] { slug, invoice_number, invoice_date, title }`.

For a `NOT_SCHEDULED` row: `amount` = `supplier_payable_amount`, `paid_amount` = Σ active payments, `remaining_amount`
= their difference, `remaining_amount_idr` = the IDR difference, both flags false, `invoices` = `[]` (BR1, BR22).

`invoice_number` and `invoice_date` are `null` for a document saved before the release (A4). The response schema is a
new object (not `.strict()` on a deployed reader), so later fields are additive (H06, L034).

## `GET /payments`

Query: shared filters plus `page`, `take` (take 1–100, default 50). Rows: active and cancelled payments of the PO in
the set. Order: `paid_on` descending, `created_at` descending, `slug`.

Row fields: `slug`, `paid_on`, `po { slug, po_number }`, `supplier { slug, name }`, `category`, `currency`, `amount`,
`amount_idr`, `status` (`ACTIVE`, `CANCELLED`), `note`, `cancel_note`, `created_at`. `note` and `cancel_note` are
`null` when empty.

## `GET /forecast`

Extra query: `month` (YYYY-MM, `^\d{4}-(0[1-9]|1[0-2])$`; default the current month in Asia/Jakarta). A month before
the current month answers 400 at `month` (D3). No `set`.

| Field | Value |
|---|---|
| `month` | the month read (YYYY-MM) |
| `overdue` | `{ term_count, lines, amount_idr }` of every unpaid term with `due_date` < today, any month (BR8). Present only when `month` is the current month; else `null` (D3) |
| `periods` | four rows `{ start_day, end_day, from, to, term_count, lines, amount_idr }`: days 1–7, 8–14, 15–21, 22–last day (BR7). A period day before today holds only terms that are not overdue, so in the current month it holds 0 (BR8) |
| `total` | Σ of `periods` and `overdue` (D3) |

Only terms with remaining > 0 count. Each line holds Σ `amount − paid_amount` per currency; `amount_idr` holds
Σ `amount_idr − paid_amount_idr` (BR6, AC30).

## `GET /suppliers`

Query: `search` (0–100 characters), `category`, `currency`, `take` (1–50, default 20). Rows: `{ slug, code, name }`
of suppliers with at least one listed PO in a readable category, ordered by `name`, `slug`. No paging beyond `take`:
the combobox searches on the server (DS-O02).

## Changed: term document upload

`POST /api/app/purchase/po/:slug/payment-terms/:term_slug/documents`, multipart. Body limit unchanged
(`term-document.route.ts:24-29`).

| Field | Rule | Error |
|---|---|---|
| `idempotency_key` | UUID, required (D1, S11) | 422 at `idempotency_key` |
| `document_type` | unchanged | 422 |
| `title` | unchanged (1–120) | 422 |
| `invoice_number` | `SUPPLIER_INVOICE`: required, trim, 1–100 characters. Other types: must be absent | 422 at `invoice_number` ("Nomor invoice wajib diisi" / "Nomor invoice hanya untuk Invoice Supplier") |
| `invoice_date` | `SUPPLIER_INVOICE`: required, YYYY-MM-DD, not after today (Asia/Jakarta; service check), not before 2000-01-01. Other types: must be absent | 422 at `invoice_date` ("Tanggal invoice wajib diisi" / "Tanggal invoice tidak boleh setelah hari ini") |
| `file` | unchanged | 422, 413 |

An empty multipart value (`""`) counts as absent for `invoice_number` and `invoice_date` (the form never sends a key
for a hidden field). Response: unchanged `ResponsePurchaseOrderTermDocumentSchema` (strict; no invoice fields added,
L034). The Purchase Payment reads return the invoice fields.

Replay (S11): scope `(po_id, uploaded_by, idempotency_key)`. `request_hash` = SHA-256 of the JSON tuple
`[term_slug, document_type, title, invoice_number, invoice_date, file_sha256]` (L267). Same key and same hash → 201 with
the first row, no new S3 object kept. Same key and another hash → 409 `IDEMPOTENCY_CONFLICT`, nothing stored. The replay
check runs before the limit check, so a replay at 30 active documents still answers the first row. A replay after the
first row was deleted also answers that first row (with its `deleted_at`) and stores nothing: the key names one result. Flow:
[flow.md](flow.md) → Invoice upload.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | bad query on a read: unknown param (strict), bad enum, `due_from` > `due_to`, `month` format or before the current month, list window above 10,000 rows | implemented |
| 403 | `FORBIDDEN` | read without `purchase:payment:read` or without any category read key (AC24) | implemented |
| 409 | `IDEMPOTENCY_CONFLICT` | upload: same key, other payload | implemented |
| 422 | `VALIDATION_ERROR` | upload: invoice fields of BR11, missing key | implemented |
| 403, 404, 409, 422 | existing | `POST /:slug/payments` (termin-tracking api.md); 422 when the amount is above the remainder (AC19) | implemented |

## Activity log

The five reads write no log. The upload keeps its `logActivity` call (`term-document.controller.ts:29`) and its
`PAYMENT_TERM_DOCUMENT_ADDED` change row. A replay writes neither again: the service returns `{ document, replayed }`
and the controller logs only when `replayed` is false (the first attempt wrote both). The reminder job writes no activity row (BR16;
notifications are the record, as the payment fan-out).

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-28 (implemented) | New `packages/shared/src/purchase/payment/payment.schema.ts`: query and response schemas of the five reads; status enum `PurchasePaymentTermStatus` (`NOT_SCHEDULED`, `SCHEDULED`, `UPCOMING`, `DUE_TODAY`, `OVERDUE`, `PAID`; not a Prisma enum, derived only) | no (new endpoints) | [2026-12-28-purchase-payment](../../../plans/2026-12-28-purchase-payment.md) |
| 2026-12-28 (implemented) | Shared pure function `derivePaymentTermStatus({ due_date, amount, paid_amount }, today)` and `paymentTermFlags` in `packages/shared/src/purchase/payment/` (one rule for the API and the web tests, BR3, BR20) | no | [2026-12-28-purchase-payment](../../../plans/2026-12-28-purchase-payment.md) |
| 2026-12-28 (implemented) | `RequestPurchaseOrderTermDocumentSchema` adds required `idempotency_key` and conditional `invoice_number`, `invoice_date` | **yes** for the upload request: a client without `idempotency_key` gets 422. The only client is `apps/web`; it changes in the same release (both upload callers: side panel `Tambah Dokumen` and the `Catat Pembayaran` document step). The user is told at the start bundle (H06) | [2026-12-28-purchase-payment](../../../plans/2026-12-28-purchase-payment.md) |
| 2026-12-28 (implemented) | Permission key `purchase:payment:read` (`PERMISSIONS.purchase.paymentRead`, group "Purchase Order — Purchase Payment") | no | [2026-12-28-purchase-payment](../../../plans/2026-12-28-purchase-payment.md) |
| 2026-12-28 (implemented) | Notification response: optional `payment_term_reminder`; `NotificationType` + `PO_PAYMENT_TERM_REMINDER` | no (additive, optional) | [2026-12-28-purchase-payment](../../../plans/2026-12-28-purchase-payment.md) |
| 2026-12-31 (planned) | Optional `due_month` on `/summary` and `/terms`, optional `paid_month` on `/payments`; no response change | no (additive) | [2026-12-31-purchase-payment-month-filter](../../../plans/2026-12-31-purchase-payment-month-filter.md) |

## Postman

Add folder `Purchase / Payment` with the five reads (`module-documentation` Postman rule), and update the upload request
of `Purchase / PO / Term documents` with `idempotency_key`, `invoice_number`, and `invoice_date`.
