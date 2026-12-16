# Prodev on items (S9a) — Flow

Delta on [Prodev flow](../flow.md). The Projection state machine (`OPEN` → `FINISHED`), the run, the correction, the
Work Order, and the sign-off flows stay. This file names what changes: the data source, the item writes, the lock
order, and the cross-module calls.

## Projection save on items

```mermaid
sequenceDiagram
  participant W as Web modal
  participant P as prodev/projection service
  participant I as item/item-create.shared.ts (edge E6)
  participant R as lib/recipe-write.ts (lane L)
  participant DB as Postgres
  W->>P: POST /projections (group + gender, members: sku | item_id, reference_item_id, recipe lines)
  P->>DB: PRODUCTION_RECIPE_GRAPH domain lock → Projection (edit) → Forecast Group
  P->>R: lockItemsInOrder(members + components, one pass by id) → lockConversionsInOrder (FOR SHARE)
  P->>DB: check reference items ACTIVE, adoptable group, SKU free (Trash included)
  P->>I: createFgItemsFromReference(tx, rows) — one batch for every new member (BR3)
  I->>DB: insert items NEW_LAUNCHING + item forecast params (copied), batched
  P->>R: readReachableLoopEdges(all members) + in-memory loop check, then replaceRecipes(all members) — 4 statements (unit per line, use_size_calc)
  P->>DB: members, sales copy from item_issuances (one grouped read, BR6), delete stale forecasts (old BR3)
  P->>DB: removed created members → item Trash (BR17)
  P-->>W: 200; the controller writes the activity log
```

No queue job and no sheet sync after the commit (ID2). The old FG sheet enqueue and its error handling leave. The
item-create helper writes no log; the Prodev controller logs after the commit, as the item controllers do
(`item/fg/fg.controller.ts:88`). The recipe write in Prodev allows a `NEW_LAUNCHING` target only for a member of this
`OPEN` Projection (BR7).

## Old Projections

Every `/projections/:id…` route and the Prodev sign-off load the Projection with "has a member with `item_id`" and
answer 404 otherwise (BR1, AC28). The list filters the same way. Forecast Settings keeps refusing the delete of any
group that a `prodev_projections` row uses; the adoptable-groups query keeps excluding them (`prodev_projections.forecast_group_id`
is unique and Restrict).

## Cross-module calls

| Caller | Callee | How | Reason |
|---|---|---|---|
| `prodev/projection` | `item/item-create.shared.ts` (new file in the item module root: the batched FG item create core, extracted from `item/item.service.ts` near `:565` without a behavior change; no new `internal/` folder) | edge E6 (ADR 0030, lane E) | Item create owns SKU uniqueness and normalization |
| `prodev/projection` | `src/lib/recipe-write.ts` (`lockItemsInOrder` `:36`, `lockConversionsInOrder` `:50`, `readReachableLoopEdges` `:238` with an in-memory check over all members, as `production/recipe/import/bulk/bulk.upsert.ts` does; a new batched `replaceRecipes` beside `replaceRecipe` `:179`: header `createMany` with `skipDuplicates`, header `updateMany`, line `deleteMany`, line `createMany`, as the old `replaceBoms`, `projection.service.ts:400-417`) | lane L (exists; `item/item.service.ts` uses it too) | The recipe write owns the line unit rules (F1) |
| `prodev/recommendation`, `prodev/work-order` | `lib/planning/recipe-bom.utils.ts` | lane L (exists) | Size factor and unit conversion of recipe lines (BR9) |
| `prodev/*` | `forecast/internal/sign-off/` | edge E1 (exists) | Sign-off content hashes `item_id` (BR18) |
| `item` (FG edit, bulk status, others, Trash, FG Builder, import), `production/recipe` (save, delete, import), `forecast/settings` | Prodev tables | Prisma read of `prodev_projection_members` by `item_id` with status `OPEN`, after the item row lock (BR14); the recipe guard runs before `requireFgRecipeTarget` | Guard; no import of Prodev code |
| `forecast/internal/forecast.run.shared.ts` | `prodev_sales_copies` by `item_id` of `FINISHED` Projections | raw SQL (BR16) | Seed |
| `forecast/rm/internal/rm-open-po.shared.ts` | `rm_work_orders` PRODEV item rows + allocations | `prodevSupplySql` on `item_id`, with PO line quantities converted to the item unit by `itemUnitQuantitySql` as `fetchItemOpenPoQuantityMap` does (`:61-79`); `fetchProdevSupplyMap` feeds `prodev_reservation` and the supply adjustment of the item readers `rm-forecast.read.shared.ts` and `rm-planning.read.shared.ts` (BR13) | Reservation, finished supply |
| `purchase/po/candidates` | item Work Orders | `candidates.open-work-orders.shared.ts:20`, `candidates.service.ts:175,201` (bulk approve), `:401-402` (`work_order_source` per row, no correction on PRODEV), `:540` (add-to-draft scope) open to PRODEV item rows (BR12) | Candidate bucket |
| `purchase/internal/prodev-projection.shared.ts`, `po/prodev-source/prodev-source.service.ts:34` | Prodev item Work Orders, member SKUs | Prisma read; `wo.item_id IS NOT NULL` (BR1, BR19) | Label |
| `forecast/rm/rm-forecast.service.ts:441-454` (`approveItemWorkOrder`) | `rm_work_orders` | adds `source = 'GENERAL'` | The Recommendation approve stays General after the CHECK drop |

## Lock order (BR20)

`PRODUCTION_RECIPE_GRAPH` (only when the write saves a recipe) → Projection → Forecast Group → every existing item of
the write (members and components, one `lockItemsInOrder` pass by id) → unit conversions `FOR SHARE` by id →
the multi-member loop check (`readReachableLoopEdges`) → writes. This matches `production/recipe/recipe.service.ts:51` and the item writers that lock items
in one id pass, so no pair of writers waits in a cycle. Every BR14 writer locks the item row `FOR UPDATE` first, then
reads the `OPEN` membership. The finish locks the Projection, then the member items, then sets them ACTIVE (BR15).

## Readers on `staging` after S9a

Every reader in the table above reads item rows only. Old rows stay for the S12 script. The old FG guard
(`inventory/fg/prodev-member.service.ts`) keeps reading old `fg_id` members.
