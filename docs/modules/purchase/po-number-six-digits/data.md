# Purchase — PO and receipt number with six digits — Data

Status: implemented ([plan](../../../plans/2026-11-26-po-number-six-digits.md))

No new model. One migration changes a CHECK, adds one SQL function, one column with its trigger
and index, one guard trigger with its expression index, and fills the new column for existing rows. No existing PO or receipt number changes (BR5).

## Changes

| Object | Change | Rule | Status |
|---|---|---|---|
| `purchase_document_sequences_next_value_check` | `next_value BETWEEN 1 AND 10000` → `BETWEEN 1 AND 1000000`. The service caps take 999999 as the last number, so `next_value` reaches at most 1000000 | BR3 | implemented |
| Function `purchase_po_number_sort_key(text)` | New `IMMUTABLE` SQL function. A value that matches `^PO-[0-9]{6}-[0-9]{4}$` gets `00` before its last 4 digits; any other value is returned as it is; null stays null. The two triggers and the expression index below use it, so the rule exists once | BR8, BR9 | implemented |
| `purchase_orders.po_number_sort` | New nullable text column, max 20 characters. The trigger writes it; the application never writes it and never returns it | BR9 | implemented |
| Trigger `purchase_orders_po_number_sort` | `BEFORE INSERT OR UPDATE OF po_number` on `purchase_orders`. Sets `po_number_sort = purchase_po_number_sort_key(po_number)` | BR9 | implemented |
| Trigger `purchase_order_numbers_equivalent_check` | `BEFORE INSERT` on `purchase_order_numbers`. First takes `pg_advisory_xact_lock(<namespace>, hashtext(purchase_po_number_sort_key(NEW.po_number)))`, with a fixed namespace constant that no other lock uses (pattern: `apps/api/src/lib/account-session-lock.ts:12`). Then it raises `unique_violation` (23505) when a row of another `po_id` has the same `purchase_po_number_sort_key(po_number)` | BR8 | implemented |
| Expression index on `purchase_order_numbers (purchase_po_number_sort_key(po_number))` | B-tree, not unique (one PO may hold both widths). It keeps the guard trigger lookup indexed | BR8 | implemented |
| Index on `po_number_sort` | B-tree, for the list sort | BR9 | implemented |
| Backfill | In the same migration: `UPDATE purchase_orders SET po_number_sort = purchase_po_number_sort_key(po_number) WHERE po_number IS NOT NULL`. It writes only the new column. The registry trigger fires only on `UPDATE OF po_number`, so it does not fire | BR5, BR9 | implemented |

Examples of the sort key: `PO-202611-0123` → `PO-202611-000123`; `PO-202611-000124` →
`PO-202611-000124`; a fixture value `PO-FRM-DRILL` → `PO-FRM-DRILL`. A text sort of the key is the
order of BR9, because every key of a standard number has the same width.

## Invariants

| Invariant | Where it holds | Reason |
|---|---|---|
| A sequence value is at most 999999 per document type and month | Service caps (`incrementLockedSequence`, `nextPurchaseReceiptNumber`) and the CHECK above | BR3; the CHECK stops a direct SQL write |
| `po_number_sort` matches `po_number` | Trigger above | Every writer of `po_number`, test fixtures included, passes the trigger (L137) |
| One sequence value per month, across both widths, for different POs | Service check after the lock of the sequence row of that month (D14), and the guard trigger `purchase_order_numbers_equivalent_check` with its advisory lock (D13) | BR8 allows the same PO to hold both widths (current and retired), so a unique index on the key would refuse a valid row. The advisory lock serializes two inserts of one key: the second insert waits until the first transaction ends. Its lookup then runs as a new statement under READ COMMITTED (the Prisma default) and sees the committed row. The service check gives the 409 message; the trigger also stops a direct SQL write and a writer that skips the sequence lock. A hash collision only serializes two unrelated keys. Lock order (L061): every writer takes the sequence row first, then the advisory lock inside the registry insert, so no cycle exists |
| A number string is single-use | Existing primary key of `purchase_order_numbers` | Unchanged |

## Not changed

- Column widths: `po_number`, `receipt_number`, and `purchase_order_numbers.po_number` stay
  `VarChar(20)`. `PO-YYYYMM-NNNNNN` has 16 characters, `RCV-YYYYMM-NNNNNN` has 17.
- The registry trigger `purchase_orders_number_registry` and its CHECKs.
- `purchase_receipts`: no sort key. No screen sorts by `receipt_number`.

## Delete strategy

Unchanged (D11). The new column follows its row.
