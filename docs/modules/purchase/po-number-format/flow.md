# PO number format per PO category — Flows

Status: planned (plan pending)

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

The existing steps stay, in their order: lock the PO and its supplier, check the keys, look up
the replay, check the status and the version, check the creator and submitter rule (approve),
write the approval and the `SUBMITTED` change row (submit), lock the lines, run the publish checks
(they lock the RM rows and the work order rows). Then the allocation above, then the PO update to
`ORDERED` with the number. A 409 rolls back every write of the transaction: the status, the
version, the approval rows, the change rows, the registry, and the sequence row (AC12, AC51).

## Change action (amend with `po_date` or `po_number_change`)

One transaction, in this order:

1. Lock the PO and its supplier (`lockPurchaseOrder`). Check the amend key of the category.
2. Look up the replay of the `idempotency_key` (BR17). A stored request returns its first
   response; the same key with another body gets 409 `IDEMPOTENCY_CONFLICT`.
3. Check the status and `expected_version`.
4. Lock the PO lines (`lockPurchaseOrderItems`).
5. When `po_date` or `po_number_change` is sent: check the change block (BR15), that `AUTOMATIC`
   has no date change (AC41), the PO date rule, and the active-PO-per-RM rule of a moved PO with
   WO lines (it locks the RM rows in id order, `po/po.service.ts:1333-1349`).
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
owns one command attempt slot per PO, above its loading and error switch (ADR 0015 §8). Three
commands use it: the amend of the "Ubah PO" sheet, approve, and submit. An attempt names its
command.

- The hook claims the slot with the key and the payload before the send. The service call opts
  in to the lost-answer error of `apiFetch` and reads the identity at the send (ADR 0015 §6).
- A lost answer keeps the sheet or the dialog open and read-only, with the uncertain state.
  "Kirim Ulang" sends the same key and body.
- While the slot is taken, the other two commands are hidden on the page.
- When a refetch hides the sheet or the dialog (for example the PO left `ORDERED`), the page
  shows a warning `Alert` with "Buka Form". It opens the command in the state of the slot.
- The slot ends with a confirmed outcome, a confirmed close ("Tutup" in "Tutup tanpa memastikan
  status?"), a navigation away, a reload, or an identity change.

A resend answer ends the uncertain state only for a code that the server raises after its replay
lookup (ADR 0015 §7):

| Command | Codes that end it | Codes that keep it uncertain |
|---|---|---|
| Amend | `STALE_PURCHASE_ORDER_VERSION`, `PURCHASE_ORDER_NUMBER_TAKEN`, `PURCHASE_ORDER_NUMBER_EXHAUSTED`, `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`, and the existing amend codes (`AMEND_*`, `DISCOUNT_*`) | 401, 403, 404, 429, `VALIDATION_ERROR`, `IDEMPOTENCY_CONFLICT` |
| Approve, submit | `STALE_PURCHASE_ORDER_VERSION`, the invalid-status code, `PURCHASE_ORDER_NUMBER_TAKEN`, `PURCHASE_ORDER_NUMBER_EXHAUSTED`, `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`, the creator and submitter refusal | 401, 403 before the replay, 404, 429, `VALIDATION_ERROR`, `IDEMPOTENCY_CONFLICT` |

The plan checks each listed code against the service order before the build.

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
