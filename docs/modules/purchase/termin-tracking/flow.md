# Payment by amount — Flow (slice S1)

## Record a payment

```mermaid
sequenceDiagram
  participant UI as Catat Pembayaran dialog
  participant API as POST /purchase/po/:slug/payments
  participant DB as Postgres
  UI->>API: amount, paid_on, note, expected_version, idempotency_key
  API->>DB: lock PO row (lockPurchaseOrder)
  API->>DB: find payment by (po_id, actor, idempotency_key)
  alt same key and same request hash
    API-->>UI: 201 with the current PO detail (replay)
  else same key, other hash
    API-->>UI: 409
  else new key
    API->>API: check category pay key, PO status, expected_version, paid_on not after today
    API->>API: remaining = Σ term amount − Σ active payment amount, refuse amount above it (422)
    API->>DB: insert payment, run allocation, write terms, set payment_status, version + 1
    API->>DB: insert change row PAYMENT_RECORDED (payment slug, amount, term results)
    API-->>UI: 201 with the PO detail
  end
```

All writes run in one transaction under the PO row lock (D12–D14). The PO version guards a stale
dialog. The key guards a double submit (S11, AB2). Two parallel payments serialize on the lock;
the second one reads the first and refuses an amount above the new remaining (AB3).

## Cancel a payment

1. Lock the PO row. Check the category `pay` key, the PO status, and `expected_version`.
2. Load the payment of this PO. Another PO's payment answers 404. A cancelled one answers 409
   `PAYMENT_ALREADY_CANCELLED`.
3. Set `CANCELLED`, `cancel_note`, `cancelled_by`, `cancelled_at`.
4. Run the allocation from the plan with the remaining active payments. Write the terms and
   `payment_status`. Version + 1. Insert change row `PAYMENT_CANCELLED` (AB5).

## Allocation

One pure function in `@erp/shared`, used by the service (authority) and by the dialog preview.

Input: terms in `sort_order` with `planned_amount` and `planned_amount_idr`; active payments; the
PO exchange rate. Output: per term `amount`, `amount_idr`, `paid_amount`, `paid_amount_idr`,
closed or open, the payment that closed it.

1. Start each term from its planned amounts, with nothing paid.
2. Apply each `LEGACY` payment to its pinned term (BR12). This keeps an old paid term paid even when
   an earlier term is unpaid.
3. Take the `MANUAL` payments in record order: `created_at`, then `id` (user decision 2026-12-11, live QA P4; `paid_on` does not order them). For each payment,
   walk the open terms in `sort_order` while money is left:
   - money ≥ term remainder: the term is paid in full and closes (BR5); continue with the rest;
   - money < term remainder and a later open term exists: the term closes at what it has now; the
     unpaid remainder is added to the next open term (BR6); stop;
   - money < term remainder on the last open term: the term stays open, partly paid (BR7); stop.
4. IDR (BR8): a payment's IDR is `round2(amount × rate)`. When a remainder moves, the closed term
   gets `round2(new amount × rate)`, and the next term takes the IDR difference, so the IDR total
   of the PO does not change.
5. `percent_of_total` of each term is recomputed for display (`data.md`). `paid_at` and `paid_by` follow the closing payment; an open term gets null.

The rounding uses the shared decimal primitives (R013). Amounts are compared as decimals, never as
floats.

Worked example (AC2): plan 1.000 / 1.000 / 1.000, one payment 1.500.

| Step | Term 1 | Term 2 | Term 3 |
|---|---|---|---|
| Start | open 1.000 | open 1.000 | open 1.000 |
| 1.000 to term 1 | paid 1.000, closed | open 1.000 | open 1.000 |
| 500 to term 2 (< 1.000) | paid 1.000 | closes at 500, moves 500 | 1.500 |

## Payment status (BR9)

`UNPAID` when Σ active payments = 0; `PAID` when it equals Σ term amounts; else `PARTIALLY_PAID`.
Every writer of term status and `payment_status` uses this rule: payment create, payment cancel, and the amend. No writer of the old count rule stays after S1: the `pay` and `unpay` routes and service functions are removed in the same release as the ledger. It replaces `recalculatePaymentStatus(paidCount, totalCount)`
(`apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:43-47`) at every caller,
the amend (`amend.service.ts:441`) included.

## Amend interaction (BR13)

- A term with `paid_amount > 0` is locked: amount and due date (extends `PAID_PAYMENT_TERM_LOCKED`
  and `PAID_PAYMENT_TERM_AMOUNT_LOCKED`).
- The currency and exchange-rate lock applies when the PO has an active payment.
- After an amend, `planned_amount := amount` on every term, then the allocation runs. The amend
  re-bases the plan, so a later cancel recomputes from the amended plan.

## Cross-module readers

No change in behavior: tracking (`tracking.shared.ts:265`), the PO list filter
(`po.service.ts:438`, `:527`), the print (`po-print.ts:49`) read `payment_status` and the term
`amount`, which keep their meaning. The web invalidation after a payment reuses
`invalidatePurchaseAndForecast` (`use.po.ts:573`).
