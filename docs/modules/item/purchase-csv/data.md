# Item purchase columns in CSV and print — Data

Delta on [../purchase/data.md](../purchase/data.md). Status: proposed.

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

## Invariants and where they hold

| Invariant | Rule | Enforced by |
|---|---|---|
| An item with supplier rows has exactly one preferred row | BR9 | "At most one": the partial unique index (S2, D13). "At least one": the contract refine on every supplier list (`RequestItemSuppliersSchema`); the import worker marks the file supplier preferred in the same statement that clears the old mark; the data migration for stored rows. No DB constraint: "at least one row" needs a deferred constraint trigger. The writers are only the S2 form writer (it replaces the whole set under the item row lock) and the import worker (it always sets one preferred). A permanent item delete removes every row (`Cascade`); a supplier with rows cannot be purged (`Restrict`). The worker test and the race test of AB3 prove it |
| At most 5 rows per item after an import | BR6 | the worker counts the rows under the item row lock and the `item_suppliers` row lock (flow.md), before the insert |
| An FG item with the setting off has no rows | BR7, purchase BR6 | the worker, under the item row lock, with the setting of the row and the stored rows |
| No fragrance row change without `supplier:fragrance:read` | BR8 | the preview and the worker, with the access in the job payload |
| Price, MOQ, lead time ranges | BR5 | the row schemas; the S2 CHECKs on `item_suppliers` |
| An existing row keeps its currency when `CURRENCY` is blank | BR5 | the worker upsert: `ON CONFLICT … DO UPDATE SET currency = COALESCE(<file currency>, item_suppliers.currency)` |

Grep before the change (L137, L261): `item_suppliers` appears in the two S2 migrations only (no CHECK on `is_preferred`). Test fixtures in `apps/api/src/test/item/purchase/` and `apps/api/src/test/item/import/` send supplier rows without `is_preferred`; the plan updates them to one preferred row. Seeds and `scripts/` have no `item_suppliers` rows.

## Delete strategy (D11)

Unchanged. The import never deletes a supplier row (README BR4).

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| Old RM import: one supplier per row, merge, preferred mark (`inventory/rm/import/bulk/bulk.upsert.ts:306-341`) | Keep | User Q1, Q2 |
| Old RM import: blank `PRICE` = 0, blank `LEAD TIME` = 0 (`inventory/rm/import/import.schema.ts`) | Drop | User Q8; purchase BR5 (lead time ≥ 1) |
| Old RM import: 403 for the whole file on a fragrance touch (`import.service.ts:300-302`) | Drop | User Q4: row error |
| Old RM sheet export: oldest link when no preferred (`sheet.utils.ts:11-18`) | Drop | BR9: every item with rows has one preferred |
