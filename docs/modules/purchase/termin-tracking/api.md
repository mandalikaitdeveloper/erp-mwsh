# Payment by amount — API (slice S1)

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
