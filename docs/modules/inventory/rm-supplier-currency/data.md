# Inventory RM — Currency per supplier price — Data

No new model. Source of columns: `apps/api/prisma/schema.prisma`.

## Changes

| Model | Change | Reason | Status |
|---|---|---|---|
| `SupplierMaterial` (`supplier_materials`) | Add `currency` of enum `SupplierCurrency`, `NOT NULL` | README BR1 | implemented |
| `SupplierMaterial` | Backfill `currency` from `suppliers.currency` | README BR2 | implemented |
| Trigger on `supplier_materials` | Removed after rollout. `NOT NULL` rejects missing currency. | README AC14 (D01): explicit currency on every writer | removed |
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

## Original rollout migration

- One migration, in this order: add the column nullable, create the trigger function and the
  trigger, `UPDATE ... FROM suppliers` for every row with a null currency, then set `NOT NULL`.
  An old-version insert before the trigger exists is filled by the backfill; an insert after it
  is filled by the trigger. No gap remains, so the migration takes no explicit `LOCK TABLE` (AC13).
  Its `UPDATE` and `SET NOT NULL` still take PostgreSQL row and table locks while they run.
- The migration changes no price and no PO (README S13).
- The original Prisma declaration used `@default(dbgenerated())` for rollout compatibility. The guard migration removes that declaration.
- Read `migration.sql` for a `DROP INDEX` of the raw partial unique index before deploy (L014).

## Post-rollout guard

Migration `20261113090000_supplier_material_currency_guard` removes only the fill trigger and function.
It preserves every price, currency, column, constraint, and index.
The column remains `NOT NULL` without a database default. Prisma create inputs require `currency`.
Seed creates use the supplier currency explicitly. Existing seed links keep their stored currency.
The migration uses one transaction with a five-second local lock timeout.

```mermaid
flowchart LR
    W[Database writer] --> C{Explicit currency?}
    C -- yes --> P[Store price and currency]
    C -- no or null --> R[NOT NULL rejects with 23502]
```

An insert with a conflict also requires currency. Failure leaves the existing price and currency unchanged.
Historical rollout tests reconstruct the original migration inside rollback transactions.
Guard tests cover insert rejection, conflict upserts, explicit currency, metadata, and transition data preservation.
