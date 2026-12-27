# Notification (bell) — Flows

## Fan-out

The payment record service calls the helper in its own transaction, after the payment insert and the change row
(`apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts:139-163`). A replay returns before
the insert (`:114-120`), so it writes no notification (AC40).

```mermaid
sequenceDiagram
  participant API as POST /purchase/po/:slug/payments
  participant SVC as recordPurchaseOrderPayment
  participant LIB as lib/notification.ts
  participant DB as Postgres
  API->>SVC: body, actor
  SVC->>DB: lock PO row (lockPurchaseOrder)
  SVC->>DB: replay check (key found → return, no fan-out)
  SVC->>DB: insert payment, allocation, version, change row
  SVC->>LIB: notifyAccounts(tx, type, po_id, payment_id, category, required keys, excluded account ids)
  LIB->>DB: find ACTIVE accounts whose role holds every required key, user not deleted, id not excluded
  LIB->>DB: createMany notifications (skipDuplicates)
  SVC-->>API: commit; 201
```

Inputs from the purchase service (the helper knows no purchase rule, A08):

- `type`: `PO_PAYMENT_RECORDED`.
- `category`: `derivePurchaseOrderCategory` of the locked supplier.
- required keys: `purchase:tracking:write`, the category read key, and `purchase:tracking:read` (A15).
- excluded account ids: `actor.id` and, in act-as, `actor.act.id` (A16, AC41).

Recipient query, the shape of `pjEligibleWhere` (`warehouse/stock-opname/stock-opname.shared.ts:76-89`) without its
`is_system` branch: `status: "ACTIVE"`, `user` not deleted (`deleted_at: null`, or no user row), `id: { notIn: excluded }`,
`role.permissions: { hasEvery: required keys }`. A system-position account receives only when its role holds the keys
(user 2026-12-11).

Size and locks: the recipients are the accounts with tracking write, tens of rows. One read and one `createMany` run in
the payment transaction (`PAYMENT_TX`, timeout 30 s, `payment-term.service.ts:22`). No BullMQ job (J01). The helper
takes no extra lock: the PO row lock already serializes payments of one PO, and the unique key stops a double row.

A role edit between the fan-out and the read changes nothing stored. The read filter (BR32) hides rows of a lost
category read.

## Read and mark read

```mermaid
sequenceDiagram
  participant B as Bell (topbar)
  participant API as /api/app/me/notifications
  participant DB as Postgres
  loop every 60 s and on window focus
    B->>API: GET /unread-count
    API->>DB: count where account = token, read_at null, category in readable
  end
  B->>API: GET /?page=1&take=50 (popover open; next page on scroll)
  B->>API: POST /:slug/read (row click, not in act-as)
  API->>DB: updateMany where slug, account = token, category in readable, read_at null → set read_at
  alt 1 row updated
    API-->>B: 200 row; logActivity
  else 0 rows: row exists in scope and is read
    API-->>B: 200 row (first read_at)
  else no row in scope
    API-->>B: 404
  end
  B->>B: navigate /purchase/tracking/$poSlug (payment) or /purchase/delivery/$poSlug (QC count or receive difference)
```

Readable categories come from the token: the category read keys it holds, or every category for a system position.

## Payment cancel

A payment cancel does not change its notifications (A14). The notification points to the PO; the PO Tracking detail
shows the current state.

## Jobs and cross-module calls

| Name | Queue | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| `notifyAccounts` (lib helper, no job) | none | new payment in `recordPurchaseOrderPayment`; a QC count with a Selisih (`notifyCountDifference`, lot-inspection BR34); a QC `Terima Fisik` with a difference (`incoming.receive.service.ts`, [receive-quantity-difference](../qc/receive-quantity-difference/README.md) BR4) | row locks of the caller; `@@unique([account_id, payment_id, type])`, `@@unique([account_id, count_id])`, `@@unique([account_id, receipt_id])` | none: it commits or rolls back with the transaction of its caller (the payment, the count, or the receive) | implemented |
| `notifyAccountsBatch` (lib helper, new, PU5) | `QUEUES.PURCHASE_PAYMENT_REMINDER` (caller's job) | daily reminder job at 08:00 Asia/Jakarta ([payment flow.md](../purchase/payment/flow.md) → Daily reminder job) | Redis `SET NX` lock of the job; `@@unique([po_id, term_slug, due_date, offset_days])` on reminders and `@@unique([account_id, reminder_id])` on notifications | BullMQ `attempts: 3`; one transaction per page of 500 events | planned (`docs/plans/2026-12-28-purchase-payment.md`) |

`notifyAccountsBatch(tx, { type, events: { po_id, source, category }[], required_keys_by_category })` (planned (plan
pending)): one recipient query per category in the batch, then `createMany({ skipDuplicates: true })` per 500 rows. It
takes the keys from the caller and imports no module (A08). `NotificationSource` adds `{ reminder_id: string }`.
`notifyAccounts` stays for the single-event writers.
