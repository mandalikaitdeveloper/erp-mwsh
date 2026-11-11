# Inventory RM — Currency per supplier price — Data

No new model. Source of columns: `apps/api/prisma/schema.prisma`.

## Changes

| Model | Change | Reason | Status |
|---|---|---|---|
| `SupplierMaterial` (`supplier_materials`) | Add `currency` of enum `SupplierCurrency`, `NOT NULL` | README BR1 | implemented |
| `SupplierMaterial` | Backfill `currency` from `suppliers.currency` | README BR2 | implemented |
| Trigger on `supplier_materials` | `BEFORE INSERT`: when `NEW.currency` is null, set it from the supplier of `NEW.supplier_id` | README AC13 (D01): the old API version during deploy | implemented |
| `Supplier` (`suppliers`) | No column change. `currency` is now the default for a new link and a new PO | README BR4, BR9 | implemented |

```mermaid
erDiagram
    Supplier ||--o{ SupplierMaterial : "quotes"
    RawMaterial ||--o{ SupplierMaterial : "is quoted by"
    Supplier {
        enum currency "default for a new link and a new PO"
    }
    SupplierMaterial {
        int supplier_id
        string raw_material_id
        enum currency "new: currency of unit_price"
        decimal unit_price "in the link currency"
        boolean is_preferred
    }
```

The unique key `(supplier_id, raw_material_id)` and the partial unique index
`supplier_materials_one_preferred_per_rm` do not change.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `SupplierMaterial` (`supplier_materials`) | `id`; `(supplier_id, raw_material_id)` | `currency` depends on the link, not on the supplier: the same supplier has links in different currencies. `unit_price` depends on the link and is read in `currency` | BCNF |

## Delete strategy (D11)

No change. A link is removed when the RM form leaves it out (`rm-write.shared.ts:86`).

## Migration notes

- One migration, in this order: add the column nullable, create the trigger function and the
  trigger, `UPDATE ... FROM suppliers` for every row with a null currency, then set `NOT NULL`.
  An old-version insert before the trigger exists is filled by the backfill; an insert after it
  is filled by the trigger. No gap remains, so the migration takes no explicit `LOCK TABLE` (AC13).
  Its `UPDATE` and `SET NOT NULL` still take PostgreSQL row and table locks while they run.
- The migration changes no price and no PO (README S13).
- Prisma declares `@default(dbgenerated())` on `currency`: the Prisma create input is optional,
  and the database column stays `NOT NULL` without a default. A writer that omits it gets the
  supplier currency from the trigger. Every service writer sends it (README BR3), checked by tests.
- Read `migration.sql` for a `DROP INDEX` of the raw partial unique index before deploy (L014).
