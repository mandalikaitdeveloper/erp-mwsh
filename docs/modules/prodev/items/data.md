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
    ITEMS ||--o{ RM_WORK_ORDERS : "item_id (S3b); PRODEV allowed (CHECK dropped)"
    PRODEV_PROJECTIONS ||--o{ PRODEV_PROJECTION_MEMBERS : projection_id
    ITEMS ||--o| PRODUCTION_RECIPES : "member BOM (existing)"
```

## Models

| Prisma model (table) | Kind | Change | Item FK on delete | Status |
|---|---|---|---|---|
| `ProdevProjectionMember` (`prodev_projection_members`) | history | New `id SERIAL` PK (S8 step 1 pattern; ADR 0029 item 5); `fg_id` becomes nullable and unique; `reference_fg_id` nullable; new `item_id`, `item_type`, `reference_item_id`, `reference_item_type`; composite FKs `(item_id, item_type)` and `(reference_item_id, reference_item_type)` → `items(id, type)` `ON DELETE RESTRICT ON UPDATE RESTRICT`; unique `item_id`; index `reference_item_id`; CHECKs below | Restrict (both) | implemented |
| `ProdevSalesCopy` (`prodev_sales_copies`) | history | `fg_id` nullable; new `item_id` with FK → `prodev_projection_members(item_id)` Cascade (as the old FK to the member); unique `(item_id, year, month)` | Cascade via the member | implemented |
| `ProdevForecast` (`prodev_forecasts`) | history | same as the sales copy; unique `(item_id, year, month)` | Cascade via the member | implemented |
| `ProdevRecommendationCorrection` (`prodev_recommendation_corrections`) | history | `rm_id` nullable; new `item_id`, `item_type` (FG or RM), composite FK → `items(id, type)` `ON DELETE RESTRICT ON UPDATE RESTRICT`; unique `(projection_id, item_id)`; index `item_id` | Restrict | implemented |
| `RMWorkOrder` (`rm_work_orders`) | history | Drop CHECK `rm_work_orders_item_source_check` (`item_id IS NULL OR source = 'GENERAL'`): every source may hold an item. New partial unique `rm_work_orders_prodev_item_period_key` on `(item_id, month, year, prodev_projection_id) WHERE source = 'PRODEV' AND item_id IS NOT NULL` | Restrict (S3b) | implemented |
| `RMWorkOrderChange` | history | none (item key exists) | – | unchanged |
| `ProdevProjection`, `ProdevWorkOrderBatch` | – | none | – | unchanged |
| `ProductionRecipe`, `ProductionRecipeLine` | – | none; Prodev writes member recipes through `src/lib/recipe-write.ts` (flow.md) | – | unchanged |
| `FinishGoodForecastParam` | – | none; Prodev writes item rows (`item_id`, S8) | – | unchanged |
| `Item` (`items`) | – | back-relations only; `@@unique([id, type])` exists | – | implemented |

CHECKs (PostgreSQL composite FKs are `MATCH SIMPLE`: a NULL type skips the FK, so every pair needs a CHECK):

- Every changed history table: `<t>_owner_check` `num_nonnulls(<old key>, item_id) = 1`.
- `prodev_projection_members`: `_item_pair_check` `(item_id IS NULL) = (item_type IS NULL)`;
  `_reference_item_pair_check` `(reference_item_id IS NULL) = (reference_item_type IS NULL)`;
  `_reference_owner_check` `(item_id IS NULL) = (reference_item_id IS NULL)` and `(fg_id IS NULL) = (reference_fg_id IS NULL)`;
  type CHECKs `item_type IS NULL OR item_type = 'FG'` and `reference_item_type IS NULL OR reference_item_type = 'FG'`
  (S8 pattern, `migrations/20261208120000_forecast_item_key/migration.sql`).
- `prodev_recommendation_corrections`: `_item_pair_check` `(item_id IS NULL) = (item_type IS NULL)`.
- Kept: `rm_work_orders_source_projection_check`, `rm_work_orders_approval_snapshot_check`, `rm_work_orders_owner_check`,
  `rm_work_orders_item_pair_check`, `rm_work_orders_prodev_quantity_positive`, and
  `prodev_recommendation_corrections_quantity_nonnegative` (`migrations/20261106200000_prodev_quantity_checks/migration.sql:2-6`).
  They hold for item rows.

## Migration (data-preserving)

PostgreSQL refuses to drop a PK that a FK uses (`2BP01`), so step 1 runs in this order:

1. Drop `prodev_sales_copies_fg_id_fkey` and `prodev_forecasts_fg_id_fkey`.
2. `prodev_projection_members`: drop `prodev_projection_members_pkey`; add `id SERIAL NOT NULL` (fills old rows); add the
   PK on `id`; drop `NOT NULL` on `fg_id` and `reference_fg_id`; create the unique index on `fg_id`.
3. Recreate both `fg_id` FKs to `prodev_projection_members(fg_id)` with `ON DELETE CASCADE`.
4. Add the item columns, FKs, uniques, indexes, and CHECKs above. Old rows pass every CHECK.
5. `rm_work_orders`: drop `rm_work_orders_item_source_check`; add the PRODEV item partial unique (S9b adds the
   DISCONTINUE one in the same migration).
6. No `UPDATE`, `DELETE`, or `INSERT` on rows.

Rehearsal: the migration test on a clone of the development database (0 Prodev rows today) plus a seeded old Projection
with members, copies, forecasts, corrections, and a Prodev Work Order: counts and sample values equal before and after.
Production: `migrate deploy` only.

Tests that assert the old database shape change in the plan: `apps/api/src/test/migration/forecast-discontinue.test.ts:213-219`
(the exact list of `rm_work_orders` period keys). `rm-planning-item-key.migration.test.ts` stays: it runs the historical
S3b-1 migration in a private schema (design r2).

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `FinishGood` and `RawMaterial` back-relations of the Prodev tables | kept | Old rows only, until S12 |
| `inventory/fg/prodev-member.service.ts`, `forecast/internal/prodev-member.shared.ts` | kept, filtered to `fg_id IS NOT NULL` | Guard old FG only (README Non-goals) |
| Item permanent delete `HAS_FORECAST_SQL` (`item/item-trash.service.ts:188`) | extended | `prodev_projection_members.item_id` and `.reference_item_id`, `prodev_recommendation_corrections.item_id` count as history (409 `ITEM_HAS_FORECAST`); copies and forecasts go with the member (Cascade, no item FK). Without the reference check, Clean Trash fails its whole batch on a Restrict FK |
| Readers that rely on "an item Work Order is GENERAL" | each gets an explicit filter | Dropping the CHECK removes that invariant: `approveItemWorkOrder` (`forecast/rm/rm-forecast.service.ts:441-454`) stays GENERAL; `purchase/po/candidates/candidates.open-work-orders.shared.ts:20`, `candidates.service.ts:175,201,401-402,540` open to PRODEV and DISCONTINUE with the source per row; `purchase/po/prodev-source/prodev-source.service.ts:34` adds `item_id IS NOT NULL`. The plan lists every reader of `rm_work_orders.item_id` with its source filter |
| `prodev_projections.forecast_group_id` (unique, Restrict) | kept | An old Projection keeps its group; Forecast Settings delete and adoption keep excluding any group of any Projection |
| Test and script deletes of these tables (L290) | to check in the plan | Restrict FKs to `items` fail a cleanup that deletes items first (for example `apps/api/src/test/prodev/prodev.fixtures.ts:17,20`) |

## Delete strategy (D11)

| Model | Strategy | Reason |
|---|---|---|
| Members, copies, forecasts, corrections | unchanged (Projection edit and delete, old BR3, BR17), scoped to item rows | old rows stay until S12 |
| A Prodev-created item | item Trash (soft delete, BR17); permanent delete refused while history rows exist | ADR 0029 |

## Data rules

- One owner per row (CHECK); each item id and its type set together (CHECKs); a member's reference has the member's key kind (CHECK).
- One member row per item (unique `item_id`): an item is in one Projection only (old BR1).
- One sales copy and one forecast per member item and month (uniques).
- One correction per Projection and item (unique); one PRODEV Work Order per Projection, item, and month (partial unique, BR11).
- Every Prodev reader filters `item_id IS NOT NULL` (BR1).
