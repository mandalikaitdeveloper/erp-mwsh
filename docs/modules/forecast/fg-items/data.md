# Forecast FG on items — Data

Source of truth after the migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`.
Pattern: [ADR 0029](../../../architecture/0029-item-key-on-legacy-tables.md).

Status: implemented on `feature/item-s8-forecast-fg` ([plan](../../../plans/2026-12-08-item-s8-forecast-fg.md)). One migration, additive and data-preserving (BR4). No table is created, renamed, or dropped. No row
is deleted, moved, or rewritten. The FG and RM master tables do not change.

## Model

```mermaid
erDiagram
    ITEMS ||--o| FINISH_GOOD_FORECAST_PARAMS : "item_id, item_type (new)"
    FINISH_GOODS ||--o| FINISH_GOOD_FORECAST_PARAMS : "fg_id (old rows)"
    FORECAST_GROUPS ||--o{ FINISH_GOOD_FORECAST_PARAMS : members
    ITEMS ||--o{ FORECASTS : "item_id, item_type (new)"
    FINISH_GOODS ||--o{ FORECASTS : "fg_id (old rows)"
    ITEMS ||--o{ FG_SAFETY_STOCKS : "item_id, item_type (new)"
    FINISH_GOODS ||--o{ FG_SAFETY_STOCKS : "fg_id (old rows)"
    FINISH_GOOD_FORECAST_PARAMS {
        int id PK "new surrogate key"
        string fg_id UK "now nullable"
        string item_id UK "new, nullable"
        string item_type "new, FG only"
        string forecast_group_id FK
    }
    FORECASTS {
        int id PK
        string fg_id "now nullable"
        string item_id "new, nullable"
        string item_type "new, FG only"
        int month
        int year
    }
    FG_SAFETY_STOCKS {
        int id PK
        string fg_id "now nullable"
        string item_id "new, nullable"
        string item_type "new, FG only"
        int month
        int year
    }
```

## Models

| Prisma model (table) | Change | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `FinishGoodForecastParam` (`finish_good_forecast_params`) | New `id` (autoincrement) becomes the PK; `fg_id` becomes nullable and unique; new `item_id`, `item_type` | `@@unique([fg_id])`, `@@unique([item_id])`; composite FK `(item_id, item_type)` → `items (id, type)` `onDelete: Cascade` (changed during T13, 2026-12-08: the parameter row is item configuration, like the old FG `Cascade`; a Restrict FK blocked every item delete once each FG item got a parameter row); CHECK `num_nonnulls(fg_id, item_id) = 1`; CHECK `item_type IS NULL OR item_type = 'FG'`; CHECK `(item_id IS NULL) = (item_type IS NULL)` | existing group and role indexes kept | implemented |
| `Forecast` (`forecasts`) | `fg_id` becomes nullable; new `item_id`, `item_type` | `@@unique([fg_id, month, year])` kept; new `@@unique([item_id, month, year])`; same composite FK and three CHECKs; existing month, year, ratio CHECKs kept | new `@@index([item_id])` is covered by the unique; existing indexes kept | implemented |
| `FGSafetyStock` (`fg_safety_stocks`) | `fg_id` becomes nullable; new `item_id`, `item_type` | `@@unique([fg_id, month, year])` kept; new `@@unique([item_id, month, year])`; same composite FK and three CHECKs | – | implemented |
| `ForecastGroup` (`forecast_groups`) | none; `members` now holds old and item rows | unchanged | unchanged | unchanged |
| `ForecastConfigHistory` | none; new snapshots store `item_id`, `sku`, `name` | unchanged | unchanged | unchanged |
| `Item` (`items`) | back-relations only | `@@unique([id, type])` exists (`schema.prisma`, model `Item`) | – | implemented |

PostgreSQL treats NULLs as distinct in a unique constraint, so `@@unique([fg_id, month, year])` and
`@@unique([item_id, month, year])` each hold only for their own rows. No partial index is needed.

## Migration (data-preserving)

Order inside one migration (`--create-only`, then the hand-written SQL is reviewed):

1. `finish_good_forecast_params`: add `id SERIAL`, which fills every old row. Drop the PK on `fg_id`. Add the PK on `id`.
   Add the unique on `fg_id`. Drop `NOT NULL` on `fg_id`.
2. `forecasts`, `fg_safety_stocks`: drop `NOT NULL` on `fg_id`.
3. All three: add `item_id VARCHAR(36) NULL`, `item_type "ItemType" NULL`, the composite FK, the uniques, and the
   three CHECKs. Old rows pass every CHECK (`fg_id` set, `item_id` and `item_type` NULL).
4. No `UPDATE`, `DELETE`, or `INSERT` on existing rows.

Rehearsal: run the migration on a clone of the development database with the dev row counts (3,472 forecasts,
374 params, 2,437 safety rows). The migration test checks the counts and a sample of values before and after (AC6).
Production rule: `migrate deploy` only; never reset.

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `FinishGood.forecast_param` back-relation (1:1 on `fg_id`) | kept | `fg_id` stays unique; old FG code paths still compile until S12 |
| Cascade from `finish_goods` (`fg` relation `onDelete: Cascade`) | kept | Old rows only; the FG master is untouched |
| Readers outside S8 that use `fg_id` (`recipe-bom.shared.ts`, `inventory/fg/fg.service.ts:726-740`, `prodev/*`, RM planning) | kept as is | They read old rows by `fg_id` and stop or keep working on old data until their slice (README weak point 1) |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `FinishGoodForecastParam`, `Forecast`, `FGSafetyStock` | unchanged (hard delete by reset and history clear, scoped to item rows) | old FG rows stay until S12 fills `item_id` and drops `fg_id` | BR4, ADR 0029 |
| `items` referenced by the new FKs | `Restrict` from `forecasts` and `fg_safety_stocks`; `Cascade` from `finish_good_forecast_params` | items use soft delete (`deleted_at`); a permanent item delete with forecast or safety rows is refused (409 `ITEM_HAS_FORECAST`); its parameter row goes with the item | Restrict keeps the forecast history; the parameter row is configuration |

## Data rules

- Exactly one owner per row: `num_nonnulls(fg_id, item_id) = 1` (CHECK, BR4).
- Only an FG item owns a row: composite FK on `(item_id, item_type)` and CHECK `item_type = 'FG'` (BR6).
- One parameter row per FG item: unique `item_id` (BR6).
- One forecast and one safety row per FG item and month: unique `(item_id, month, year)`.
- Every S8 reader filters `item_id IS NOT NULL` (BR5). The flag that scopes the old rows is `item_id IS NULL` (L223).
- A permanent delete of an FG item with a forecast row fails on the FK. Check `item/fg` permanent delete and its tests
  for this case (L290).
