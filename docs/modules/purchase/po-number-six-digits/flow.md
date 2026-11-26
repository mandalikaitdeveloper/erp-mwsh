# Purchase — PO and receipt number with six digits — Flow

Status: implemented ([plan](../../../plans/2026-11-26-po-number-six-digits.md))

No status changes. The PO lifecycle and the number change block stay as in
[po-number-edit/flow.md](../po-number-edit/flow.md).

## Number issue (approval, flag-off submit, receipt)

```mermaid
sequenceDiagram
    participant S as Service
    participant Q as purchase_document_sequences
    participant P as purchase_orders or purchase_receipts
    S->>Q: lock the row of (type, YYYYMM), FOR UPDATE
    Q-->>S: next_value
    alt next_value above 999999
        S-->>S: 409, nothing written
    else
        S->>Q: next_value + 1
        S->>P: number = PREFIX-YYYYMM- plus next_value padded to 6 digits
    end
```

One formatter builds both prefixes (`PO`, `RCV`) with 6 digits, and one constant holds the cap
999999. Both live in a new pure file in `purchase/internal/` that imports neither
`purchase-order.shared.ts` nor `purchase.coverage.shared.ts`. `purchase-order.shared.ts` already
imports `purchase.coverage.shared.ts` (`purchase-order.shared.ts:13`), so the formatter cannot move
into either file without an import cycle (A03). Both files import the new file; the RCV padding in
`nextPurchaseReceiptNumber` is removed. The sequence continues: a month whose last number is `PO-202611-0123` issues
`PO-202611-000124` next (BR4).

## Manual number in the amend (BR6–BR8)

```mermaid
flowchart TD
    A[PATCH amend with po_number] --> B{Shared schema: 6 digits}
    B -->|no| E1[400 VALIDATION_ERROR on po_number]
    B -->|yes| C{Number change block: ORDERED, no receipt, no QC incoming}
    C -->|blocked| E2[422 blocked text]
    C -->|free| D{Month of number equals month of PO date}
    D -->|no| E3[422 month mismatch]
    D -->|yes| F[Lock the sequence rows of the old and the new month]
    F --> G{Registry holds the 4-digit or the 6-digit form for another PO}
    G -->|yes| E4[409 Nomor PO sudah dipakai]
    G -->|no| H[Raise next_value to at least the value plus 1, write po_number]
    H --> I[Registry trigger retires the old number]
```

The equivalence check runs after the lock, not before it. Every writer of a PO number in that
month holds the same row lock, so two parallel amends cannot both take one sequence value (AB1,
D13). The 4-digit form exists only for a value up to 9999. The exact-string check of the
registry primary key stays as the last guard.

## Sort (BR9)

The PO list orders by `po_number_sort` instead of `po_number`, in the Prisma path and in the raw
search path of `po.service.ts`. The PO line list of the same service and the open PO lines of
`forecast/rm` (`rm-forecast.read.shared.ts:952`) order by the same key. Nulls stay last.
`po_number_sort` comes from the trigger in [data.md](data.md).

## Cross-module reads

| Module | Reads | Effect |
|---|---|---|
| `qc/incoming` | Calls `nextPurchaseReceiptNumber` | New receipts get `RCV-YYYYMM-NNNNNN` |
| `integration/purchase-order` | `po_number`, retired numbers | None; old and new widths resolve |
| `forecast/rm` | Open PO lines sorted by number | Order by `po_number_sort` |
| `purchase/tracking` | `po_number` as text | None |
