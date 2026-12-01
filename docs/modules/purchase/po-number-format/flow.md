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

## Number issue (approve, submit with the PO approval off)

The steps before the number stay: lock the PO, check the keys, the replay, the status, the
version, the SoD rule of approve, and the publish checks that lock the lines and the work orders.
Then, in the same transaction:

```mermaid
sequenceDiagram
    participant S as Service
    participant Q as purchase_order_number_sequences
    participant R as purchase_order_numbers
    participant P as purchase_orders
    S->>S: series of the PO, none gives 409 PURCHASE_FRAGRANCE_PREFIX_NOT_SET
    S->>Q: INSERT the row of the series key ON CONFLICT DO NOTHING, then SELECT FOR UPDATE
    Q-->>S: last_value
    S->>R: lowest value above last_value that no row of the series key holds, one query
    alt no value up to 999
        S-->>S: 409 PURCHASE_ORDER_NUMBER_EXHAUSTED, the transaction rolls back
    else value found
        S->>Q: last_value = value
        S->>P: po_number = built number, status ORDERED
        P->>R: registry trigger inserts the row, the guard trigger checks the value
    end
```

A 409 rolls back every write of the transaction: the status, the version, the approval decision,
the registry, and the sequence row (AC12, AC51).

## Change action (amend with `po_date` or `po_number_change`)

One transaction, in this order:

1. Lock the PO. Check the amend key of the category (BR7 of po-number-edit).
2. Look up the replay of the `idempotency_key` (BR17). A stored request returns its first
   response; the same key with another body gets 409 `IDEMPOTENCY_CONFLICT`.
3. Check `expected_version`.
4. When `po_date` or `po_number_change` is sent: check the change block (BR15), the PO date rule
   and the active-PO-per-RM rule (existing), and that `AUTOMATIC` has no date change (AC41).
5. Lock the PO lines. Run the other amend steps that read or lock rows: line quantities (they
   lock the allocated work orders), prices, charges, terms.
6. The number step below. It takes the one sequence row of the target series, the last lock of
   the amend (D14, AB10).
7. Update the PO. The registry trigger retires the old number; the guard checks the new one.
8. Write the `AMENDED` change row with the old and the new values, bump `version`, and store the
   replay row with the response.
9. The controller writes the activity log, except for a replay (S02).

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
    M2 -->|no| W[Write po_number, last_value does not change]
    B -->|AUTOMATIC| C{Stored number conforms to the stored PO date}
    C -->|yes| E2[422 Nomor PO sudah sesuai format]
    C -->|no| N[Next automatic number of the target series]
    B -->|not sent| D{PO date moves to another day}
    D -->|no| K
    D -->|yes, POI or POL| N
    D -->|yes, fragrance| F{Stored number has the fragrance format of this prefix and the year stays}
    F -->|no| N
    F -->|yes| G[Lock the sequence row of the target series]
    G --> G1{Another PO holds the value in the year, or the new text is a retired number of this PO}
    G1 -->|yes| N
    G1 -->|no| W
    N --> W
```

- "Next automatic number" is the number issue above, in the same transaction.
- The target series is the series of the PO with the period of the new PO date.
- A PO with no series (a `FRAGRANCE` PO, no fragrance prefix) gets 409 in every branch except
  "No number change".
- When the number step makes no change and no other field changes, the existing "Tidak ada
  perubahan" rule applies (AC43).

## Detail read

`GET /:slug` adds `number_series` from the same internal function, with no extra query: the
supplier is already loaded.

## Lost answer in the "Ubah PO" sheet (BR17, DS-M07)

The PO detail page owns one command attempt for the amend (`use-command-outcome`, ADR 0015). The
sheet sends the attempt key as `idempotency_key`. When the answer is lost, the sheet stays open
and read-only and shows the uncertain state. "Kirim Ulang" sends the same key and body; the
server returns the first response or saves the change once. A confirmed answer refreshes the
detail.

## Removed with this change

The PO path of `purchase_document_sequences`: `lockPurchaseDocumentSequence` and
`takePurchaseDocumentNumber` for `PO`, `raisePurchaseDocumentSequence`, `fourDigitPoNumber`,
`manualNumberSequence`, and `assertManualNumberMonth` have no caller after this change. The
Purchase receipt path (`nextPurchaseReceiptNumber`) stays.

## Jobs and cross-module calls

| Caller | Callee | Change |
|---|---|---|
| `purchase/po/approval` | new number functions in `purchase/internal/` | Issues the number of the PO series instead of `PO-YYYYMM-NNNNNN` |
| `purchase/po/amend` | the same functions; the replay helpers (moved to `purchase/internal/`) | The number step and the replay above |
| `purchase/po` (detail) | the series function | Adds `number_series` |
| `purchase/internal` | `@erp/shared` number functions, `config/env` | Builds and parses numbers; reads the fragrance prefix |
| `integration/purchase-order`, `qc`, `forecast/rm`, tracking, print | read `po_number` | No change |
| `qc/incoming`, `purchase/po/receipt` | `nextPurchaseReceiptNumber` | No change |

The replay helpers (`decisionRequestKey`, `findDecisionReplay`, `storeDecisionRequest`) move from
`purchase/po/approval/decision-request.shared.ts` to `purchase/internal/`, with an `amend` action
and an amend key function. Then the amend service imports no file of the approval feature (A02).
The approval service keeps its behavior and imports them from the new place.

No BullMQ job.
