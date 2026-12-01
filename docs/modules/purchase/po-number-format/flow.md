# PO number format per PO category — Flows

Status: planned (plan pending)

No new status and no new transition. The PO lifecycle and the change block stay as in
[po-number-edit/flow.md](../po-number-edit/flow.md). This file replaces its number steps.

## Number series of a PO

One internal function gives the series of a PO from its supplier and the configuration (BR2, BR7):

| PO category | Series |
|---|---|
| `IMPORT` | prefix `POI`, general format, sequence period = the PO date |
| `LOCAL` | prefix `POL`, general format, sequence period = the PO date |
| `FRAGRANCE`, fragrance prefix set | that prefix, fragrance format, sequence period = the year of the PO date |
| `FRAGRANCE`, no fragrance prefix | none: every step that needs a new number answers 409 (BR8) |

The category comes from `derivePurchaseOrderCategory`
(`purchase/internal/purchase-order.shared.ts:85`). The series is read when a number is given
(ASSUMPTION A3).

## Number issue (approve, submit with the PO approval off)

```mermaid
sequenceDiagram
    participant S as Service
    participant Q as purchase_order_number_sequences
    participant R as purchase_order_numbers
    participant P as purchase_orders
    S->>S: series of the PO, none gives 409
    S->>Q: create the row of (prefix, period) when missing, then lock it FOR UPDATE
    Q-->>S: last_value
    S->>R: lowest value above last_value that no row of that series key holds
    alt no value up to 999
        S-->>S: 409 PURCHASE_ORDER_NUMBER_EXHAUSTED, nothing written
    else value found
        S->>Q: last_value = value
        S->>P: po_number = built number, status ORDERED
        P->>R: registry trigger inserts the row, the guard trigger checks the value
    end
```

The free-value search is one query (no query per value). The date rule check (BR2, BR3 of
po-number-edit) stays before this step.

## Change action (amend with `po_date` or `po_number_change`)

One transaction. Steps 1–4 of the existing amend flow stay: lock the PO, check the amend key and
`expected_version`, check the change block, check the PO date rule and the active-PO-per-RM rule.
Step 5 (the number) becomes:

```mermaid
flowchart TD
    A[Date or number part of the amend] --> B{po_number_change}
    B -->|MANUAL| M[Build the number from the series, the new PO date, and the 3 digits]
    M --> M1[Lock the sequence row of the target series]
    M1 --> M2{Another PO holds this value in this series}
    M2 -->|yes| E1[409 Nomor PO sudah dipakai]
    M2 -->|no| W[Write po_number, last_value does not change]
    B -->|AUTOMATIC| C{Stored number is conforming}
    C -->|yes| E2[422 Nomor PO sudah sesuai format]
    C -->|no| N[Next automatic number of the target series]
    B -->|not sent| D{PO date moves to another day}
    D -->|no| K[Number does not change]
    D -->|yes, POI or POL| N
    D -->|yes, fragrance| F{Stored number has the fragrance format of this prefix and the year stays}
    F -->|yes| G[Same sequence value with the new date]
    G --> G1{That text is a retired number of this PO}
    G1 -->|yes| N
    G1 -->|no| W
    F -->|no| N
    N --> W
```

- "Next automatic number" is the number issue above, in the same transaction.
- The target series is the series of the PO with the sequence period of the new PO date. A
  change locks only that one sequence row (see `data.md`, lock order).
- A PO with no series (a `FRAGRANCE` PO, no fragrance prefix) gets 409 in every branch except
  "Number does not change".
- When the built manual number equals the stored number, the number part is no change; the
  existing "Tidak ada perubahan" rule applies.
- Steps 6–8 stay: the registry trigger retires the old number, the `AMENDED` change row carries
  the old and the new values, and the controller writes the activity log (S02).

## Detail read

`GET /:slug` adds `number_series` from the same internal function, with no extra query: the
supplier is already loaded.

## Removed with this change

The PO path of `purchase_document_sequences`: `lockPurchaseDocumentSequence` and
`takePurchaseDocumentNumber` for `PO`, `raisePurchaseDocumentSequence`, `fourDigitPoNumber`,
`manualNumberSequence`, and `assertManualNumberMonth` have no caller after this change. The
Purchase receipt path (`nextPurchaseReceiptNumber`) stays.

## Jobs and cross-module calls

| Caller | Callee | Change |
|---|---|---|
| `purchase/po/approval` | new number functions in `purchase/internal/` | Issues the number of the PO series instead of `PO-YYYYMM-NNNNNN` |
| `purchase/po/amend` | the same functions | Step 5 above |
| `purchase/po` (detail) | the series function | Adds `number_series` |
| `purchase/internal` | `@erp/shared` number functions, `config/env` | Builds and parses numbers; reads the fragrance prefix |
| `integration/purchase-order`, `qc`, `forecast/rm`, tracking, print | read `po_number` | No change |
| `qc/incoming`, `purchase/po/receipt` | `nextPurchaseReceiptNumber` | No change |

No BullMQ job.
