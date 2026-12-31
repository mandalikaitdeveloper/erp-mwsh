# Payment by amount, Open PO estimate, PO Tracking and PO Delivery — Flow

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

## Slice S2 — Automatic production start (implemented)

```mermaid
sequenceDiagram
  participant UI as Catat Pembayaran dialog
  participant API as POST /purchase/po/:slug/payments
  participant AS as startProductionOnFirstPayment (purchase/internal)
  participant DB as Postgres
  UI->>API: amount, paid_on, note, expected_version, idempotency_key
  API->>DB: lock PO row; replay check; insert payment; allocation (S1)
  API->>AS: tx, PO, payment, actor (only when the PO had no ACTIVE payment before this insert)
  AS->>DB: read PO items, production rows, BR16 history
  AS->>DB: create or update production rows; one change row AUTO_START per row
  API-->>UI: 201 with the PO detail
```

Rules of `startProductionOnFirstPayment(tx, …)` (new, `apps/api/src/modules/application/purchase/internal/`):

1. The caller is `recordPurchaseOrderPayment` (`payment-term.service.ts:94`), inside its transaction and PO row lock
   (D12–D14). It calls the function only for a new payment (never for a replay) when the count of `ACTIVE` payments of
   the PO before the insert is 0 (`LEGACY` rows count). A second payment changes no production row (AC20).
2. Only a PO with status `ORDERED` or `PARTIALLY_RECEIVED` starts (ASSUMPTION A17). A payment on a `RECEIVED` PO starts
   nothing: tracking refuses a first record on a completed PO (`tracking.service.ts:552-554`).
3. Candidate items: PO items with net ordered quantity above 0 (ASSUMPTION A18) whose production row is missing, or has
   stage `WAITING`, `actual_start_date` null, and `actual_finish_date` null (BR15; the last clause was added in the build:
   a row with only an actual finish would break `actual_dates_coherent` and roll the payment back). Other rows keep their values (AC19).
4. Per candidate: stage `IN_PRODUCTION`, `planned_start_date` = `actual_start_date` = `paid_on` (ASSUMPTION A19),
   `production_days` from BR16 (`data.md` → Historical production days), `planned_finish_date` = start + days or null,
   `check_required` = true. A missing row is created with revision 1; an existing row gets revision + 1. `created_by`
   and `updated_by` = the payment actor email.
5. Per changed row: one `purchase_tracking_changes` row: `target` `PRODUCTION`, `operation` `AUTO_START`, `target_id`
   = the production row, `idempotency_key` = a new UUID, `request_hash` = SHA-256 of `AUTO_START`, the payment slug,
   and the PO item id, `actor_id` and `created_by` = the payment actor, `reason` null, `before` (null for a new row),
   `after`, `response` = `after`. The tracking replay never reads these keys: no tracking command sends them.
6. The function never throws a business error. A database error rolls back the payment too (one transaction). The activity line of the payment names the number of
   started rows ("produksi dimulai: N item", BE-SEC-05).
7. A payment cancel does not call it and changes no production row (BR20, AC24).

The payment service imports the function from `purchase/internal` (a shared folder of the purchase module), not from
the tracking feature service (rule S1 of `slices.arch.test.ts`, A08). Slice S4 adds its notification fan-out to the
same transaction after this call (`notification/flow.md`).

## Slice S2 — Production save with days (implemented)

`runSetProduction` (`tracking.service.ts:521`) keeps its lock, revision, replay, and journal steps. Its three
body-driven parts change together (`tracking.service.ts:527-545`, `:559-575`): the normalized values, the request hash,
and the no-change equality check cover `production_days` and the computed `planned_finish_date`, and no longer read a
`planned_finish_date` from the body. Changes:

- It stores `production_days` and writes `planned_finish_date = planned_start_date + production_days`. With
  `production_days` null it writes `planned_finish_date` null, except on a row from before the release whose stored
  `production_days` is null and whose dates the request does not change: that row keeps its stored finish (BR19).
- Every applied save sets `check_required = false` (BR30). A save that changes no stored value but finds
  `check_required` true counts as a change: it clears the flag, raises the revision, and writes a `SET` change row. Then
  the badge goes away when Purchasing only confirms the auto-started values (AC36).

## Slice S2 — Estimated completion (BR14)

The PO list service (`list`, `po.service.ts:444`) reads, after the page query, one grouped query over the page rows:
MIN(`supplier_materials.lead_time`) per PO, joined on the PO supplier and the item `rm_id`, where `lead_time >= 1`.
`estimated_completion_date = po_date + min_lead_time` days (calendar date). No row → null. No screen shows the value since 2026-12-31 (BR14). The
staging back-merge reads `ItemSupplier.lead_time` instead (README → Codebase findings).

## Slice S3 — Timeline status (BR21) (implemented)

A pure function in `@erp/shared` (`packages/shared/src/purchase/tracking/`), so the list and any later reader agree.
Input: `planned_start_date` (start), `planned_finish_date` (ETA), `actual_finish_date` (ATA), today (Asia/Jakarta,
`jakartaDay`). Output: status and `days_left`.

1. ATA set → `FINISHED`, `days_left` null.
2. No ETA → null status, `days_left` null.
3. today > ETA → `OVERDUE`.
4. start set and today < start → `NOT_STARTED`.
5. ETA − today ≤ 7 → `NEAR_FINISH`.
6. start set and today ≥ start + (ETA − start) / 2 → `FOLLOW_UP`.
7. Else `IN_PRODUCTION`.

`days_left` = ETA − today in whole days for steps 3–7 (negative when late). The half point uses decimal days: start
2027-03-01, ETA 2027-03-31 gives 2027-03-16 (AC25). Without a start, steps 4 and 6 do not apply.

## Slice S3 amendment — Finish and arrival status (BR33, BR34) (implemented)

A pure function in `@erp/shared` (`purchaseTrackingArrival(eta, ata)`): both dates set → `days` = ATA − ETA in calendar days, and
`status` = `ON_TIME` (0), `LATE` (> 0), or `EARLY` (< 0); otherwise null. The production list calls it with `planned_finish_date` and
`actual_finish_date`; the delivery list with `eta_date` and `arrived_on`; the web detail with the same pairs. The workbook formulas
(ATA − start against the days) give the same number, because ETA = start + days. A stored legacy ETA counts as the ETA (AC48).

## Amendment S3-B — server-set dates (BR35)

`runSetProduction`, under its existing lock and revision:
1. Start: keep a stored `planned_start_date`; when it is empty and `production_days` is set, set it to today (Asia/Jakarta, `jakartaDay`).
   `actual_start_date` takes the start when it is empty.
2. `planned_finish_date` = start + days (BR17); null without days.
3. `finished: true` with an empty ATA: `actual_finish_date` = today; the stage becomes `READY_TO_SHIP` when it is earlier (A22).
   `finished: false`: `actual_finish_date` = null and the stage back to `IN_PRODUCTION` (A21). Absent: unchanged. "Today" is always
   `jakartaDay(now)`; the service takes `now` from the caller so tests freeze it. Today before the start answers 422 (a legacy future start).
4. The normalized values, the request hash, and the equality check include `finished`.

`runCreateShipment` sets `shipped_on` = `jakartaDay(now)` before the document and quantity checks (a shipment with documents needs a ship
date) and `eta_date` = ship date + `transit_days`; `runUpdateShipment` never changes `shipped_on`
(a legacy row without one keeps it empty; then `transit_days` stays refused as before).

## Amendment S3-C — shipment guards (BR36, BR37)

`runCreateShipment` and `runUpdateShipment`, under their existing lock, before any write:
1. BR36 (skipped after `Terima Fisik`, BR6): count the active documents the save leaves (kept + added − removed). Zero → 422
   `documents`. Destination empty → 422 `destination_warehouse_slug`. Both guards run before any file upload (A27).
2. BR37: load the production rows of the PO items in the request. For each item whose quantity is new or higher than stored, an empty
   `actual_finish_date` (or no row) → 422 at that item. Stored quantities that do not rise pass.
3. The QC incoming sync of shipment-arrival BR2 then always runs on save.

## Slice S3 — PO Tracking list query (BR22–BR24) (implemented)

One read snapshot (`readSnapshot`, `tracking.service.ts:184`) runs two tagged-template SQL statements over one CTE:

1. Scope: PO status `ORDERED` or `PARTIALLY_RECEIVED`, supplier category in the readable categories intersected with
   the filter (`readableCategories`, `tracking.service.ts:166-170`), search on PO number, RM code, or RM name.
2. Per PO item: net ordered = ordered − cancelled; shipped = Σ quantity on shipments with `shipped_on` set;
   outstanding = shipped − net; keep outstanding < 0.
3. Statement A: the page rows, `ORDER BY po_date ASC, po.id ASC, item order ASC`, `LIMIT take OFFSET skip`, with the
   production row. Statement B: `COUNT(*)`, distinct PO, distinct supplier, and the absolute value of Σ outstanding per unit over the CTE.
4. The service maps the rows and runs the BR21 function with today.

Raw SQL uses `Prisma.sql` tagged templates only (rules: no `$queryRawUnsafe`). The page and the totals share the
snapshot, so a total never disagrees with the rows of the same response.

## Slice S3 — Delivery list query (BR25) (implemented)

Prisma `findMany` on `purchase_tracking_shipments` with the PO scope (`supplierCategoryWhere`, status not `DRAFT` or
pending approval, as the tracking detail), the tab filter, the search, and `_count` of items. `count` in the same
snapshot. `status` and `late_days` are computed in the service with today (Asia/Jakarta).

## Slice S3 — Shipment save with transit days (BR26) (implemented)

`runCreateShipment` and `runUpdateShipment` keep their lock, BR31 quantity check, replay, and journal steps. Changes:

- `transit_days` needs `shipped_on` (422 at `transit_days`, "Isi Tanggal Kirim terlebih dahulu.").
- When both are set, the server writes `eta_date = shipped_on + transit_days`.
- PATCH matrix. "Effective" = the value in the body when the body has the field, else the stored value.

  | Effective `shipped_on` | Effective `transit_days` | Result |
  |---|---|---|
  | set | set | `eta_date = shipped_on + transit_days` (recomputed on any change of either) |
  | set | null, and the body sends `transit_days: null` | `eta_date` = null |
  | set | null, stored null, body omits it (a row from before the release) | `eta_date` keeps its stored value (BR27); the sheet shows it with "(data lama)" |
  | null | set | 422 at `transit_days` ("Isi Tanggal Kirim terlebih dahulu."), nothing stored |
  | null | null | `eta_date` = null when the body clears `shipped_on`; else unchanged |

- POST follows the same rules with "effective" = the body value.
- The request hash of the replay (`executeCommand`) covers the normalized body, so `transit_days` is part of it.
- The contract lock keeps `eta_date` as an optional request field so no caller breaks during the build (plan N1). The
  service ignores a sent `eta_date` from the first `be-s3` task on. Plan task T40 removes it from both requests after the
  tracks merge; then a body with `eta_date` gets 422 (strict). The only caller is the web shipment sheet.
