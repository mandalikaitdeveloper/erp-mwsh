# Prodev on items (S9a) — Flow

Delta on [Prodev flow](../flow.md). The Projection state machine (`OPEN` → `FINISHED`), the run, the correction, the
Work Order, and the sign-off flows stay. This file names what changes: the data source, the item writes, the lock
order, and the cross-module calls.

## Projection save on items

```mermaid
sequenceDiagram
  participant W as Web modal
  participant P as prodev/projection service
  participant I as item/internal (edge E6)
  participant R as production/recipe write core (edge E7)
  participant DB as Postgres
  W->>P: POST /projections (members: sku | item_id, reference_item_id, recipe lines)
  P->>DB: lock Projection (edit) → Forecast Group → member items FOR UPDATE (id order) → component items FOR SHARE (BR20)
  P->>DB: check reference items ACTIVE, adoptable group, SKU free (Trash included)
  P->>I: createFgItemFromReference(tx, reference, sku, group) per new member (BR3)
  I->>DB: insert item NEW_LAUNCHING + item forecast param (copied) + item log
  P->>R: writeRecipeLines(tx, member item, lines, { allowNewLaunching: member of this OPEN Projection })
  R->>DB: replace production_recipe_lines (unit per line, F1)
  P->>DB: members, sales copy from item_issuances (BR6), delete stale forecasts (old BR3)
  P->>DB: removed created members → item Trash (BR17)
  P-->>W: 200 (activity log per write)
```

No queue job and no sheet sync after the commit (ID2). The old FG sheet enqueue and its error handling leave.

## Cross-module calls

| Caller | Callee | How | Reason |
|---|---|---|---|
| `prodev/projection` | `item/internal/item-create.shared.ts` (new file: the FG item create core of `item.service.ts`, extracted without a behavior change) | edge E6 (ADR 0030, lane E) | Item create owns SKU uniqueness, normalization, and the item log |
| `prodev/projection` | `production/recipe/recipe-write.shared.ts` (the save core of `saveProductionRecipe`, extracted; option to accept a `NEW_LAUNCHING` member) | edge E7 (ADR 0030, lane E) | The recipe write owns the line unit rules (F1) and the recipe history |
| `prodev/recommendation`, `prodev/work-order` | `lib/planning/recipe-bom.utils.ts` | lane L (exists) | Unit conversion of recipe lines (BR9) |
| `prodev/*` | `forecast/internal/sign-off/` | edge E1 (exists) | Sign-off content hashes `item_id` (BR18) |
| `item` (FG edit, status, Trash, FG Builder), `production/recipe`, `forecast/settings` | Prodev tables | Prisma read of `prodev_projection_members` by `item_id` with status `OPEN`, after the item row lock (BR14) | Guard; no import of Prodev code |
| `forecast/internal/forecast.run.shared.ts` | `prodev_sales_copies` by `item_id` of `FINISHED` Projections | raw SQL (BR16) | Seed |
| `forecast/rm/internal/rm-open-po.shared.ts` | `rm_work_orders` PRODEV item rows + allocations | `prodevSupplySql` by `item_id` (BR13) | Reservation, finished supply |
| `purchase/po/candidates`, `purchase/internal/prodev-projection.shared.ts`, `po/prodev-source` | Prodev item Work Orders, member item names | Prisma read (BR12, BR19) | Candidate bucket and label |

## Lock order (BR20)

Projection → Forecast Group → member items (by id) → component items. Every BR14 writer locks the item row
`FOR UPDATE` first, then reads the `OPEN` membership; a writer that also changes grouping locks the group first, as
today. The finish locks the Projection, then the member items, then sets them ACTIVE (BR15).

## Readers on `staging` after S9a

Every reader in the table above reads item rows only. Old rows stay for the S12 script. The old FG guard
(`inventory/fg/prodev-member.service.ts`) keeps reading old `fg_id` members.
