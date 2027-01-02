# Payment per term — flow

Status: implemented ([plan](../../../plans/2027-01-02-po-payment-term.md))
The allocation stays one pure function in `@erp/shared` (`payment/payment-allocation.ts`). The service writes its result; the
dialog shows it as the preview (termin-tracking `flow.md#allocation`). This file lists only the changes.

## Term states

```mermaid
stateDiagram-v2
  [*] --> Open: planned term (approval, Ubah PO)
  [*] --> Dormant: created term inserted (BR6)
  Dormant --> Open: its creating payment moves a remainder in
  Dormant --> [*]: replay leaves it at 0 (BR8)
  Open --> PartlyPaid: KEEP underpay (BR5)
  PartlyPaid --> PartlyPaid: next KEEP underpay
  Open --> Closed: paid in full, or MOVE underpay (BR4, BR5)
  PartlyPaid --> Closed: paid in full, or MOVE underpay
  Closed --> Open: replay after a cancel (termin-tracking BR10)
```

`Dormant` exists only inside a transaction or an in-memory run. At rest, a created term always has `amount > 0`.

## Allocation

The steps of `allocatePurchaseOrderPayments`. New parts are marked.

1. Each term starts with `amount = planned_amount`. A term with `planned_amount = 0` starts closed (existing). A created term
   has `planned_amount = 0`, so it starts closed: it is `Dormant`.
2. LEGACY payments pin their term (existing, termin-tracking BR12).
3. MANUAL payments run in record order (`created_at`, then `id`; existing). For each payment, with money `m`:
   1. **Target.** The first open term in `sort_order` is the target. Without an open term, `m` is unallocated (existing).
   2. **Full or over.** While `m` ≥ the remainder of the current open term: close it, subtract, go to the next open term
      (existing, BR4).
   3. **Underpay of the target** (new). `m` > 0 and below the target remainder. The stored choice decides:
      - `KEEP`: the target takes `m` and stays open (BR5).
      - `MOVE` with a later open term: the target closes at its paid total; the remainder goes to the next open term (the
        existing step, BR5). The IDR total stays (termin-tracking BR8).
      - `MOVE` without a later open term, and the payment has a created term: the created term opens with the remainder as
        its `amount` and `target.amount_idr − closed_idr` as its `amount_idr`. The target closes (BR6).
      - `MOVE` without a later open term, no created term, and the payment is the pending payment of the run (option
        `pending_payment_key`): the target closes, and the result reports `new_term` with the remainder (BR6).
      - `MOVE` in any other case: the target takes `m` and stays open, like `KEEP`. The case needs a change of the plan by
        `Ubah PO` first.
      - `null` (a payment from before the release): the existing rule. A later open term takes the remainder; without
        one, the target stays open (BR10).
   4. **Underpay of a later term** (new). Money that passed the target and ends below the remainder of a later term stays on
      that term, which stays open, for `KEEP` and `MOVE` (AC8). A `null` choice keeps the existing rule (BR10).
4. **Output** (new). A created term that no payment opened reports `amount = 0.00`. The percent and the totals ignore it.

A replay after a cancel starts each payment at the earliest open term again (BR2, BR7). A payment that first paid Termin 2 can
then land on Termin 1 with its stored choice (AC15). The stored `first_term_slug` stays as history.

The dialog and the service run the same function. The preview passes its new payment as the pending payment; the record
path passes the new payment before it inserts a created term. Every other run (cancel, `Ubah PO`, the detail read) passes no
pending payment, so it never reports `new_term`.

## Record a payment

One transaction under the PO row lock (existing, D14). New steps are marked.

```mermaid
sequenceDiagram
  participant D as Dialog
  participant S as Service
  participant DB as Postgres
  D->>S: POST payments {amount, paid_on, term_slug, remainder_choice, new_term_due_date, key}
  S->>DB: lock PO row; replay check by key
  S->>S: status, version, paid_on, amount guards (existing)
  S->>DB: read terms and active payments
  S->>S: target = first open term (run without the new payment)
  S->>S: refuse term_slug other than target (422)
  S->>S: choice = KEEP when amount ≥ target remainder
  S->>S: run with the pending payment; new_term? then require due date (422)
  S->>DB: insert payment (remainder_choice)
  S->>DB: insert created term (sort_order max+1, planned 0, due date) when new_term
  S->>DB: reallocate (terms, payments, created links)
  S->>DB: PO payment status, version, change row, production start, notify (existing)
  S-->>D: PO detail + recorded_payment
```

1. Existing guards 1–5 of `api.md` → Error cases.
2. **Target** (new). Run the allocation without the new payment. The first term that is not closed is the target. Refuse
   `term_slug` by rows 6–8 of `api.md`.
3. **Choice** (new). When `amount` ≥ the target remainder, store `KEEP`. Otherwise store the request value (`KEEP` when
   absent).
4. **New term** (new). Run the allocation with the new payment as the pending payment. When it reports `new_term`, require
   `new_term_due_date` and refuse a date before `paid_on` (rows 9–10).
5. Insert the payment with `remainder_choice`.
6. **Created term** (new). When step 4 reported `new_term`, insert the term: a new slug, `sort_order = max + 1`,
   `due_date = new_term_due_date`, `planned_amount = 0`, `amount = 0`, `percent_of_total = 0.01`,
   `created_by_payment_id = <payment id>`.
7. `reallocatePurchaseOrderTerms` (changed): it passes `created_by_payment_key` and `remainder_choice`, and it deletes the
   created terms at 0 (see Cancel). After step 6 the created term has its amount, so nothing is deleted here.
8. The rest is unchanged: `first_term_slug`, the PO version, the change row, the production start at the first payment
   (termin-tracking BR15), and the bell notification.

## Cancel a payment

The existing cancel, plus one step inside `reallocatePurchaseOrderTerms` (BR8):

1. The replay runs without the cancelled payment. The created term of that payment stays `Dormant`, so its amount is 0.
   Another created term can also end at 0 when an earlier cancel moves its creating payment to an earlier term.
2. **Before the update**, the service collects the created terms at 0. When one has an active document
   (`purchase_order_payment_term_documents`, `deleted_at IS NULL`), the transaction fails with 400
   `PAYMENT_TERM_HAS_DOCUMENTS` (`api.md` row 12).
3. It deletes those terms, then updates the other terms with the allocation result (existing single statement, D09).
4. The remainder goes back by itself: the target is open again in the replay (AC10).

The history keeps the cancel (existing change row `PAYMENT_CANCELLED`).
Its `after` adds `removed_terms` (`slug`, `sort_order`, `due_date`, `amount`) for each created term that the cancel deletes. The change row
`PAYMENT_RECORDED` adds `term_slug`, `remainder_choice`, and `created_term` (`slug`, `due_date`, `amount`) when the payment creates one (S14; BE security F2).

## `Ubah PO` and split A/B interaction

Two writers re-base the plan: the new amounts become the planned amounts.

| Writer | Re-base statement | Change |
|---|---|---|
| `Ubah PO` | `amend.service.ts:801-804` | The same statement sets `created_by_payment_id = NULL` |
| PO Revision split A/B (PO A) | `split-ab.apply.shared.ts:257-265` | The same statement sets `created_by_payment_id = NULL` |

After a re-base, a created term is a planned term of the new plan. A later cancel of its creating payment keeps it, like any
planned term. The term lock of `Ubah PO` (paid terms keep amount, due date, and position) is unchanged. Both writers call
`reallocatePurchaseOrderTerms` after the re-base, so no created term at 0 is left.

## Concurrency and idempotency

- Every step runs under the PO row lock (`lockPurchaseOrder`, existing). The new sort order is `max + 1` under that lock, so
  the unique `(po_id, sort_order)` never collides.
- The request hash adds the three new fields (`api.md` → Request hash). The replay returns before step 2, so it never creates
  a second term.
- The deferred total guard (`purchase_order_payments_total_guard`) still checks Σ payments ≤ Σ terms at commit. A created term
  moves money between terms; Σ terms does not change.

## Cross-module reads

| Reader | Effect of a created term |
|---|---|
| Payment reminders (`payment-reminder.service.ts`) | It reads the term rows, so a created term gets reminders by its due date. A deleted created term gets no new reminder; sent reminder rows stay as history |
| Payment list (`purchase/payment/payment.service.ts`) | It lists the created term like any term, by position |
| Term documents (`term-document.service.ts`) | A created term takes documents; a document blocks the cancel that removes the term (BR8) |
| Revision snapshots | A snapshot copies the terms as they are (existing) |
