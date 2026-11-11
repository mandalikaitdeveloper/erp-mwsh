# PO discount as a deduction — data

No new model. Source of columns: `apps/api/prisma/schema.prisma`.

## Changes

| Model | Change | Reason | Status |
|---|---|---|---|
| Enum `PurchaseChargeTreatment` | Add `DISCOUNT` | README BR1–BR8 | implemented |
| `PurchaseChargeCategory` | `CHECK`: treatment `DISCOUNT` needs `billed_by = SUPPLIER` | README BR1 (D13) | implemented |
| `PurchaseOrderCharge` | The same `CHECK` on the snapshot columns | README BR1 (D13) | implemented |
| `PurchaseOrderCharge` | `CHECK`: a row with treatment `DISCOUNT` has `amount >= 0` and `amount_idr >= 0` | README BR2 (D13, S12) | implemented |
| Trigger function `purchase_order_charge_choice_check` | Add one rule: the sum of `amount` of the `DISCOUNT` rows of a PO is not more than `purchase_orders.subtotal_amount`, and the sum of `amount_idr` is not more than `subtotal_amount_idr` | README BR3, BR6 (D13) | implemented |
| Trigger on `purchase_orders` | Add `subtotal_amount` and `subtotal_amount_idr` to its `UPDATE OF` column list | README BR3, AC26 (D13) | implemented |
| Seed `purchase-charge-categories` | Add "Diskon" (`DISCOUNT`, `SUPPLIER`, no default). The seed skips a row when its slug or its name exists | README AC19 | implemented |

```mermaid
erDiagram
    PurchaseChargeCategory ||--o{ PurchaseOrderCharge : "classifies"
    PurchaseOrder ||--o{ PurchaseOrderCharge : "has"
    PurchaseChargeCategory {
        string name
        enum treatment "adds DISCOUNT"
        enum billed_by "SUPPLIER when DISCOUNT"
    }
    PurchaseOrderCharge {
        decimal amount "positive, also for a discount"
        enum treatment "snapshot"
        enum billed_by "snapshot"
    }
    PurchaseOrder {
        decimal subtotal_amount
        decimal total_amount "net goods + non-discount charges"
        decimal supplier_payable_amount "net goods + supplier non-discount charges"
    }
```

## Migration notes

- Migration 1 adds the enum value only. Migration 2 adds the two `CHECK` constraints and
  replaces the trigger function. PostgreSQL refuses a new enum value in the transaction that
  adds it.
- Both migrations keep every row. No stored amount, total, or snapshot is updated (README S13).
- No existing row has the treatment `DISCOUNT`, so the three `CHECK` constraints validate at once.
  The amount `CHECK` covers only discount rows: the other rows keep their current rules.
- The trigger on `purchase_order_charges` keeps its events. The trigger on `purchase_orders`
  fires today only for an update of the two flags (`migration.sql:73-76`); migration 2 drops it
  and creates it again with the two subtotal columns added. Both stay
  `DEFERRABLE INITIALLY DEFERRED`. The new rule reads the PO row that the function already locks.
- A stored PO whose "Diskon" row has a `LANDED_COST` snapshot passes the trigger: the rule
  counts only `DISCOUNT` snapshots.
- The category "Diskon" of a running deployment is changed in the master screen (README
  Rollout), not by a migration.
- Rehearse both migrations on a copy of the production database before `migrate deploy`.

## Normalization

| Fact | Stored once in | Note |
|---|---|---|
| "This charge is a deduction" | `PurchaseOrderCharge.treatment` (snapshot of the master) | Not a sign on `amount`, not a flag |
| Discount sum, net goods | Not stored | Derived from the charge rows and `subtotal_amount` |
