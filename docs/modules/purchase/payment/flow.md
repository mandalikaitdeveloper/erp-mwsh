# Purchase — Purchase Payment (slice PU5) — Flows

Status of every item: planned (`docs/plans/2026-12-28-purchase-payment.md`). Rules: [README.md](README.md). Endpoints: [api.md](api.md). Tables:
[data.md](data.md).

## Status lifecycle

The term status is derived on every read from today (Asia/Jakarta), `due_date`, `amount`, and `paid_amount`. It is never
stored and writes no log (BR3, BR16). One shared pure function decides it for the API and the web tests:
`derivePaymentTermStatus` in `packages/shared/src/purchase/payment/` (api.md → Contract changes). Days are compared as
calendar days (`jakartaDay`, `apps/api/src/lib/business-day.ts:9`), never as timestamps.

```mermaid
stateDiagram-v2
  [*] --> NOT_SCHEDULED: listed PO without terms (BR1)
  NOT_SCHEDULED --> SCHEDULED: terms added (PO form or amend, PU1/PU3)
  [*] --> SCHEDULED: due_date - today > 7
  SCHEDULED --> UPCOMING: due_date - today <= 7 (time)
  UPCOMING --> DUE_TODAY: today = due_date (time)
  DUE_TODAY --> OVERDUE: today > due_date (time)
  SCHEDULED --> PAID: remaining = 0 (payment)
  UPCOMING --> PAID: remaining = 0 (payment)
  DUE_TODAY --> PAID: remaining = 0 (payment)
  OVERDUE --> PAID: remaining = 0 (payment)
  PAID --> SCHEDULED: payment cancelled or amend (remaining > 0 again)
  PAID --> UPCOMING: payment cancelled (remaining > 0 again)
  PAID --> OVERDUE: payment cancelled after the due date
  OVERDUE --> UPCOMING: amend moves due_date later
```

Order of the test (BR3): remaining = 0 → `PAID`; else today > due → `OVERDUE`; else today = due → `DUE_TODAY`; else
due − today ≤ 7 → `UPCOMING`; else `SCHEDULED`. A PO without terms is `NOT_SCHEDULED`. Every move above comes from an
existing write (payment, cancel, amend) or from the calendar; PU5 adds no write that changes a term.

Flags beside the status (not states): `partially_paid` when 0 < `paid_amount` < `amount` (BR20); `missing_invoice`
when no active `SUPPLIER_INVOICE` document exists and the status is `UPCOMING`, `DUE_TODAY`, `OVERDUE`, or
`paid_amount` > 0 (BR9).

The payment allocation does not change: a payment fills the terms in order and an underpayment moves the remainder to
the next term (termin-tracking BR1–BR10). So `partially_paid` stays only on the last touched term (README weak point 5).

## Main flow — read the page

```mermaid
sequenceDiagram
  actor P as Purchasing
  participant W as apps/web /purchase/payment
  participant A as API purchase/payment
  participant DB as Postgres
  P->>W: open menu (or bell reminder)
  W->>A: GET /summary?filters&set
  W->>A: GET /terms?filters&set&status&page=1&take=50
  A->>A: requirePerm(payment:read), requireAnyPerm(category reads), validate 400
  A->>DB: tagged SQL over listed PO in readable categories (D04, S05)
  DB-->>A: rows and sums
  A-->>W: 200 (status and flags derived with today)
  P->>W: scroll to the end
  W->>A: GET /terms?...&page=2
```

1. The route checks `purchase:payment:read` and one category read key; else 403 (BR17, AC24).
2. The service builds the readable category list from the token (as `notification.service.ts:29-31`) and intersects it
   with `category`. An empty list gives an empty result (AB1).
3. One request reads "today" once. `/summary` and `/terms` use the same filter builder, so a card and the list never
   disagree on the set (BR22, BR23).
4. The PO category comes from the supplier (`derivePurchaseOrderCategory`, `purchase-order.shared.ts:133-138`). The SQL
   filter uses the same supplier fields, so a filter never needs a category column on `purchase_orders`.
5. Each read is one statement per result part (rows; count; sums). No query runs inside a loop over rows (D09).

## Record a payment from the page

1. The row button `Catat Pembayaran` loads `GET /api/app/purchase/po/:slug`.
2. The existing dialog sends `POST /api/app/purchase/po/:slug/payments` with `expected_version` and
   `idempotency_key` (termin-tracking flow; BR18). PU5 changes no rule of the write.
3. On success the web invalidates `summary`, `terms`, `payments`, `forecast`, and the PO detail. The new status shows on
   the next read.
4. The payment fan-out `PO_PAYMENT_RECORDED` is unchanged (notification flow → Fan-out).

## Invoice upload

`POST /api/app/purchase/po/:slug/payment-terms/:term_slug/documents` (owner: `purchase/po/term-document/`). Changes to
`uploadTermDocument` (`term-document.service.ts:35-83`):

```mermaid
sequenceDiagram
  participant C as Client (side panel)
  participant S as term-document.service
  participant S3 as S3
  participant DB as Postgres
  C->>S: multipart + idempotency_key
  S->>DB: find (po_id, uploaded_by, key)
  alt row exists
    S-->>C: same hash → 201 first row (replayed) / other hash → 409
  else new
    S->>S: prechecks (status, term, limit, BR11 fields, file)
    S->>S3: putObject(new key)
    S->>DB: tx: lockPurchaseOrder, find key again, prechecks again, create row, change row
    alt key found under the lock
      S->>S3: deleteObject(new key)
      S-->>C: same hash → 201 first row / other hash → 409
    else created
      S-->>C: 201 new row
    end
  end
```

1. Hash: SHA-256 of the JSON tuple `[term_slug, document_type, title, invoice_number, invoice_date, file_sha256]`
   (L267). `file_sha256` is computed from the buffer the service already reads (`term-document.service.ts:51`).
2. Replay check first, outside the lock: a replay needs no S3 write and passes even at the 30-document limit.
3. BR11 checks before S3: `invoice_number` and `invoice_date` present for `SUPPLIER_INVOICE`; `invoice_date` ≤
   `jakartaDay(now)`. A failure answers 422 at the field and stores nothing (AC28).
4. Lock: `lockPurchaseOrder` (`SELECT … FOR UPDATE` on the PO row) serializes uploads of one PO (D14). Under it the
   service reads the key again. Two parallel requests with one key: the second waits, finds the first row, deletes its
   own S3 object, and replays. The unique key `(po_id, uploaded_by, idempotency_key)` is the DB backstop (D13): a P2002
   leads to the same replay path.
5. Cleanup without a lock: the S3 object is written before the transaction. Every failure path deletes it (existing
   `deleteObject` in `catch`, `term-document.service.ts:79-81`). The plan tests the replay path and the 409 path for the
   delete (L233).
6. The service returns `{ document, replayed }`. The controller writes `logActivity` only when `replayed` is false.

## Jobs and cross-module calls

### Daily reminder job (BR12–BR15, BR21)

| Item | Value |
|---|---|
| Queue | `QUEUES.PURCHASE_PAYMENT_REMINDER` = `${prefix}purchase-payment-reminder` (`apps/api/src/config/queue.ts`, J07) |
| Files | `apps/api/src/modules/application/purchase/payment/reminder/payment-reminder.{queue,worker,service}.ts` (pattern: `item/retention/item-retention.{queue,worker,service}.ts`) |
| Schedule | repeatable job, `pattern: "0 8 * * *"`, `tz: "Asia/Jakarta"`, fixed `jobId: "purchase-payment-reminder-cron"` (J09, J03); every day, weekends included (A2) |
| Retry | `attempts: 3`, exponential `backoff` 60 s (J05); `removeOnComplete` and `removeOnFail` as item retention |
| Payload | `{}`; the worker rejects anything else with a strict schema (J04, J06) |
| Lock | Redis `SET purchase-payment-reminder <token> EX 1800 NX`; released in `finally` with compare-and-delete (as `item-retention.queue.ts`). A second run that does not get the lock returns `skipped` |
| Registration | `src/worker.ts`: `attachWorkerLogging(QUEUES.PURCHASE_PAYMENT_REMINDER, createPurchasePaymentReminderWorker())` and `bootstrapPurchasePaymentReminder()` (J01); the API process never runs it |
| Concurrency | 1 |

Run (`runPaymentReminders(now)`):

1. `today = jakartaDay(now)`.
2. Select candidate terms in pages of 500 by `(po_id, term id)` keyset: PO in `MUTABLE_ORDERED_PO_STATUSES`,
   `deleted_at` null (A3); `amount > paid_amount`; `due_date <= today + 7` (SQL: `"due_date" <= ${today}::date + 7`).
   The predicate has no lower bound on `due_date`: it keeps every overdue unpaid term of any age (d ≥ 1, so H+8, H+15,
   … stay reachable, BR12) and every future term due in 7 days or less (d ≥ −7). A term due later than 7 days (d < −7)
   has no stage yet and is not read. Each row carries `term_number` (row number by `sort_order` over all terms of the
   PO), the supplier fields for the category, the currency, and `missing_invoice` (BR9 at run time, BR21). An old
   overdue term is read every day, but the reminder unique key writes its stage once (step 4), so paging and stage
   deduplication do not change.
3. For each row compute `d = today - due_date` and the latest reached stage (BR12, BR14):

   | `d` | `offset_days` |
   |---|---|
   | −7 ≤ d < −3 | −7 |
   | −3 ≤ d < −1 | −3 |
   | d = −1 | −1 |
   | d = 0 | 0 |
   | d ≥ 1 | 1 + 7 × floor((d − 1) / 7) |

   Examples: AC12 (8, 12, 14, 15 Jan → −7, −3, −1, 0); AC16 (13 Jan, d = −2 → −3, once); AC21 (16 Jan → 1; 17–22 Jan → 1
   again, no row; 23 Jan → 8; 30 Jan → 15).
4. One transaction per page (D03):
   1. `INSERT INTO purchase_order_payment_reminders … SELECT … FROM unnest(…) ON CONFLICT (po_id, term_slug, due_date, offset_days) DO NOTHING RETURNING id, po_id, category`
      (tagged template, D04). Only new events return.
   2. `notifyAccountsBatch(tx, { type: "PO_PAYMENT_TERM_REMINDER", events, required_keys_by_category })`, new in
      `src/lib/notification.ts` (A08: the caller passes the keys `[purchase:payment:read, purchase:po:<category>:read]`).
      It runs one recipient query per category in the page (at most 3) and one `createMany({ skipDuplicates: true })`
      per 500 rows (D09).
5. Log the counts (`logger.info`: candidates, new events, notifications). No activity row (BR16).

Recipients (BR15): active accounts whose role holds both keys explicitly; a suspended or soft-deleted user never
receives (same filter as `notifyAccounts`, `notification.ts:30-39`). No actor exists, so nobody is excluded. A system
position is not a recipient for that reason alone (notification README → Clarifications).

Idempotency and races (BR13, AC14, AB3):

- Same day again: the reminder unique key returns no new event, so no notification.
- Two runs together: the Redis lock lets one run. When the lock expires during a long run, the unique keys of
  reminders and notifications still keep one row each.
- A retry after a failed page: the page transaction rolled back, so its events and notifications are written once by
  the retry.

Stale snapshot (no PO lock, L233): the job reads terms without `lockPurchaseOrder`. A payment that commits during the run
can be missed: the reminder then shows the remaining before that payment. No cleanup is needed: the row is a message,
the next run reads the new remaining, and a term with remaining 0 gets no more stage (AC13, AC22). The plan tests that a
payment before the run stops the stage.

"Previous run" reads (L368): the job reads only the unique key of `purchase_order_payment_reminders`. No code updates or
deletes reminder rows (data.md → Delete strategy); only test cleanup deletes them.

### Cross-module calls

| Caller | Callee | Call | Reason |
|---|---|---|---|
| `purchase/payment/payment.service.ts` | `purchase/internal/purchase-order.shared.ts` | `MUTABLE_ORDERED_PO_STATUSES`, `derivePurchaseOrderCategory` | listed statuses (BR1) and category from the supplier |
| `purchase/payment/payment.service.ts` | `packages/shared/src/purchase/payment/` | `derivePaymentTermStatus`, flags | one status rule (BR3, BR9, BR20) |
| `purchase/payment/reminder/payment-reminder.service.ts` | `src/lib/notification.ts` | `notifyAccountsBatch` (new) | bell fan-out (BR15) |
| `purchase/payment/reminder/payment-reminder.service.ts` | `src/lib/business-day.ts` | `jakartaDay` | the Jakarta calendar day |
| `me/notification/notification.service.ts` | reminder rows through `reminder_id` | select of the reminder snapshot; scope filter adds `purchase:payment:read` for reminder rows | notification delta |
| `purchase/po/term-document/term-document.service.ts` | – | invoice fields and replay (above) | BR11, S11 |
| `apps/web/src/features/purchase/payment/` | `apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx` and the side panel `Tambah Dokumen` | reuse of components (no service import across features: the payment feature calls its own service, and the PO components keep the PO service) | BR18 |

The web reuse crosses a feature folder through components and hooks only. FA03 allows it
(`.agents/skills/frontend-dev-flow/references/rules.md:48`: another feature's queries, hooks, labels, types, and
components may be imported; its `.service.ts` may not; machine check FS1, `:26`). The dependency stays one way:
`purchase/payment` → `purchase/po`, never back.
