# Prodev — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions, not every column
type. Global ERD: `apps/api/docs/DATABASE.md`.

## Model

```mermaid
erDiagram
    FORECAST_GROUP ||--o| PRODEV_PROJECTION : "projected group"
    FORECAST_GROUP ||--o{ PRODEV_PROJECTION : "reference group"
    PRODEV_PROJECTION ||--|{ PRODEV_PROJECTION_MEMBER : maps
    FINISH_GOOD ||--o| PRODEV_PROJECTION_MEMBER : "new FG"
    FINISH_GOOD ||--o{ PRODEV_PROJECTION_MEMBER : "reference FG"
    PRODEV_PROJECTION_MEMBER ||--o{ PRODEV_SALES_COPY : "copied sales"
    PRODEV_PROJECTION_MEMBER ||--o{ PRODEV_FORECAST : forecast
    PRODEV_PROJECTION ||--o{ PRODEV_RECOMMENDATION_CORRECTION : adjusts
    PRODEV_PROJECTION ||--o{ RM_WORK_ORDER : "Prodev source"
    RM_WORK_ORDER ||--o{ PO_WORK_ORDER_ALLOCATION : "allocated to PO"
    PRODEV_PROJECTION {
        uuid id PK
        uuid forecast_group_id UK
        uuid reference_group_id FK
        int launch_month
        int launch_year
        int horizon
        enum status
        int version
        boolean group_adopted "new 2026-11-06"
    }
    PRODEV_PROJECTION_MEMBER {
        uuid projection_id FK
        uuid fg_id UK
        uuid reference_fg_id FK
        boolean fg_created "new 2026-11-06"
    }
    PRODEV_SALES_COPY {
        uuid projection_id FK
        uuid fg_id FK
        int year
        int month
        int qty
    }
    PRODEV_FORECAST {
        uuid projection_id FK
        uuid fg_id FK
        int year
        int month
        decimal base_forecast
        decimal final_forecast
    }
    RM_WORK_ORDER {
        int id PK
        uuid rm_id
        int month
        int year
        uuid prodev_projection_id "nullable, new"
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `ProdevProjection` (`prodev_projections`) | One Projection of one new-FG group: reference group, launch month, horizon, status, version, finish audit | `forecast_group_id` unique; FK to `ForecastGroup` twice (Restrict); CHECK `horizon` 1–12, `launch_month` 1–12, `launch_year` 2000–2100 | `@@index([status, created_at])`, `@@index([reference_group_id])` | implemented |
| `ProdevProjectionMember` (`prodev_projection_members`) | New FG → reference FG, one row per member | `fg_id` unique (BR1); FK projection (Cascade), `fg_id` and `reference_fg_id` to `FinishGood` (Restrict) | `@@index([projection_id])`, `@@index([reference_fg_id])` | implemented |
| `ProdevSalesCopy` (`prodev_sales_copies`) | Monthly sales copied from the reference FG (BR3), later the seed history (BR14) | `@@unique([fg_id, year, month])`; FK member (Cascade) | `@@index([projection_id])` | implemented |
| `ProdevForecast` (`prodev_forecasts`) | Prodev FG forecast per month: model, base, final, safety, `version`, adjusted audit (BR4, BR22) | `@@unique([fg_id, year, month])`; FK member (Cascade) | `@@index([projection_id, year, month])` | implemented |
| `ProdevRecommendationCorrection` (`prodev_recommendation_corrections`) | Prodev target per Projection and RM, with `version` (BR7, BR22) | `@@unique([projection_id, rm_id])`; FK projection (Cascade), RM (Cascade) | `@@index([rm_id])` | implemented |
| `ProdevWorkOrderBatch` (`prodev_work_order_batches`) | One Work Order upsert request: idempotency scope, key, `request_hash`, first result (S11) | `@@unique([idempotency_scope, idempotency_key])`; FK projection (Cascade) | `@@index([projection_id, created_at])` | implemented |
| `ProdevProjection`, changed 2026-11-06 | New `group_adopted` (boolean, default false): the Projection adopted an existing `NEW_LAUNCHING` group (BR25), so delete keeps the group (BR17) | no new constraint | — | implemented ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| `ProdevProjectionMember`, changed 2026-11-06 | New `fg_created` (boolean, default false): Prodev created this FG (BR23), so removal and delete soft delete it (BR26) | no new constraint | — | implemented ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| `RMWorkOrder` (`rm_work_orders`), changed | New nullable `prodev_projection_id` (FK Restrict) = Work Order source (BR9) | Replace `@@unique([rm_id, month, year])` with two partial unique indexes: `(rm_id, month, year) WHERE prodev_projection_id IS NULL` and `(rm_id, month, year, prodev_projection_id) WHERE prodev_projection_id IS NOT NULL` | `@@index([prodev_projection_id])` | implemented |

The partial indexes need raw SQL in the migration (`--create-only`). Prisma then has no
`rm_id_month_year` key for `RMWorkOrder`. Every Work Order reader and writer by RM and period
(README → Codebase findings) changes to a General-only lookup in the same task (BR10).

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `ProdevProjectionStatus` | `PRODEV_PROJECTION_STATUS` in `packages/shared/src/enums.ts` | `OPEN`, `FINISHED` | implemented |

`bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `ProdevProjection` | `id`; `forecast_group_id` | Name comes from the group, not stored twice. Status, horizon, and launch month depend on the Projection only | BCNF |
| `ProdevProjectionMember` | `fg_id` | Role comes from `FinishGoodForecastParam`, not stored. `projection_id` and `reference_fg_id` depend on `fg_id` | BCNF |
| `ProdevSalesCopy` | `(fg_id, year, month)` | `qty` is a stored copy on purpose: the reference keeps selling, and the copy must not move (BR3, BR14). `projection_id` is a stored FK for the cascade; it equals the member's Projection | 3NF (deliberate copy) |
| `ProdevForecast` | `(fg_id, year, month)` | Base and safety are stored engine output, so the read path does not run the engine. Need is `final_forecast` (BR5), not stored twice | BCNF |
| `ProdevRecommendationCorrection` | `(projection_id, rm_id)` | Target `quantity`, `reason`, and `version` depend on the key | BCNF |
| `ProdevWorkOrderBatch` | `id`; `(idempotency_scope, idempotency_key)` | `request_hash` and the stored result depend on the request; the result is a stored copy on purpose, for replay (S11) | BCNF |

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `Forecast` (`schema.prisma:440-473`) | changed: own table `ProdevForecast` with fewer snapshot fields | Prodev reads base, final, safety, model, adjusted, version. A shared table would collide with the General run after finish |
| `RMRecommendationCorrection` (`schema.prisma:894`) | changed: key `(projection_id, rm_id)`, no period | Its key `(rm_id, month, year)` cannot hold a second source; the Prodev Recommendation covers the whole Projection (BR7) |
| `FGIssuance.channel_id` | not taken | Prodev reads the monthly sum only |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `ProdevProjection` | hard delete, only `OPEN` without Prodev Work Order (BR17); also deletes its `ForecastGroup` unless `group_adopted` | `FINISHED` kept forever | A finished Projection seeds the General forecast and explains its Work Orders. An adopted group existed before the Projection |
| `FinishGood` created by Prodev (`fg_created`) | soft delete (`deleted_at`) with the group cleared, when its member leaves or the Projection is deleted (BR26) | restore in the FG page | `FinishGood.code` stays unique over deleted rows; the FG page keeps a restore path |
| Children (member, sales copy, forecast, correction, Work Order batch) | cascade with the Projection | — | No meaning without the Projection |
| `RMWorkOrder` with a Projection | FK Restrict | — | A Work Order with PO allocations must stay |

## Data rules

- `FGRecipe` and `FGRecipeItem` of an `OPEN` member are written only by Prodev (BR15); no new
  table holds the BOM.
- `prodev_projections.forecast_group_id` is unique: one Projection per group.
- `prodev_projection_members.fg_id` is unique: one Projection per FG (BR1).
- `group_adopted` and `fg_created` default to false. The migration adds them with that default and
  changes no row; production has no Projection (2026-11-06).
- A new FG uses the `finish_goods.code` unique index as the final guard of BR24 (AB16).
- The two partial unique indexes on `rm_work_orders` allow one General and one Prodev Work Order
  per Projection for the same RM and month (BR9).
- CHECK constraints on month, year, and horizon ranges, as in the existing forecast tables.
- CHECK `rm_work_orders_prodev_quantity_positive`: a Prodev Work Order has a quantity above 0; General Work Orders
  do not change. CHECK `prodev_recommendation_corrections_quantity_nonnegative`: a correction target is null or 0 and
  above (S12, D13; migration `20261106200000_prodev_quantity_checks`).
