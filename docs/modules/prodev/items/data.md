# Prodev on items (S9a) — Data

Source of truth after the migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`.
Pattern: [ADR 0029](../../../architecture/0029-item-key-on-legacy-tables.md); precedents: [S8 data](../../forecast/fg-items/data.md),
[S3b data](../../forecast/rm-items/data.md). One migration `<ts>_prodev_item_key` for S9a and S9b together (one
contract lock; S9b adds `discontinue_anchors`, [discontinue-items data](../../forecast/discontinue-items/data.md)).
No table is created, renamed, or dropped. No row is inserted, updated, or deleted.

## Model

```mermaid
erDiagram
    ITEMS ||--o{ PRODEV_PROJECTION_MEMBERS : "item_id (new, unique), reference_item_id (new)"
    PRODEV_PROJECTION_MEMBERS ||--o{ PRODEV_SALES_COPIES : "item_id (new)"
    PRODEV_PROJECTION_MEMBERS ||--o{ PRODEV_FORECASTS : "item_id (new)"
    ITEMS ||--o{ PRODEV_RECOMMENDATION_CORRECTIONS : "item_id, item_type (new)"
    ITEMS ||--o{ RM_WORK_ORDERS : "item_id (S3b); PRODEV allowed (changed CHECK)"
    PRODEV_PROJECTIONS ||--o{ PRODEV_PROJECTION_MEMBERS : projection_id
    ITEMS ||--o| PRODUCTION_RECIPES : "member BOM (existing)"
```

## Models

| Prisma model (table) | Kind | Change | Item FK on delete | Status |
|---|---|---|---|---|
| `ProdevProjectionMember` (`prodev_projection_members`) | history | New `id SERIAL` PK (S8 step 1 pattern; ADR 0029 item 5); `fg_id` becomes nullable and unique; `reference_fg_id` nullable; new `item_id`, `item_type` (FG only), `reference_item_id`, `reference_item_type` (FG only); unique `item_id`; index `reference_item_id`; CHECKs below | Restrict (both) | planned |
| `ProdevSalesCopy` (`prodev_sales_copies`) | history | `fg_id` nullable; new `item_id` with FK → `prodev_projection_members(item_id)` Cascade (as the old FK to the member); unique `(item_id, year, month)` | Cascade via the member | planned |
| `ProdevForecast` (`prodev_forecasts`) | history | same as the sales copy; unique `(item_id, year, month)` | Cascade via the member | planned |
| `ProdevRecommendationCorrection` (`prodev_recommendation_corrections`) | history | `rm_id` nullable; new `item_id`, `item_type` (FG or RM), composite FK → `items(id, type)`; unique `(projection_id, item_id)`; index `item_id` | Restrict | planned |
| `RMWorkOrder` (`rm_work_orders`) | history | Drop CHECK `rm_work_orders_item_source_check` (`item_id IS NULL OR source = 'GENERAL'`): every source may hold an item. Tests that assert this CHECK change in the plan. New partial unique `rm_work_orders_prodev_item_period_key` on `(item_id, month, year, prodev_projection_id) WHERE source = 'PRODEV' AND item_id IS NOT NULL` | Restrict (S3b) | planned |
| `RMWorkOrderChange` | history | none (item key exists) | – | unchanged |
| `ProdevProjection`, `ProdevWorkOrderBatch` | – | none | – | unchanged |
| `ProductionRecipe`, `ProductionRecipeLine` | – | none; Prodev writes member recipes through the recipe write core (flow.md) | – | unchanged |
| `FinishGoodForecastParam` | – | none; Prodev writes item rows (`item_id`, S8) | – | unchanged |
| `Item` (`items`) | – | back-relations only; `@@unique([id, type])` exists | – | planned |

Every changed history table gets: `<t>_owner_check` `num_nonnulls(<old key>, item_id) = 1` and
`<t>_item_pair_check` `(item_id IS NULL) = (item_type IS NULL)` where `item_type` exists. The member table also gets
`prodev_projection_members_reference_owner_check`: `(item_id IS NULL) = (reference_item_id IS NULL)` and
`(fg_id IS NULL) = (reference_fg_id IS NULL)` — an item member has an item reference, an old member an old one.
Type CHECKs: member and reference `item_type = 'FG'`.

## Migration (data-preserving)

1. `prodev_projection_members`: add `id SERIAL` (fills old rows), move the PK from `fg_id` to `id`, add the unique on
   `fg_id`, drop `NOT NULL` on `fg_id` and `reference_fg_id`. The FKs of `prodev_sales_copies` and `prodev_forecasts`
   to `prodev_projection_members(fg_id)` stay valid on the new unique (drop and recreate them in the same migration).
2. Add the item columns, FKs, uniques, indexes, and CHECKs above. Old rows pass every CHECK.
3. `rm_work_orders`: drop `rm_work_orders_item_source_check`; add the PRODEV item partial unique (S9b adds the
   DISCONTINUE one in the same migration).
4. No `UPDATE`, `DELETE`, or `INSERT` on rows.

Rehearsal: the migration test on a clone of the development database (0 Prodev rows today) plus a seeded old Projection
with members, copies, forecasts, corrections, and a Prodev Work Order: counts and sample values equal before and after
(L560 full suite). Production: `migrate deploy` only.

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `FinishGood` and `RawMaterial` back-relations of the Prodev tables | kept | Old rows only, until S12 |
| `inventory/fg/prodev-member.service.ts`, `forecast/internal/prodev-member.shared.ts` | kept, filtered to `fg_id IS NOT NULL` | Guard old FG only (README Non-goals) |
| Item permanent delete `has_forecast` (`item/shared/item-trash.shared.ts`) | extended | Prodev member, sales copy, forecast, and correction rows count as history; 409 `ITEM_HAS_FORECAST` |
| Test and script deletes of these tables (L290) | to check in the plan | Restrict FKs to `items` fail a cleanup that deletes items first |
| Hand-written CHECKs on these tables (L261, L546) | grep done: `rm_work_orders_source_projection_check`, `approval_snapshot_check`, `owner_check`, `item_pair_check` stay; only `item_source_check` changes | – |

## Delete strategy (D11)

| Model | Strategy | Reason |
|---|---|---|
| Members, copies, forecasts, corrections | unchanged (Projection edit and delete, old BR3, BR17), scoped to item rows | old rows stay until S12 |
| A Prodev-created item | item Trash (soft delete, BR17); permanent delete refused while history rows exist | ADR 0029 |

## Data rules

- One owner per row (CHECK); `item_id` and `item_type` set together (CHECK); a member's reference has the member's key kind (CHECK).
- One member row per item (unique `item_id`): an item is in one Projection only (old BR1).
- One sales copy and one forecast per member item and month (uniques).
- One correction per Projection and item (unique); one PRODEV Work Order per Projection, item, and month (partial unique, BR11).
- Every Prodev reader filters `item_id IS NOT NULL` (BR1).
