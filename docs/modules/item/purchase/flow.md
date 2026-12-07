# Item purchase data — Flows

Delta on the item flows of slice 1 ([../flow.md](../flow.md)). No job, queue, or cross-module call is added (C9 N/A). Status of every row: implemented ([plan](../../../plans/2026-11-29-item-purchase-data.md)).

## Setting "Rencanakan Pembelian" (FG items)

```mermaid
stateDiagram-v2
  [*] --> Off: create (default)
  [*] --> On: create with plan_purchase true
  Off --> On: edit or bulk on
  On --> Off: edit or bulk off, only with 0 supplier rows
  On --> On: edit supplier rows (0–5)
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| Off → On (edit) | `item:fg:write` | item live, FG, `version` matches | `version` + 1; activity log | implemented |
| On → Off (edit) | `item:fg:write` | item live, FG, `version` matches; after the edit the item has 0 rows (the same body may send `suppliers: []`) | rows deleted when sent empty; `version` + 1; activity log | implemented |
| Off ↔ On (bulk) | `item:fg:write` | every id live, FG; for off: every item has 0 rows, under the row lock | `version` + 1 per item; activity log with SKUs | implemented |

RM items have no setting. Their supplier rows change with any edit (0–5).

## Edit with supplier rows

One transaction per create or edit. Lock order (D14), the same as the RM writer and PO submit (`rm-write.shared.ts:55-58`):

1. Resolve the supplier rows: the slugs in one query (unknown → 404, in Trash → 400); create each inline supplier (`getOrCreateSupplier`); lock the existing supplier rows `FOR KEY SHARE ORDER BY id`.
2. Edit: lock the item row `FOR UPDATE`. Check: live, of the path type, `version` = the sent `version` (else 404 / 409 `STALE_VERSION`).
2a. When the body changes `unit_conversion_id` (recipe F1, BR47): lock the target conversion row `FOR SHARE`, read its units, and answer 409 `UNIT_IN_RECIPE_LINE` when a recipe line of this item uses a unit outside them ([recipe flow.md → F1 delta → Races](../../production/recipe/flow.md)).
3. Check BR8 with the stored rows and the incoming suppliers: without `supplier:fragrance:read`, a stored or incoming fragrance supplier answers 403. Run it after the item lock, so a fragrance row that commits between a first read and the lock is seen (as `rm.service.ts:213`).
4. Check BR6 with the final state: setting off (sent, or stored when omitted) and one or more rows (sent, or stored when omitted) → 409 `ITEM_HAS_SUPPLIERS`. (A body that sends both fields in conflict never gets here: the contract answers 422.)
5. Write the item fields with `version + 1`. When the body sends `suppliers`, replace the row set: delete the dropped suppliers, update the kept ones, insert the new ones. When the body omits `suppliers`, rows stay.
6. Return the item with its readable rows. The controller writes the activity log (A04).

Create runs steps 1, 3 (incoming only), 4, then inserts the item and its rows.

## Bulk "Rencanakan Pembelian"

The same shape as bulk Others (`item-others.shared.ts:20-45`), one transaction:

1. Lock the selected item rows `FOR UPDATE ORDER BY id`.
2. Refuse the batch with 409 `CONFLICT` (`skus`, `missing_ids`) when an id is missing, of the other type, or in Trash.
3. For off: count the supplier rows of the locked items in one query; refuse the batch with 409 `ITEM_HAS_SUPPLIERS` (`skus`) when any item has rows.
4. Update the items in one statement (`version + 1`, `updated_by`).

Race with an edit that adds rows (AB3): both take the item row lock first (step 2 of the edit, step 1 of the bulk). The second waits, then sees the first's commit: the bulk off sees the new rows and refuses, or the edit sees the setting off and refuses. No FG item ends with the setting off and rows.

## Lists

The list reads items with an include of their supplier rows and suppliers (one query plus the count). The supplier filter and the supplier name search add an `EXISTS` on `item_suppliers` joined to `suppliers`, limited to the supplier kinds the actor can read (general with `supplier:read`, fragrance with `supplier:fragrance:read`), as the RM list (`rm.service.ts:91,98`). The response drops the rows the actor cannot read (BR8).

## Existing flows that touch the new rows

| Flow | Behavior with item supplier rows | Change in S2 |
|---|---|---|
| Item Trash, restore | Rows stay | none |
| Item Hapus Permanen, Clean Trash, retention | Rows deleted by `Cascade` | `items_archive` gets the column `plan_purchase`; `archiveItemBatch` adds it to its explicit INSERT and SELECT column lists (`item-retention.service.ts:34-45`) |
| Supplier soft delete (`supplier.service.ts:190`) | Rows stay; the supplier shows in the item rows until it is purged | none |
| Supplier Clean Trash (`supplier.service.ts:224-231`) | `deleteMany` fails on the `Restrict` FK when a trashed supplier has item rows, the same as with `supplier_materials` today; nothing is deleted | none (BR17); AC26 records the behavior |
| PO, QC, RM Recommendation, recipe materials | Do not read `item_suppliers` | none (BR17) |
