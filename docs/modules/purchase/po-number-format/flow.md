# PO number format per PO category — Flows

Status: implemented ([plan](../../../plans/2026-12-02-po-number-format.md))

No new status and no new transition. The PO lifecycle and the change block stay as in
[po-number-edit/flow.md](../po-number-edit/flow.md). This file replaces its number steps.

## Number series of a PO

One internal function gives the series of a PO from its supplier and the configuration (BR2, BR7):

| PO category | Series |
|---|---|
| `IMPORT` | prefix `POI`, general format, series key `POI:<YYYYMMDD of the PO date>` |
| `LOCAL` | prefix `POL`, general format, series key `POL:<YYYYMMDD of the PO date>` |
| `FRAGRANCE`, fragrance prefix set | that prefix, fragrance format, series key `<prefix>:<YYYY of the PO date>` |
| `FRAGRANCE`, no fragrance prefix | none: every step that needs a new number answers 409 (BR8) |

The category comes from `derivePurchaseOrderCategory`
(`purchase/internal/purchase-order.shared.ts:85`). The series is read when a number is given
(ASSUMPTION A3).

## Allocation of an automatic number

One internal function, used by approve, submit, and the change action. It changes no PO status.

```mermaid
sequenceDiagram
    participant S as Caller
    participant Q as purchase_order_number_sequences
    participant R as purchase_order_numbers
    S->>S: series of the PO, none gives 409 PURCHASE_FRAGRANCE_PREFIX_NOT_SET
    S->>Q: INSERT the row of the series key ON CONFLICT DO NOTHING, then SELECT FOR UPDATE
    Q-->>S: last_value
    S->>R: lowest value from last_value + 1 to 999 that no row of the series key holds, one query
    alt no free value
        S-->>S: 409 PURCHASE_ORDER_NUMBER_EXHAUSTED, the transaction rolls back
    else value found
        S->>Q: last_value = value
        S-->>S: return the built number
    end
```

The caller then writes `po_number`. The registry trigger inserts the registry row, and the guard
checks it ([data.md](data.md)).

## Approve and submit with the PO approval off

The existing steps stay, in the order of the service. Only the number step is new.

| Step | Approve (`approval.service.ts:276-297`) | Submit (`approval.service.ts:127-226`) |
|---|---|---|
| 1 | Lock the PO and its supplier; check the `approve` key | Take the shared policy lock; lock the PO and its supplier; check the `order` key |
| 2 | Look up the replay | Look up the replay |
| 3 | Check the status (`PENDING_APPROVAL`) and the version; check the creator and submitter rule | Check the policy revision, the status (`DRAFT`), and the version; with the PO approval off, check the `publish` key |
| 4 | Lock the lines; run the publish checks (RM rows, then work order rows) | Lock the lines; run the publish checks; check the PO date rule |
| 5 | Mark the approval `APPROVED`; check the PO date rule (`approval.service.ts:69-70`) | Update the PO to `PENDING_APPROVAL` (version + 1); write the approval row and the `SUBMITTED` change row; with the PO approval off, check the PO date rule |
| 6 | The allocation above; update the PO to `ORDERED` with the number (version + 1); write the `APPROVED` change row | With the PO approval off: the allocation above; update the PO to `ORDERED` with the number (version + 1); write the `APPROVED` change row |
| 7 | Store the replay; the controller writes one activity log, none on a replay | Same |

So approve moves the version by 1 and submit with the PO approval off by 2. A 409 in step 6 rolls
back every write of the transaction: the status, the version, the approval rows, the change rows,
the registry, and the sequence row (AC12, AC51).

## Change action (amend with `po_date` or `po_number_change`)

One transaction, in this order:

1. Lock the PO and its supplier (`lockPurchaseOrder`). Check the amend key of the category.
2. Look up the replay of the `idempotency_key` (BR17). A stored request returns its first
   response; the same key with another body gets 409 `IDEMPOTENCY_CONFLICT`.
3. Check the status and `expected_version`.
4. Lock the PO lines (`lockPurchaseOrderItems`).
5. When `po_date` or `po_number_change` is sent: check the change block (BR15), that `AUTOMATIC`
   has no date change (AC41), and the PO date rule. When the PO date moves to another month and
   the PO source is not `MANUAL`, run the active-PO-per-RM rule of the new month
   (`amend.service.ts:70-75`); it locks the RM rows in id order (`po/po.service.ts:1333-1349`).
6. The other amend steps: line quantities (they lock the allocated work orders), prices (a price
   sync locks the `supplier_materials` rows), charges, terms, and the new status that the
   quantities give.
7. The number step below. It is the last row lock of the amend (D14, AB10).
8. Update the PO with the number and the status of step 6. The registry trigger retires the old
   number; the guard checks the new one.
9. Write the `AMENDED` change row, bump `version`, write the activity log in the transaction
   (`logActivityForTransaction`, the pattern of `po/receipt/receipt.service.ts:491`), and store the
   replay row with the response.
10. The controller writes no second log: it calls `logActivity` only when the service did not log
    and the call is not a replay (the pattern of `po/receipt/receipt.controller.ts:25`, R002).

Number step:

```mermaid
flowchart TD
    A[Number step] --> B{po_number_change}
    B -->|MANUAL| M[Build the number from the series, the new PO date, and the 3 digits]
    M --> M0{Built number equals the current number}
    M0 -->|yes| K[No number change]
    M0 -->|no| M1[Lock the sequence row of the target series]
    M1 --> M2{Another PO holds this value in this series, or the text is a retired number of this PO}
    M2 -->|yes| E1[409 Nomor PO sudah dipakai]
    M2 -->|no| W0[Number = built number, last_value unchanged]
    B -->|AUTOMATIC| C{Stored number conforms to the stored PO date}
    C -->|yes| E2[422 Nomor PO sudah sesuai format]
    C -->|no| N[Allocation: next automatic number, last_value moves]
    B -->|not sent| D{PO date moves to another day}
    D -->|no| K
    D -->|yes, POI or POL| N
    D -->|yes, fragrance| F{Stored number has the fragrance format of this prefix and the year stays}
    F -->|no| N
    F -->|yes| G[Lock the sequence row of the target series]
    G --> G1{Another PO holds the value in the year, or the new text is a retired number of this PO}
    G1 -->|yes| N
    G1 -->|no| W1[Number = stored value with the new date, last_value unchanged]
```

- The target series is the series of the PO with the period of the new PO date.
- A PO with no series (a `FRAGRANCE` PO, no fragrance prefix) gets 409 in every branch except
  "No number change".
- When the number step makes no change and no other field changes, the existing "Tidak ada
  perubahan" rule applies (AC43).

## Detail read

`GET /:slug` adds `number_series` from the same series function, with no extra query: the
supplier is already loaded.

## Lost answer in the PO detail (BR17, DS-M07, FS12)

`PurchaseOrderDetailPage` (`apps/web/src/features/purchase/po/components/po-detail-page.tsx`)
owns one command attempt slot per PO, above its loading, error, and read-access branches (ADR
0015 §8). Three commands use it: the amend of the "Ubah PO" sheet, approve, and submit. An
attempt names its command.

- The hook claims the slot with the key and the payload before the send. The service call opts
  in to the lost-answer error of `apiFetch` and reads the identity at the send (ADR 0015 §6).
- A lost answer keeps the sheet or the dialog open and read-only, with the uncertain state.
  "Kirim Ulang" sends the same key and body.
- While the slot is taken, the write actions of the other two commands are hidden.
- The slot ends with a confirmed outcome, a confirmed close ("Tutup" in "Tutup tanpa memastikan
  status?"), a navigation away, a reload, or an identity change.

Recovery when the form is not on screen (the pattern of `tracking-detail.tsx:100-104`, `:227-231`):

| Branch of `PurchaseOrderDetailPage` | What the page shows while the slot holds an attempt |
|---|---|
| PO loaded, form closed or hidden by a refetch | Warning notice "Status penyimpanan PO belum pasti." with "Buka Form"; it opens the command in the state of the slot (AC65) |
| Loading or refetching | The same notice without PO data; "Periksa Akses" is disabled while the detail loads |
| Load error, a 403 or 404 answer, or a denial of the client capability check | The same notice without PO data, with "Periksa Akses": it refetches the detail (AC72, AC73) |
| A first send that the server rejected and no form has shown yet | Notice "Penyimpanan PO ditolak. Buka form untuk melihat alasannya." with "Buka Form" |

The client capability check (`po-capability-guard.tsx:135-139`) throws a 403 to the route error
boundary, which would unmount the page and lose the slot. While the slot holds an attempt, the page
reads the capability result without the throw and renders the denial branch above. Without an
attempt, the guard keeps its behavior.

The client permissions come from the start of the session: a refetch of `/me` replaces only
`features` (`apps/web/src/features/auth/auth.store.ts:96-107`). So when "Periksa Akses" gets the
detail from the server but the client check still denies it, the notice says "Akses Anda berubah.
Muat ulang halaman untuk melihat PO ini." with "Muat Ulang Halaman". A reload ends the attempt
(ADR 0015 §8). The reloaded detail shows the current PO data, not the result of one attempt. A new
send with an old version cannot repeat a write that succeeded: the status check or the version
check rejects it first (`approval.service.ts:131-140`). A permission refresh inside the session is
an auth change outside this design.

A resend is blocked after an identity change, or after a 401, 403, or 404 answer to a resend
(ADR 0015 §5). Then the form hides "Kirim Ulang" and shows the blocked reason of the outcome layer,
as the tracking sheet does.

A resend answer ends the uncertain state only for a code that the server raises after its replay
lookup and that nothing before it raises (ADR 0015 §7):

| Command | Codes that end it | Codes that keep it uncertain |
|---|---|---|
| Amend | `STALE_PURCHASE_ORDER_VERSION`, `PURCHASE_ORDER_NUMBER_TAKEN`, `PURCHASE_ORDER_NUMBER_EXHAUSTED`, `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`, `AMEND_CURRENCY_PAID_TERM_EXISTS`, `AMEND_CURRENCY_REQUIRES_ALL_PRICES`, `AMEND_CURRENCY_REQUIRES_CHARGES`, `AMEND_PAYMENT_TERMS_REQUIRED`, `AMEND_RATE_PAID_TERM_EXISTS`, `AMEND_TOTAL_BELOW_PAID`, `PURCHASE_EXCHANGE_RATE_CHANGED`, `PURCHASE_EXCHANGE_RATE_UNAVAILABLE`, `PO_DISCOUNT_EXCEEDS_SUBTOTAL`, `PO_CHARGE_CHOICE_CONFLICT`, `PAID_PAYMENT_TERM_LOCKED`, `PAID_PAYMENT_TERM_AMOUNT_LOCKED`, `PAYMENT_TERMS_TOTAL_MISMATCH`, `PAYMENT_TERMS_EXCEED_TOTAL`, `PAYMENT_TERM_HAS_DOCUMENTS` (added after CODE branch r1 WB1-1) | `UNAUTHORIZED` (401), `FORBIDDEN`, `NOT_FOUND`, 429, `VALIDATION_ERROR`, `IDEMPOTENCY_CONFLICT` |
| Approve | `STALE_PURCHASE_ORDER_VERSION`, `PURCHASE_ORDER_INVALID_STATUS`, `PO_INCOMPLETE` (the dialog shows the server message in its `Alert`; the approve dialog has no checklist, `approve-dialog.tsx:64-67`), `WORK_ORDER_ALLOCATION_OVERFLOW`, `PO_DISCOUNT_EXCEEDS_SUBTOTAL`, `PURCHASE_ORDER_NUMBER_TAKEN`, `PURCHASE_ORDER_NUMBER_EXHAUSTED`, `PURCHASE_FRAGRANCE_PREFIX_NOT_SET` | the same as amend. The creator and submitter refusal is `FORBIDDEN`, the code of the permission refusal before the replay, so it keeps the state uncertain |
| Submit | `STALE_PURCHASE_ORDER_VERSION`, `PURCHASE_ORDER_INVALID_STATUS`, `STALE_PURCHASE_APPROVAL_POLICY_REVISION` (the existing policy confirmation flow then runs), `PO_INCOMPLETE` (the existing checklist of `submit-dialog.tsx:91-97` then runs), `WORK_ORDER_ALLOCATION_OVERFLOW`, `PO_DISCOUNT_EXCEEDS_SUBTOTAL`, `PURCHASE_ORDER_NUMBER_TAKEN`, `PURCHASE_ORDER_NUMBER_EXHAUSTED`, `PURCHASE_FRAGRANCE_PREFIX_NOT_SET` | the same as amend; the missing `publish` key is `FORBIDDEN` |

Before the build, the plan checks each code of the first column against the service: raised after
the replay lookup, and by nothing before it.

Tests per write hook (FQ08), for each of the three hooks (amend, approve, submit):

1. A server rejection: the form unlocks; no uncertain state.
2. A commit whose answer is lost, then "Kirim Ulang" with the same key and payload: the replayed
   answer and one confirmed success.
3. A rejected resend (429, generic 422) that keeps the uncertain state.
4. An identity change before a resend, also for a send that waited offline: no request goes out.
5. A confirmed success whose refresh fails or stays paused: the success toast and the warning
   notice "PO tersimpan. Data terbaru gagal dimuat." with "Muat Ulang" (AC68).
6. A denial of the client capability check during an attempt: the page stays mounted with the
   notice and "Periksa Akses" (AC73).

## Removed with this change

The PO path of `purchase_document_sequences`: `lockPurchaseDocumentSequence` and
`takePurchaseDocumentNumber` for `PO`, `raisePurchaseDocumentSequence`, `fourDigitPoNumber`,
`manualNumberSequence`, and `assertManualNumberMonth` have no caller after this change. The
Purchase receipt path (`nextPurchaseReceiptNumber`) stays.

## Jobs and cross-module calls

| Caller | Callee | Change |
|---|---|---|
| `purchase/po/approval` | the allocation in `purchase/internal/` | Issues the number of the PO series instead of `PO-YYYYMM-NNNNNN` |
| `purchase/po/amend` | the allocation; the replay helpers (moved to `purchase/internal/`) | The number step and the replay above |
| `purchase/po` (detail) | the series function | Adds `number_series` |
| `purchase/internal` | `@erp/shared` number functions, `config/env` | Builds and parses numbers; reads the fragrance prefix |
| `integration/purchase-order`, `qc`, `forecast/rm`, tracking, print | read `po_number` | No change |
| `qc/incoming`, `purchase/po/receipt` | `nextPurchaseReceiptNumber` | No change |

The replay helpers (`decisionRequestKey`, `findDecisionReplay`, `storeDecisionRequest`) move from
`purchase/po/approval/decision-request.shared.ts` to `purchase/internal/`, with an `amend` action
and an amend key function. Then the amend service imports no file of the approval feature (A02).
The approval service keeps its behavior and imports them from the new place.

No BullMQ job.
