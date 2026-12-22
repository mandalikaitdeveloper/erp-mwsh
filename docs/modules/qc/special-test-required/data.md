# QC special test required per item — data

Status: implemented (branch `feature/item-s12d-followups`, plan c). Rules: [README](README.md) BR1–BR10.

## 1. Column

| Table | Column | Type | Default | Notes |
|---|---|---|---|---|
| `items` | `special_test_required` | `BOOLEAN NOT NULL` | `false` | BR1. Prisma field `special_test_required` on `model Item` (`apps/api/prisma/schema.prisma:4812`) |
| `items_archive` | `special_test_required` | `BOOLEAN NOT NULL` | `false` | Mirror for retention, as `plan_purchase` (migration `20261129130000_item_purchase_data:5`) |

No index: no list filter reads the column (README ASSUMPTION A1). Readers join it from `qc_lots.item_id`.

## 2. Constraint (D13)

Hand-written SQL in the migration, after the column:

```sql
ALTER TABLE "items" ADD CONSTRAINT "items_special_test_required_purchasable_check"
  CHECK ("special_test_required" = false OR "type" = 'RM' OR "plan_purchase" = true);
```

- With `items_plan_purchase_fg_check` (`"type" = 'FG' OR "plan_purchase" = false`), an RM item may hold the flag, and an FG
  item may hold it only with `plan_purchase` (BR1).
- Every existing row has `false`, so the CHECK holds at creation. No backfill.
- Writers that turn `plan_purchase` off must clear the flag in the same `UPDATE` (§3); the CHECK is the last guard (AB2).

## 3. Writers

| Writer | Path | Rule |
|---|---|---|
| Item create | `item.service.ts:548` (`createItemWithOutcome`), `item-create.shared.ts:15` | RM: the request value or `false`. FG: the request value only with `plan_purchase`; `true` without it → 422 (AC2) |
| Item update | `item.service.ts:645` (`updateItemWithOutcome`) | Omitted → keep the stored value, as `plan_purchase` (`:679`). FG with `plan_purchase` after the update `false` → write `false` (BR2, AC3). `true` on an FG without `plan_purchase` → 422 |
| Bulk Rencanakan Pembelian off | `PATCH /item/fg/plan-purchase` (`fg-plan-purchase.service.ts:61-64`) | Change: the same `updateMany` also sets `special_test_required = false` when `plan_purchase` becomes `false`. Today it writes only `plan_purchase` |
| CSV import | `item/import/bulk/bulk.upsert.ts:264-295` | Column `SPECIAL TEST REQUIRED`; empty → keep (`COALESCE`), as the other flags. An FG row whose `plan_purchase` after the row is `false` writes `false`; with `Ya` it is a row error (BR4, AC5) |
| Retention archive | `item/retention/item-retention.service.ts:63-67` | Copies the column |

The item activity log adds `special_test_required` to `TRACKED_FIELDS` (`item-log.service.ts:6-19`; BR3, AC4).

## 4. Readers

| Reader | Path | Use |
|---|---|---|
| Item responses | `mapItem` (`item.service.ts:107`) | `special_test_required` in `ResponseItemSchema` |
| Item report (CSV, print) | `item-report.service.ts:76` | column `special_test_required` |
| Incoming detail | `qc/incoming/internal/incoming-decision-view.shared.ts:130-137` | lot field `special_test_required` (api.md) |
| Check save | `planDecision` (`qc/incoming/internal/incoming-decision-rules.shared.ts`) | BR6–BR8, read inside the save transaction after the lot lock (BR9) |

The integration catalog keeps its explicit select (`modules/integration/catalog/fg/fg.service.ts:14-23`): no change.

## 5. Delete strategy (D11)

Unchanged. The column lives on the item row; Trash, restore, and retention keep it.
