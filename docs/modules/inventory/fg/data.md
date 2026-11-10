# FG data

Status of the model and enum is implemented. Prisma owns the models in `apps/api/prisma/schema.prisma`.

```mermaid
erDiagram
  FinishGood ||--o| ProdevProjectionMember : "is a member"
  ProdevProjection ||--o{ ProdevProjectionMember : contains
```

| Model or enum | Use in the bulk action |
|---|---|
| `FinishGood` | Identify FG by the unique slug. Write its lifecycle status with the authenticated actor. |
| `FGStatus` | Use the shared status enum for the target status. |
| `ProdevProjectionMember` | Check whether the FG belongs to an open Projection under [Prodev BR12](../../prodev/README.md#business-rules). |

## Delete strategy

FG in Trash have a deletion timestamp. See the [existing soft-delete lifecycle](../../../../apps/api/docs/application/inventory/fg/README.md#soft-delete-lifecycle).
