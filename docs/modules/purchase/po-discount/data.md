# PO discount as a deduction — data

No new model. Source of columns: `apps/api/prisma/schema.prisma`.

## Changes

| Model | Change | Reason | Status |
|---|---|---|---|
| Enum `PurchaseChargeTreatment` | Add `DISCOUNT` | README BR1–BR8 | planned |
| `PurchaseChargeCategory` | `CHECK`: treatment `DISCOUNT` needs `billed_by = SUPPLIER` | README BR1 (D13) | planned |
| `PurchaseOrderCharge` | The same `CHECK` on the snapshot columns | README BR1 (D13) | planned |
| Trigger `purchase_order_charge_choice_check` | Add one rule: the sum of `amount` of the `DISCOUNT` rows of a PO is not more than `purchase_orders.subtotal_amount` | README BR3 (D13) | planned |
| Seed `purchase-charge-categories` | Add "Diskon" (`DISCOUNT`, `SUPPLIER`, no default). The seed skips a row when its slug or its name exists | README AC19 | planned |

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
- No existing row has the treatment `DISCOUNT`, so both `CHECK` constraints validate at once.
- The trigger keeps its events and its `DEFERRABLE INITIALLY DEFERRED` mode. The new rule reads
  the PO row that the trigger already locks. Before the plan, check that the trigger fires on a
  `subtotal_amount` update of `purchase_orders`; if it does not, the migration adds that event.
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
