# Purchase — PO month and PO number edit — Flows

Status: implemented on the feature branch ([plan](../../../plans/2026-11-25-po-number-edit.md)).

## Status lifecycle

No new status and no new transition. The date and number change is an amend on `ORDERED` without
a purchase receipt and without a QC incoming (BR6). It bumps `version` like every amend.

```mermaid
stateDiagram-v2
    DRAFT --> PENDING_APPROVAL: submit (BR2, BR3 checked)
    DRAFT --> ORDERED: publish (BR2, BR3 checked; number BR1)
    PENDING_APPROVAL --> ORDERED: approve (number BR1)
    ORDERED --> ORDERED: amend with po_date / po_number (BR6-BR14)
    ORDERED --> PARTIALLY_RECEIVED: receipt (date and number locked after this)
```

## Main flow — amend with `po_date` / `po_number`

One transaction, in this order:

1. Lock the PO (`lockPurchaseOrder`), check the `amend` key of the category (BR7) and
   `expected_version` (BR14).
2. When `po_date` or `po_number` is sent: check status `ORDERED`, no `PurchaseReceipt`, and no
   `QCIncoming` of the PO (BR6).
3. Resolve the WO months of the PO allocations; check the new `po_date` against the shared rule
   (BR2, BR3).
4. For a free PO with WO lines and a new month: run the active-PO-per-RM check of the new month,
   excluding this PO (BR13).
5. Decide the new number (BR8–BR10). Lock the sequence rows of the old month and the new month in
   ascending `period_key` order (deadlock-free). Then:
   - automatic: `lockPurchaseDocumentSequence(tx, "PO", newPeriod)` gives the next number;
   - manual: check that the registry `purchase_order_numbers` has no row with it, then raise
     `next_value` to at least `NNNN + 1`.
6. When the number changes: update `purchase_orders.po_number`. The trigger
   `purchase_orders_number_registry` retires the old registry row and inserts the new one in the
   same statement (`data.md`). The registry primary key is the database guard for a used number
   (`23505` → 409, D13).
7. Run the existing amend steps for the other fields, write the `AMENDED` change row with
   `po_date` and `po_number` on both sides, bump `version`.
8. The controller writes the activity log `UPDATE` (existing amend path).

Why both months are locked: a number retired in month M and a manual number of month M then never
race. Each path holds the sequence row of M while it checks and writes (D13).

## Main flow — Add To PO date and merge

1. Read the WO month and year of the selected work order.
2. Compute the date with the shared function (BR4): current business month → today (business
   day); earlier month → last day of that month; later month → day 1 of that month.
3. Find a merge draft (`findMergeDrafts`) only among drafts of the same supplier and currency whose
   `po_date` is in the month of that date (BR5). The current ranking by "this month" changes to
   "the target month".
4. Create the draft with that date, or merge into the found draft. The draft save then runs the
   BR2 check like every draft save.

## Main flow — draft save, submit, publish

`createDraft`, `replaceDraft`, submit, and publish compute the WO months of the lines and call the
shared rule. A break gives 422 on `po_date`. This replaces nothing: the closed-month check stays
off (hotfix 2026-11-04).

## Jobs and cross-module calls

| Caller | Callee | Change |
|---|---|---|
| `purchase/po/amend` | `purchase/internal/purchase-order.shared` (`lockPurchaseDocumentSequence`, `formatPurchaseDocumentNumber`) | Reuse; add a "raise sequence" helper and a retired-number check in the same internal file |
| `purchase/po/candidates` | `purchase/po` draft create, `findMergeDrafts` | Date and merge month from the WO (BR4, BR5) |
| `integration/purchase-order` | Prisma read of `purchase_order_numbers` → `purchase_orders` | Lookup by any registry number; the v1 response is unchanged |
| `purchase/po/approval` | none | The allocation at `ORDERED` sets `po_number` as today; the trigger writes the registry row |
| `qc`, `forecast` RM, tracking, print | read `po.po_number` by relation | No change |

No BullMQ job.
