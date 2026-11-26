# Purchase — PO and receipt number with six digits — Data

Status: planned (plan follows in `feature-plan`)

No new model. One migration changes a CHECK, adds one column with its trigger and index, and
fills the column for existing rows. No existing PO or receipt number changes (BR5).

## Changes

| Object | Change | Rule | Status |
|---|---|---|---|
| `purchase_document_sequences_next_value_check` | `next_value BETWEEN 1 AND 10000` → `BETWEEN 1 AND 1000000`. The service caps take 999999 as the last number, so `next_value` reaches at most 1000000 | BR3 | planned |
| `purchase_orders.po_number_sort` | New nullable text column, max 20 characters. The trigger writes it; the application never writes it and never returns it | BR9 | planned |
| Trigger `purchase_orders_po_number_sort` | `BEFORE INSERT OR UPDATE OF po_number`. Sets `po_number_sort` from `po_number`: a value that matches `^PO-[0-9]{6}-[0-9]{4}$` gets `00` before its last 4 digits; any other value is copied as it is; null stays null | BR9 | planned |
| Index on `po_number_sort` | B-tree, for the list sort | BR9 | planned |
| Backfill | In the same migration: `UPDATE purchase_orders SET po_number_sort = <same expression> WHERE po_number IS NOT NULL`. It writes only the new column. The registry trigger fires only on `UPDATE OF po_number`, so it does not fire | BR5, BR9 | planned |

Examples of the sort key: `PO-202611-0123` → `PO-202611-000123`; `PO-202611-000124` →
`PO-202611-000124`; a fixture value `PO-FRM-DRILL` → `PO-FRM-DRILL`. A text sort of the key is the
order of BR9, because every key of a standard number has the same width.

## Invariants

| Invariant | Where it holds | Reason |
|---|---|---|
| A sequence value is at most 999999 per document type and month | Service caps (`incrementLockedSequence`, `nextPurchaseReceiptNumber`) and the CHECK above | BR3; the CHECK stops a direct SQL write |
| `po_number_sort` matches `po_number` | Trigger above | Every writer of `po_number`, test fixtures included, passes the trigger (L137) |
| One sequence value per month, across both widths, for different POs | Service check under the lock of the sequence row of that month (D13). Not a database constraint | BR8 allows the same PO to hold both widths (current and retired). A unique index on a normalized key would refuse that. Every writer of a PO number in a month locks that sequence row first: approval (`lockPurchaseDocumentSequence`) and amend (`lockPurchaseDocumentSequences`) |
| A number string is single-use | Existing primary key of `purchase_order_numbers` | Unchanged |

## Not changed

- Column widths: `po_number`, `receipt_number`, and `purchase_order_numbers.po_number` stay
  `VarChar(20)`. `PO-YYYYMM-NNNNNN` has 16 characters, `RCV-YYYYMM-NNNNNN` has 17.
- The registry trigger `purchase_orders_number_registry` and its CHECKs.
- `purchase_receipts`: no sort key. No screen sorts by `receipt_number`.

## Delete strategy

Unchanged (D11). The new column follows its row.
