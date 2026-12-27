# Payment by amount, Open PO estimate, PO Tracking and PO Delivery — API

Contract source after the lock: `packages/shared/src/purchase/po/` (payment schemas) and
`apps/api/src/modules/application/purchase/po/payment-term/payment-term.route.ts`. Base path
`/api/app/purchase/po`.

## Endpoints

| Method | Path | Purpose (consumer) | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/:slug/payments` | Record a payment (dialog `Catat Pembayaran`) | `requireAnyPerm(pay keys)` + category `pay` in the service | 201, the PO detail | 401; 403 category; 404 PO; 422 `VALIDATION_ERROR` (amount ≤ 0, more than 2 decimals, amount above the remaining, `paid_on` after today or before the PO creation day, note above 500, PO status not payable, unknown field); 409 `STALE_PURCHASE_ORDER_VERSION`; 409 idempotency key with another payload; 409 `PAYMENT_TOTAL_EXCEEDED` (the database payment total guard, D13) | implemented |
| POST | `/:slug/payments/:payment_slug/cancel` | Cancel a payment (dialog `Batalkan Pembayaran`) | same | 200, the PO detail; a replay with the same key and note returns 200 with the current detail | 401; 403; 404 PO or payment of another PO; 422 note missing or above 500, PO status not payable; 409 `STALE_PURCHASE_ORDER_VERSION`; 409 `PAYMENT_ALREADY_CANCELLED` (another key); 409 key with another payload | implemented; key added in Amendment 1 |
| GET | `/:slug` | PO detail (card `Termin Pembayaran`) | category `read` (existing) | 200 | existing | implemented (change) |
| PATCH | `/:slug/payment-terms/:term_slug/pay` | - | - | - | - | removed in S1, same release as the ledger |
| PATCH | `/:slug/payment-terms/:term_slug/unpay` | - | - | - | - | removed in S1, same release as the ledger |

Permission gate of both new routes: `requireAnyPerm(purchase:po:fragrance:pay, purchase:po:import:pay, purchase:po:local:pay)` on the route, as today (`payment-term.route.ts:10`); the service checks the key of the PO category and 403 otherwise (`assertPurchaseOrderPermission`, action `pay`). The PO detail read stays on the category `read` key.

The amend endpoint keeps its path. Its lock rule changes (BR13).

## Contract changes (H06)

- New request schemas: payment create (`amount`, `paid_on`, `note`, `expected_version`,
  `idempotency_key`) and payment cancel (`note`, `expected_version`, `idempotency_key`, Amendment 1). Both are `.strict()` (AB1).
  The `amount` number path accepts only values below 1e13 with whole cents; larger amounts come as a decimal string.
  `amount` is a decimal string or number with at most 2 decimals. `paid_on` uses `zDate`.
- PO detail response, additive:
  - each term gains `planned_amount`, `planned_amount_idr`, `paid_amount`, `paid_amount_idr`;
  - `payment_summary`: `total_amount`, `paid_amount`, `remaining_amount` (PO currency);
  - `payments[]`: `slug`, `amount`, `amount_idr`, `paid_on`, `note`, `status`, `source`,
    `term_index` (legacy rows only), `created_by`, `created_at`, `cancel_note`, `cancelled_by`,
    `cancelled_at`.
  List responses omit `payments` and `payment_summary`.
  - `recorded_payment` (Amendment 1, optional): only the record response sets it: `slug` of the new payment and
    `first_term_slug`, the first term the payment touched. The dialog uploads the optional document to that term (FE F3).
- New enums: payment status `ACTIVE | CANCELLED`; payment source `MANUAL | LEGACY`.
- New shared function: the payment allocation (`flow.md#allocation`). The backend uses it to write
  the terms; the dialog uses it for `Pratinjau alokasi`.
- Removed request schemas: `RequestPurchaseOrderPaymentTermPaySchema`,
  `RequestPurchaseOrderPaymentTermUnpaySchema` (only the web app calls them).

## Response fields and their source

| Field | Source |
|---|---|
| term `amount`, `amount_idr`, `status`, `due_date`, `percent_of_total` | `purchase_order_payment_terms` (existing columns; meaning in `data.md`) |
| term `planned_amount`, `planned_amount_idr`, `paid_amount`, `paid_amount_idr` | `purchase_order_payment_terms`, new columns |
| `payment_summary.total_amount` | Σ term `amount` |
| `payment_summary.paid_amount` | Σ `amount` of `ACTIVE` payments |
| `payment_summary.remaining_amount` | `total_amount − paid_amount` |
| `payments[].slug`, `amount`, `amount_idr`, `paid_on`, `note`, `status`, `source`, `created_by`, `created_at`, `cancel_note`, `cancelled_by`, `cancelled_at` | `purchase_order_payments` columns. `created_by` and `cancelled_by` are actor emails, as every PO actor field (`docs/modules/purchase/README.md` → Codebase findings) |
| `payments[].term_index` | `LEGACY` rows only: `sort_order + 1` of `legacy_term_id`; null for `MANUAL` |

`payments` is ordered by `paid_on` DESC, then `created_at` DESC. Decimal fields use the existing PO
decimal string format of `po.schema.ts`.

## Callers of the removed contract (all change in S1)

| Caller | Change |
|---|---|
| `packages/shared/src/purchase/po/po.schema.ts` (pay and unpay request schemas), `po.schema.test.ts` | removed; new payment schemas added |
| `apps/api/src/modules/application/purchase/po/payment-term/payment-term.{route,controller,service}.ts` | pay and unpay removed; payment create and cancel added |
| `apps/api/src/test/purchase/po/po.routes.test.ts`, `term-document/term-document.routes.test.ts` | old cases replaced by payment cases |
| `apps/web/src/features/purchase/po/po.service.ts`, `use.po.ts` (`useActionPurchaseOrderPayTerm`) | replaced by the payment service and hooks |
| `apps/web/src/features/purchase/po/components/po-detail.tsx`, `po-term-dialogs.tsx`, `term-documents/pay-term-dialog.tsx`, `actions/unpay-term-dialog.tsx`, `term-documents/po-payment-term-row.tsx` | replaced by the card action and the two new dialogs |
| `apps/web/src/test/purchase/po/po.service.test.ts`, `use.po.test.tsx`, `components/pay-term-dialog.test.tsx` | replaced |
| `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | pay and unpay items removed, two items added |
| `packages/shared/src/purchase/po/compat-main/`, `compat-pre-discount/` (frozen schemas) | unchanged: frozen history |

## Activity log

Each write calls `logActivity` in the controller: "Pembayaran Purchase Order dicatat <po number>"
and "Pembayaran Purchase Order dibatalkan <po number>".

## Postman

Folder `Purchase / PO / Payments`: two new items. Remove the `pay` and `unpay` items.

## Slice S2 (implemented)

### Endpoints (S2)

| Method | Path | Purpose (consumer) | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/purchase/po` | PO list; each row gains `estimated_completion_date` (column `Estimasi Selesai`, tab `Terbuka`) | existing (category read) | 200 | existing | implemented (additive) |
| POST | `/api/app/purchase/po/:slug/payments` | Record a payment; the first active payment of an active PO also starts production (BR15, BR16) in the same transaction | existing | 201 | existing; no new error: the auto-start never refuses a payment | implemented (behavior) |
| GET | `/api/app/purchase/tracking/:poSlug` | Tracking detail; `production` gains `production_days`, `check_required` | existing | 200 | existing | implemented (additive) |
| PUT | `/api/app/purchase/tracking/:poSlug/items/:poItemSlug/production` | Save production with start date and days (BR17) | existing | 200 | existing; 422 at `production_days` (not a whole number 1–999, or set without `planned_start_date`) | implemented (change) |
| GET | `/api/app/purchase/tracking/:poSlug/changes` | Change history; `operation` gains `AUTO_START` | existing | 200 | existing | implemented (additive) |

### Contract changes (S2, H06)

- `ResponsePurchaseOrderSchema` (list row, `packages/shared/src/purchase/po/po.schema.ts:584`): adds
  `estimated_completion_date` (`zDate` string or null). Every list scope returns it; only the tab `Terbuka` shows it.
- Production request (`tracking.schema.ts:146-156`): adds `production_days` (integer 1–999 or null). Removes
  `planned_finish_date`: the server computes it as `planned_start_date + production_days` (BR17). A body that still
  sends `planned_finish_date` gets 422 (strict schema). The only caller is the web app (production dialog).
  `superRefine`: `production_days` needs `planned_start_date`.
- Production response (`tracking.schema.ts:262-272`): adds `production_days` (integer or null) and `check_required`
  (boolean). `planned_finish_date` stays: it is the production ETA (BR18).
- `PURCHASE_TRACKING_CHANGE_OPERATION` (`tracking.schema.ts:30`): adds `AUTO_START`. `OPERATIONS_OF_TARGET`
  (`tracking.shared.ts:478`) maps it to `PRODUCTION`; the web change label map gains "Produksi dimulai otomatis dari pembayaran".

### Response fields and their source (S2)

| Field | Source |
|---|---|
| `estimated_completion_date` | `po_date` + MIN(`supplier_materials.lead_time`) over the PO items, where the supplier is the PO supplier, the RM is the item RM, and `lead_time >= 1`; null when no item qualifies (BR14). Read live, like `estimated_arrival_date` (`purchase-order.mapper.shared.ts:263-266`). One grouped query per page, not per row |
| `production.production_days` | `purchase_tracking_productions.production_days` (new) |
| `production.check_required` | `purchase_tracking_productions.check_required` (new) |
| `production.planned_finish_date` | stored; written as `planned_start_date + production_days` when both exist (BR17, `data.md` → S2) |

## Slice S3 (implemented)

### Endpoints (S3)

Both list routes are static paths registered before `/:poSlug` (as `/destination-warehouses`, `tracking.route.ts:53`).

| Method | Path | Purpose (consumer) | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/purchase/tracking/production-items` | PO Tracking tab `Produksi`: outstanding PO items with timeline and totals (BR21–BR24) | `requirePerm(trackingRead)`; category read scope in the service | 200 | 400 query; 401; 403 (no tracking read, or no PO category read) | implemented (new) |
| GET | `/api/app/purchase/tracking/deliveries` | PO Delivery: one row per shipment (BR25) | same | 200 | 400; 401; 403 | implemented (new) |
| GET | `/api/app/purchase/tracking` | PO Tracking tab `Riwayat` (existing, `tab=history`). `tab=active` stays in the API; the web stops calling it | existing | 200 | existing | unchanged |
| POST | `/api/app/purchase/tracking/:poSlug/shipments` | Create a shipment with `transit_days` (BR26) | existing | 201 | existing; 422 at `transit_days` (not a whole number 0–365, or set without `shipped_on`) | implemented (change) |
| PATCH | `/api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug` | Update a shipment with `transit_days` | existing | 200 | same as POST | implemented (change) |

### Query (S3)

| Endpoint | Parameter | Values | Default |
|---|---|---|---|
| `production-items` | `category` | `IMPORT`, `LOCAL`, `FRAGRANCE` | all readable categories |
| `production-items` | `search` | trimmed, ≤ 100; matches PO number, RM code, or RM name (case-insensitive) | empty |
| `deliveries` | `tab` | `in_transit`, `all` | `in_transit` |
| `deliveries` | `category` | as above | all readable categories |
| `deliveries` | `search` | trimmed, ≤ 100; matches PO number or shipment `reference` | empty |
| both | `page`, `take` | `withListWindow`, `zListTake` (ADR 0026); the window is 10 000 rows (`MAX_LIST_WINDOW`) | 1, 50 |

A category filter outside the actor's scope gives an empty list and zero totals (AB4).

### Response (S3)

`production-items`: `{ items, total, page, take, summary }`.

| Field | Source |
|---|---|
| `items[].po` | `slug`, `po_number`, `po_date`, `category`, `supplier { slug, name }` of the PO |
| `items[].po_item_slug`, `rm { code, name }`, `unit` | PO item snapshot |
| `items[].net_ordered_qty` | `ordered_qty − cancelled_qty` (`quantitiesOf`, `tracking.shared.ts:185`) |
| `items[].shipped_qty` | Σ quantity of the item on shipments with `shipped_on` set (`loadFacts`, `tracking.service.ts:248-252`) |
| `items[].outstanding_qty` | `shipped_qty − net_ordered_qty`; the list keeps only rows below 0 (BR22, BR23) |
| `items[].production` | the production row (S2 response shape) or null |
| `items[].timeline_status` | `FINISHED`, `OVERDUE`, `NOT_STARTED`, `NEAR_FINISH`, `FOLLOW_UP`, `IN_PRODUCTION`, or null (BR21, `flow.md` → Timeline status) |
| `items[].days_left` | `planned_finish_date − today` (Asia/Jakarta, `jakartaDay`) in days; null without ETA or with an ATA |
| `items[].finish_deviation_days`, `items[].finish_status` | ATA − ETA of the production row in days, and `ON_TIME`, `LATE`, `EARLY` (BR33, shared function); both null without ETA or ATA |
| `items[].can_edit_production` | tracking write held and the PO is `ORDERED` or `PARTIALLY_RECEIVED` |
| `summary.po_count`, `item_count`, `supplier_count` | distinct counts over all filtered rows (BR24) |
| `summary.outstanding_by_unit[]` | `{ unit, qty }`: the absolute value of Σ `outstanding_qty` per unit over all filtered rows, a positive decimal (AC29: 350 pcs, 2 L). Row `outstanding_qty` stays negative (BR22) |

Order: `po_date` ASC, then PO `id`, then the PO item order (BR23). Rows: PO status `ORDERED` or `PARTIALLY_RECEIVED`
only (AC28).

`deliveries`: `{ items, total, page, take }`.

| Field | Source |
|---|---|
| `items[].slug`, `transport_method`, `reference`, `shipped_on`, `eta_date`, `arrived_on` | `purchase_tracking_shipments` |
| `items[].transit_days` | `purchase_tracking_shipments.transit_days` (new) |
| `items[].po` | `slug`, `po_number`, `category`, `status`, `supplier { slug, name }` |
| `items[].item_count` | number of shipment items |
| `items[].status` | `NOT_SHIPPED` (no `shipped_on`), `IN_TRANSIT`, `LATE` (shipped, no ATA, today > ETA), `ARRIVED` (`arrived_on` set) |
| `items[].arrival_deviation_days`, `items[].arrival_status` | ATA − ETA of the shipment in days, and `ON_TIME`, `LATE`, `EARLY` (BR34, shared function); both null without ATA or ETA. `late_days` keeps its meaning for compatibility |
| `items[].late_days` | with ATA: `arrived_on − eta_date` when above 0; without ATA: `today − eta_date` when above 0; else 0; null without ETA |

Tab `in_transit`: `shipped_on` set and `arrived_on` null; order `eta_date` ASC NULLS LAST, then `id`. Tab `all`: every
shipment of a PO in scope; order `created_at` DESC, then `id` DESC.

### Contract changes (S3, H06)

- New query and response schemas for both lists in `packages/shared/src/purchase/tracking/`. New enums
  `PURCHASE_TRACKING_TIMELINE_STATUS`, `PURCHASE_TRACKING_DELIVERY_TAB`, `PURCHASE_TRACKING_DELIVERY_STATUS`.
- S3 amendment (BR33, BR34): enum `PURCHASE_TRACKING_ARRIVAL_STATUS` (`ON_TIME`, `LATE`, `EARLY`), the pure function
  `purchaseTrackingArrival(eta, ata)` in `packages/shared/src/purchase/tracking/`, and the optional row fields above (additive, H06).
- Shipment create and update requests (`tracking.schema.ts:192-234`): add `transit_days` (integer 0–365 or null);
  remove `eta_date` (the server computes it, BR26). The only caller is the web shipment sheet. A body that still sends
  `eta_date` gets 422.
- Shipment responses (`ResponsePurchaseTrackingShipmentSchema` and the summary row): add `transit_days`. `eta_date` stays
  (the QC incoming readers keep it: `incoming.service.ts`, `incoming-shipment-list.shared.ts`).

### Callers of the changed contract (S2, S3)

| Caller | Change |
|---|---|
| `apps/web/src/features/purchase/tracking/tracking-form.schema.ts`, `components/tracking-production-dialog.tsx`, `components/tracking-shipment-form-body.tsx` | days fields replace the date inputs |
| `apps/web/src/features/purchase/tracking/tracking-change.ts` | label of `AUTO_START` |
| `apps/web/src/test/purchase/tracking/*` (fixtures, form, dialog, sheet, list, service tests) | fixtures send days |
| `apps/api/src/test/purchase/tracking/*` (fixture, write, routes, read, shippable, documents), `apps/api/src/test/qc/incoming/incoming.arrival.test.ts`, `incoming.direct.fixture.ts` | requests send `transit_days` / `production_days` |
| `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | production and shipment bodies; two new list items |

### Activity log (S2, S3)

No new write endpoint. The auto-start writes inside the payment request; its record is the tracking change row
(`AUTO_START`), and the payment keeps its own activity line.

## Amendment S3-B (BR35)

- Production `PUT …/production` request: keeps `idempotency_key`, `expected_revision`, `stage`, `production_days`, `blocker_note`,
  `reason`; adds optional `finished` (boolean: `true` sets ATA = today, `false` clears it, absent keeps it); removes
  `planned_start_date`, `actual_start_date`, `actual_finish_date` (strict: 422). The response is unchanged.
- Shipment `POST …/shipments` and `PATCH …/shipments/:shipmentSlug` requests: remove `shipped_on` (strict: 422); the server sets it to
  today on create and never changes it on update. The response is unchanged.
- Callers: the web production dialog and shipment sheet; API tests and fixtures that send these fields; QC incoming test fixtures; Postman.

## Amendment S3-C (BR36, BR37)

- `POST …/shipments` and `PATCH …/shipments/:shipmentSlug`: no field change. New 422 details: `documents` ("Lampirkan minimal 1 dokumen
  untuk dikirim ke QC."), `destination_warehouse_slug` (required, the existing field of `assertDocumentFields`), and `items.<i>.quantity` ("Produksi item ini belum selesai.").

## Amendment PU5 (planned (`docs/plans/2026-12-28-purchase-payment.md`))

Owner of the design: [purchase/payment api.md](../payment/api.md) → Changed: term document upload.

| Endpoint | Change | Breaking (H06) | Status |
|---|---|---|---|
| `POST /api/app/purchase/po/:slug/payment-terms/:term_slug/documents` | request adds required `idempotency_key` (UUID; S11); `invoice_number` (1–100) and `invoice_date` (YYYY-MM-DD, not after today in Asia/Jakarta) required for `SUPPLIER_INVOICE`, absent for the other types (payment BR11); replay → 201 with the first row; other payload → 409 `IDEMPOTENCY_CONFLICT`; response unchanged (strict, L034) | yes for the request; `apps/web` changes in the same release (both callers) | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| `POST /api/app/purchase/po/:slug/payments` | none; also opened from the Purchase Payment page (payment BR18) | no | implemented |

The upload controller writes `logActivity` only for a new row, not for a replay.

