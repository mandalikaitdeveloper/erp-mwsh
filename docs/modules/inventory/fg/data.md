# FG data

Status of the model and enum is implemented. Prisma owns the models in `apps/api/prisma/schema.prisma`.

```mermaid
erDiagram
  FinishGood ||--o| ProdevProjectionMember : "is a member"
  ProdevProjection ||--o{ ProdevProjectionMember : contains
  FinishGood ||--o| RawMaterial : "paired RM (paired_fg_id)"
  RawMaterial ||--o| RmAnchorGroupItem : "anchor group item"
  FGRecipeItem }o--|| RawMaterial : uses
```

| Model or enum | Use in the bulk action |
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

The pair action sets `raw_materials.paired_fg_id`, may create a `RawMaterial` with its `RawMaterialForecastParam`, and may create an `FGRecipe` and one `FGRecipeItem` (README P1–P9). It never clears `paired_fg_id`. FG edit, RM edit, and both imports keep the pair units equal and the paired RM not `is_others` (README P11, P12). No schema change: the unique index on `paired_fg_id` and on `barcode` closes the races (README AB12, AB13).
