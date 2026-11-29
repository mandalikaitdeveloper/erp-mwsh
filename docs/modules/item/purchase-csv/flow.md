# Item purchase columns in CSV and print — Flows

Delta on [../flow.md](../flow.md) (import, export) and [../purchase/flow.md](../purchase/flow.md) (edit with supplier rows). No new job, queue, or cross-module call: the existing BullMQ item import job does the new writes. Status of every row: implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)).

## Import preview (API process)

1. Parse and check the headers as today. The new columns are optional (README BR1).
2. Parse each row with the shared row schema: the cell rules of [api.md](api.md#import-cell-rules). A row error stops the row.
3. One query for the supplier codes of the file: `code`, `id`, `deleted_at`, `is_fragrance`, `currency` (D09). Unknown or trashed → row error (BR3).
4. One query for the existing items of the file, as today, plus `plan_purchase` and their supplier rows (`supplier_id`, `is_fragrance`) (D09).
5. Per row, with the actor's access from `supplierAccess(c)`: BR8, then BR7, then BR6. The first failing rule gives the row error.
6. Cache the row with its purchase fields; the preview row shows `supplier_code`.

The preview takes no lock. The worker checks again (step 4 below).

## Import execute and worker

The execute handler stores `supplier_access: { general, fragrance }` from `supplierAccess(c)` in the import state that it creates with `SET NX` (`createItemImportStatus`, beside `type` and `mode`). The job payload stays `{ import_id, type, mode, actorEmail }` (J04). The worker reads the access from that state, with the owner check of today. The access at execute is the authority: the actor runs the import at that moment. A repeat execute answers the stored status and starts nothing (parent AB5).

One transaction per batch of 500 rows, as today (D09, D14). Lock order: suppliers → items → (rows under the item lock), the same as the S2 writer and PO submit (purchase flow.md → Edit with supplier rows):

1. Resolve the supplier codes of the batch in one query. Unknown or trashed → row error (BR3).
2. Lock the resolved supplier rows `FOR SHARE ORDER BY id` and read `deleted_at`, `is_fragrance`, and `currency` in the same statement. `FOR SHARE` waits for a supplier soft delete (`UPDATE … SET deleted_at`); `FOR KEY SHARE` does not (PLAN r1 F3). A supplier trashed before the lock → row error (BR3).
3. Lock the existing items of the batch `FOR UPDATE ORDER BY id` (today's step 1). Then read their `plan_purchase` and supplier rows in one query. The item lock serializes every writer of the supplier rows of these items, so no row lock on `item_suppliers` is needed (purchase data.md → At most 5 rows).
4. Classify each row (today's step 2), then check BR8, BR7, and BR6 with the locked state and `supplier_access`. A failing row is a row error; its item fields and supplier cells are not written.
5. Write the items (today's steps 3–5). The update adds `plan_purchase = COALESCE(<row value>, i.plan_purchase)`; the insert writes `COALESCE(<row value>, false)`. `version + 1` on update, as today (BR15).
6. For the written rows with `SUPPLIER`: one `UPDATE item_suppliers SET is_preferred = FALSE` on those items where the supplier differs from the file supplier; then one `INSERT … SELECT FROM unnest(…) ON CONFLICT (item_id, supplier_id) DO UPDATE` that sets `unit_price`, `currency = COALESCE(<file currency>, item_suppliers.currency)`, `min_buy`, `lead_time`, and `is_preferred = TRUE`. A new row takes `COALESCE(<file currency>, suppliers.currency)`. The clear comes first, so the partial unique index never sees two preferred rows (BR4, BR9).
7. A SKU that a parallel writer created after the lock is a row error, as today; its supplier cells are not written.

Skip mode (BR13): an existing SKU is skipped with its purchase cells; a new SKU runs steps 5 and 6.

## Export and print

`reportItemRows` reads the items with their supplier rows (`ITEM_SUPPLIER_INCLUDE`) in the same read-only snapshot (D09; one query per 1,000 ids for a selection, as today). Per item, the cells come from the preferred row when `canReadSupplier(row.supplier.is_fragrance, access)` holds; otherwise every supplier cell is blank (BR10, purchase BR8). The CSV writes `supplier_code` and `supplier_name` through `encodeItemCsvText`; `escapeCell` adds LF to its formula characters (BR12). The print returns the same rows; the web print renders a boolean as "Ya" / "Tidak" (ui.md D3).

## Edit with supplier rows (change to purchase flow.md)

The contract refuses a supplier list with rows and without exactly one preferred row (422, "Pilih satu supplier utama", BR9) before step 1. The service steps stay. Step 1 locks the suppliers `FOR SHARE` instead of `FOR KEY SHARE` and reads `deleted_at` and `is_fragrance` in the locked statement, so a supplier trashed between the slug read and the lock is refused (PLAN r1 F3, `item-supplier.shared.ts:225-231`).

## States

No new state. The setting keeps the state machine of purchase flow.md; the import is one more writer of its transitions, under the same guard (BR7).
