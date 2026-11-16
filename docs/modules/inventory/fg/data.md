# FG data

> Item master (2026-11): an FG is an item with an active FG role. `finish_goods` and `fg_stocks` are frozen; the menu reads `items`, `finish_good_details`, and `item_stocks`. The pair, `paired_fg_id`, the paired RM endpoints, the paired stock setting, and the FG statuses `PENDING` and `FAVOURITE` are removed ([item master](../item-master/README.md): IM1, IM2, IM3, IM8). Text below that names them describes the state before the release.

Status of the model and enum is implemented. Prisma owns the models in `apps/api/prisma/schema.prisma`.

```mermaid
erDiagram
  FinishGood ||--o| ProdevProjectionMember : "is a member"
  ProdevProjection ||--o{ ProdevProjectionMember : contains
  FinishGood ||--o| RawMaterial : "paired RM (paired_fg_id)"
  RawMaterial ||--o| RmAnchorGroupItem : "anchor group item"
  FGRecipeItem }o--|| RawMaterial : uses
```

| Model or enum | Use in this module (bulk status, trash, and pair) |
|---|---|
| `FinishGood` | Identify FG by the unique slug. Write its lifecycle status with the authenticated actor. |
| `FGStatus` | Use the shared status enum for the target status. |
| `ProdevProjectionMember` | Check whether the FG belongs to an open Projection under [Prodev BR12](../../prodev/README.md#business-rules). |
| `RawMaterial` | The paired RM (`paired_fg_id`, unique). It moves to Trash and back with its FG (README T1–T4). |
| `FGRecipeItem` | Other live FG that use the paired RM block the delete (README T2). |
| `RmAnchorGroupItem` | Removed when the paired RM goes to Trash (README T5). |

## Delete strategy

FG in Trash have a deletion timestamp. See the [existing soft-delete lifecycle](../../../../apps/api/docs/application/inventory/fg/README.md#soft-delete-lifecycle).

The soft delete and the restore also set or clear `raw_materials.deleted_at` of the paired RM (README T1–T4). No schema change: the relation `FGPairedRM` already exists.

The pair action sets `raw_materials.paired_fg_id`, may create a `RawMaterial` with its `RawMaterialForecastParam`, and may create an `FGRecipe` and one `FGRecipeItem` (README P1–P9). It never clears `paired_fg_id`. FG edit, RM edit, and both imports keep the pair units equal and the paired RM not `is_others` (README P11, P12). The unique index on `paired_fg_id` and on `barcode` closes the pair races (README AB12, AB13). They do not guard the units.

## Pair invariant constraint

Migration `20261112090000_fg_rm_pair_invariant` adds a constraint trigger function on `raw_materials` (insert, and update of `unit_id`, `is_others`, `paired_fg_id`) and on `finish_goods` (update of `unit_id`). It raises `check_violation` when a paired FG and RM have different or empty units, or the paired RM is `is_others` (README P11, P14). The pattern is the PO charge trigger in `20261111050000_po_discount_constraints`. No column or index changes, so `schema.prisma` stays the same.

The migration first counts the pairs that break P11 and raises an exception when the count is not zero, so it applies nothing (README P15). The development database `flamboyan` had 0 pairs on 2026-11-11. The plan's Rollout note gives the count query and the fix in the edit dialogs.

The FG delete with `trash_paired_rm=false` clears `raw_materials.paired_fg_id` and removes the `RmAnchorGroupItem` of the released RM (README TD2). The pair trigger allows it (`paired_fg_id` null). No schema change.

## Paired FG stock setting

Status: implemented ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md)). One boolean column on `FinishGood`, not null, default false (README F1). The migration adds the column only; every existing FG reads false. No index: the forecast reader reads it by FG id in a batch. The forecast planning rules that read it are in [forecast paired FG stock](../../forecast/paired-fg-stock/README.md).
