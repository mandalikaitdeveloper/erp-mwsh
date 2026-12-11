# Payment by amount — API (slice S1)

Contract source after the lock: `packages/shared/src/purchase/po/` (payment schemas) and
`apps/api/src/modules/application/purchase/po/payment-term/payment-term.route.ts`. Base path
`/api/app/purchase/po`.

## Endpoints

| Method | Path | Purpose (consumer) | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/:slug/payments` | Record a payment (dialog `Catat Pembayaran`) | `requireAnyPerm(pay keys)` + category `pay` in the service | 201, the PO detail | 401; 403 category; 404 PO; 422 `VALIDATION_ERROR` (amount ≤ 0, more than 2 decimals, amount above the remaining, `paid_on` after today, note above 500, PO status not payable, unknown field); 409 `STALE_PURCHASE_ORDER_VERSION`; 409 idempotency key with another payload | planned |
| POST | `/:slug/payments/:payment_slug/cancel` | Cancel a payment (dialog `Batalkan Pembayaran`) | same | 200, the PO detail | 401; 403; 404 PO or payment of another PO; 422 note missing or above 500, PO status not payable; 409 `STALE_PURCHASE_ORDER_VERSION`; 409 `PAYMENT_ALREADY_CANCELLED` | planned |
| GET | `/:slug` | PO detail (card `Termin Pembayaran`) | category `read` (existing) | 200 | existing | planned change |
| PATCH | `/:slug/payment-terms/:term_slug/pay` | - | - | - | - | removed (S1) |
| PATCH | `/:slug/payment-terms/:term_slug/unpay` | - | - | - | - | removed (S1) |

The amend endpoint keeps its path. Its lock rule changes (BR13).

## Contract changes (H06)

- New request schemas: payment create (`amount`, `paid_on`, `note`, `expected_version`,
  `idempotency_key`) and payment cancel (`note`, `expected_version`). Both are `.strict()` (AB1).
  `amount` is a decimal string or number with at most 2 decimals. `paid_on` uses `zDate`.
- PO detail response, additive:
  - each term gains `planned_amount`, `planned_amount_idr`, `paid_amount`, `paid_amount_idr`;
  - `payment_summary`: `total_amount`, `paid_amount`, `remaining_amount` (PO currency);
  - `payments[]`: `slug`, `amount`, `amount_idr`, `paid_on`, `note`, `status`, `source`,
    `term_index` (legacy rows only), `created_by`, `created_at`, `cancel_note`, `cancelled_by`,
    `cancelled_at`.
  List responses omit `payments` and `payment_summary`.
- New enums: payment status `ACTIVE | CANCELLED`; payment source `MANUAL | LEGACY`.
- New shared function: the payment allocation (`flow.md#allocation`). The backend uses it to write
  the terms; the dialog uses it for `Pratinjau alokasi`.
- Removed request schemas: `RequestPurchaseOrderPaymentTermPaySchema`,
  `RequestPurchaseOrderPaymentTermUnpaySchema` (only the web app calls them).

## Activity log

Each write calls `logActivity` in the controller: "Pembayaran Purchase Order dicatat <po number>"
and "Pembayaran Purchase Order dibatalkan <po number>".

## Postman

Folder `Purchase / PO / Payments`: two new items. Remove the `pay` and `unpay` items.
