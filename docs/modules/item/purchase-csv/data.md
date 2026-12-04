# Item purchase columns in CSV and print — Data

Delta on [../purchase/data.md](../purchase/data.md). Status: implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)).

## Model

No new table, column, enum, or index. S2B reads and writes `items.plan_purchase` and `item_suppliers` (purchase data.md → Models), and reads `suppliers.code`, `suppliers.name`, `suppliers.currency`, `suppliers.is_fragrance`, and `suppliers.deleted_at`.

## Data migration (README BR9)

One data-only migration, `item_supplier_one_preferred`. For each item that has supplier rows and no preferred row, it marks the row with the lowest `id` as preferred:

```sql
UPDATE item_suppliers SET is_preferred = TRUE, updated_at = NOW() AT TIME ZONE 'UTC'
WHERE id IN (
  SELECT DISTINCT ON (s.item_id) s.id
  FROM item_suppliers s
  WHERE NOT EXISTS (SELECT 1 FROM item_suppliers p WHERE p.item_id = s.item_id AND p.is_preferred)
  ORDER BY s.item_id, s.id
);
```

- Data preserving: it only sets a flag; it deletes nothing (memory: production DB never reset).
- Safe with the partial unique index "one preferred per item": it touches only items without a preferred row, and one row per item.
- Idempotent: a second run finds no item without a preferred row.
- `main` has no `items` table (slice 1 lives on `staging`), so the migration runs on staging data first. Rehearse it on a clone of the staging database before the release PR.
- The plan's migration test seeds the three cases of AC18.

## Constraint trigger (README BR9, D13)

The same migration adds, after the data update, a constraint trigger on `item_suppliers`:

- `CREATE CONSTRAINT TRIGGER item_suppliers_one_preferred_check AFTER INSERT OR UPDATE OR DELETE ON item_suppliers DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION item_suppliers_one_preferred()`.
- The function checks the `item_id` of the new and the old row at commit: when the item has one or more rows and no preferred row, it raises `check_violation` (SQLSTATE 23514) with the constraint name `item_suppliers_one_preferred_check`.
- Deferred to commit, so the S2 writer may delete, update, and insert inside one transaction, and the import may clear the old mark before it sets the new one.
- A permanent item delete removes every row (`Cascade`): the item then has no row, so the check passes.
- The writers map the violation by its constraint name to 422 "Pilih satu supplier utama" (E03). The contract refuses the same input first, so a hit means a writer bug; the trigger test proves the backstop.
- Prisma shows no trigger in `schema.prisma` (L261). The migration holds it; `data.md` and a comment in the S2 writer name it.

## Invariants and where they hold

| Invariant | Rule | Enforced by |
|---|---|---|
| An item with supplier rows has exactly one preferred row | BR9 | "At most one": the partial unique index (S2, D13). "At least one": the constraint trigger `item_suppliers_one_preferred_check` (above, D13). The contract refine on every supplier list (`RequestItemSuppliersSchema`) gives the user message first; the import worker marks the file supplier preferred after it clears the old mark |
| At most 5 rows per item after an import | BR6 | the worker counts the rows under the item row lock (flow.md), before the insert; the item lock serializes every writer of the rows |
| An FG item with the setting off has no rows | BR7, purchase BR6 | the worker, under the item row lock, with the setting of the row and the stored rows |
| No fragrance row change without `supplier:fragrance:read` | BR8 | the preview and the worker, with the access stored in the import state at execute (flow.md) |
| Price, MOQ, lead time ranges | BR5 | the row schemas; the S2 CHECKs on `item_suppliers` |
| An existing row keeps its currency when `CURRENCY` is blank | BR5 | the worker upsert: `ON CONFLICT … DO UPDATE SET currency = COALESCE(<file currency>, item_suppliers.currency)` |

Grep before the change (L137, L261): `item_suppliers` appears in the two S2 migrations only (no CHECK on `is_preferred`). Test fixtures in `apps/api/src/test/item/purchase/` and `apps/api/src/test/item/import/` send or insert supplier rows without `is_preferred`; with the trigger, a direct insert without a preferred row fails at commit too. The plan updates every such fixture to one preferred row. Seeds and `scripts/` have no `item_suppliers` rows.

## Delete strategy (D11)

Unchanged. The import never deletes a supplier row (README BR4).

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| Old RM import: one supplier per row, merge, preferred mark (`inventory/rm/import/bulk/bulk.upsert.ts:306-341`) | Keep | User Q1, Q2 |
| Old RM import: blank `PRICE` = 0, blank `LEAD TIME` = 0 (`inventory/rm/import/import.schema.ts`) | Drop | User Q8; purchase BR5 (lead time ≥ 1) |
| Old RM import: 403 for the whole file on a fragrance touch (`import.service.ts:300-302`) | Drop | User Q4: row error |
| Old RM sheet export: oldest link when no preferred (`sheet.utils.ts:11-18`) | Drop | BR9: every item with rows has one preferred |
