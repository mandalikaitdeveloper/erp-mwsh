# RM Recommendation on items — Data

Source of truth after the migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`.
Pattern: [ADR 0029](../../../architecture/0029-item-key-on-legacy-tables.md); precedent: [S8 data](../fg-items/data.md).

Status: S3b-1 implemented on `feature/item-s3b-rm-recommendation` ([plan S3b-1](../../../plans/2026-12-09-item-s3b1-rm-recommendation.md), PR #856); S3b-2 implemented on `feature/item-s3b2-rm-engine` ([plan S3b-2](../../../plans/2026-12-10-item-s3b2-rm-engine.md)). One migration in S3b-1 for every table of BR2 (S3b-2 adds no migration; S3b-1 already writes `total_need_horizon` of the parameter row). It is additive and
data-preserving. No table is created, renamed, or dropped. No row is inserted, updated, or deleted. The RM master
tables, the anchor group tables, and `po_work_order_allocations` do not change.

## Model

```mermaid
erDiagram
    ITEMS ||--o{ RM_WORK_ORDERS : "item_id, item_type (new)"
    RAW_MATERIALS ||--o{ RM_WORK_ORDERS : "rm_id (old rows, Prodev, Discontinue)"
    RM_WORK_ORDERS ||--o{ PO_WORK_ORDER_ALLOCATIONS : "work_order_id (unchanged)"
    ITEMS ||--o{ RM_WORK_ORDER_CHANGES : "item_id, item_type (new)"
    ITEMS ||--o{ RM_PLANNING_NOTES : "item_id, item_type (new)"
    ITEMS ||--o{ RM_PLANNING_NOTE_REVISIONS : "item_id, item_type (new)"
    ITEMS ||--o{ RM_RECOMMENDATION_CORRECTIONS : "item_id, item_type (new)"
    ITEMS ||--o{ RM_NEED_OVERRIDES : "item_id, item_type (new)"
    ITEMS ||--o{ RM_PLANNING_VISIBILITIES : "item_id, item_type (new)"
    ITEMS ||--o| RAW_MATERIAL_FORECAST_PARAMS : "item_id, item_type (new)"
    ITEMS ||--o{ RM_FORECASTS : "item_id, item_type (new)"
    ITEMS ||--o{ RM_SAFETY_STOCKS : "item_id, item_type (new)"
    ITEMS ||--o{ RM_FORECAST_MODEL_DECISIONS : "item_id, item_type (new)"
    RM_WORK_ORDERS {
        int id PK
        string rm_id "now nullable"
        string item_id "new, nullable"
        string item_type "new, FG or RM"
        enum source "GENERAL, PRODEV, DISCONTINUE"
        int month
        int year
    }
```

## Models

Every row below gets: `item_id VARCHAR(36) NULL`, `item_type "ItemType" NULL`, a composite FK `(item_id, item_type)`
→ `items (id, type)` (`ON UPDATE RESTRICT`), and three hand-written CHECKs (D13):
`<t>_owner_check` `num_nonnulls(rm_id, item_id) = 1`, `<t>_item_pair_check` `(item_id IS NULL) = (item_type IS NULL)`,
and no type CHECK (both FG and RM items are planned, BR1). `rm_id` becomes nullable. Existing CHECKs stay.

| Prisma model (table) | Kind | Item FK on delete | Key change | Status |
|---|---|---|---|---|
| `RMWorkOrder` (`rm_work_orders`) | history | Restrict | Mirror partial unique `rm_work_orders_general_item_period_key` on `(item_id, month, year) WHERE source = 'GENERAL' AND item_id IS NOT NULL`. CHECK `rm_work_orders_item_source_check`: `item_id IS NULL OR source = 'GENERAL'` (Prodev and Discontinue stay on `rm_id` until S9, BR21). Old partial uniques on `rm_id` stay | implemented (S3b-1) |
| `RMWorkOrderChange` (`rm_work_order_changes`) | history | Restrict | New index `(item_id, year, month, created_at, id)` | implemented (S3b-1) |
| `RMRecommendationCorrection` (`rm_recommendation_corrections`) | history | Restrict | New unique `(item_id, month, year)`; new index `(year, month, item_id)` | implemented (S3b-1) |
| `RmPlanningNote` (`rm_planning_notes`) | history | Restrict | New unique `(item_id, month, year)` | implemented (S3b-1) |
| `RmPlanningNoteRevision` (`rm_planning_note_revisions`) | history | Restrict | New indexes `(item_id, changed_at DESC, seq DESC)` and `(item_id, year, month)` | implemented (S3b-1) |
| `RMForecast` (`rm_forecasts`) | history | Restrict | New unique `(item_id, month, year)` | implemented (S3b-1) |
| `RMSafetyStock` (`rm_safety_stocks`) | history | Restrict | New unique `(item_id, month, year)` | implemented (S3b-1) |
| `RmForecastModelDecision` (`rm_forecast_model_decisions`) | history | Restrict | New unique `(item_id, year, month)` | implemented (S3b-1) |
| `RMNeedOverride` (`rm_need_overrides`) | configuration | Cascade (as the RM FK today) | New unique `(item_id, month, year)` | implemented (S3b-1) |
| `RMPlanningVisibility` (`rm_planning_visibilities`) | configuration | Cascade (as today) | New unique `(item_id, month, year)` | implemented (S3b-1) |
| `RawMaterialForecastParam` (`raw_material_forecast_params`) | configuration (L514) | Cascade | New `id SERIAL` PK (S8 step 1 pattern); `rm_id` becomes nullable and unique; new unique `item_id` | implemented (S3b-1) |
| `RecommendationSignOff` (`recommendation_sign_offs`) | – | – | none: a unit has no item key (BR14) | unchanged |
| `PoWorkOrderAllocation` (`po_work_order_allocations`) | – | – | none: S4 | unchanged |
| `RmAnchorGroup`, `RmAnchorGroupItem` | – | – | none; no reader after S3b-1 (BR12); dropped in S12 | unchanged |
| `RmForecastBuffer`, `RmRecommendationSetting` | – | – | none (global) | unchanged |
| `Item` (`items`) | – | – | back-relations only; `@@unique([id, type])` exists | implemented (S3b-1) |

PostgreSQL treats NULLs as distinct in a unique constraint, so each old key and its item mirror hold only for their
own rows. The Work Order key is partial already, so its mirror is partial too.

## Migration (data-preserving)

One migration, `<ts>_rm_planning_item_key`, created with `--create-only`, then reviewed (orchestrator O4 phase A/B):

1. `raw_material_forecast_params`: add `id SERIAL` (fills every old row), drop the PK on `rm_id`, add the PK on `id`,
   add the unique on `rm_id`, drop `NOT NULL` on `rm_id`.
2. The other ten tables: drop `NOT NULL` on `rm_id`.
3. All eleven tables: add `item_id`, `item_type`, the composite FK, the uniques and indexes above, and the CHECKs.
   Old rows pass every CHECK (`rm_id` set, `item_id` and `item_type` NULL).
4. No `UPDATE`, `DELETE`, or `INSERT` on existing rows.

Rehearsal: run the migration on a clone of the development database (242 Work Orders, 23 notes, 105 visibility rows,
2 corrections). The migration test checks the counts and a sample of values before and after (AC3).
Production rule: `migrate deploy` only; never reset.

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `RawMaterial` back-relations and the `rm` FKs (`Cascade` or `Restrict` today) | kept | Old rows only; the RM master is untouched until S12 |
| `po_work_order_allocations.work_order_id` → `rm_work_orders.id` | kept | Allocation keys on the Work Order id; item Work Orders get no allocation until S4 (BR15) |
| Purchase readers that join `raw_materials` on `wo.rm_id` (`candidates.open-work-orders.shared.ts:18`, `candidates.service.ts:328`, `po.service.ts:1021`) | kept as is | An item Work Order has `rm_id` NULL, so the join and the filter drop it (BR15, AC20). Purchase writes a change row with `rm_id` from an allocated Work Order (`approval.service.ts:91`); only old Work Orders are allocated, so `rm_id` is set |
| Prodev and Discontinue writers and readers of `rm_work_orders` | kept as is | They write `rm_id` with source PRODEV or DISCONTINUE; `rm_work_orders_item_source_check` keeps item rows GENERAL |
| Discontinue reads of `rm_planning_notes` and the anchor group (`discontinue.read.shared.ts`) | kept as is | Old rows, until S9 (BR21) |
| Item permanent delete (`item/shared/item-trash.shared.ts:163-165,182-184`) | extended | `has_forecast` also checks the history tables above; the error stays 409 `ITEM_HAS_FORECAST`. Configuration rows go with the item (Cascade) |
| Test and script deletes of these tables (L290) | to check in the plan | A Restrict FK to `items` fails a test cleanup that deletes items before these rows |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| Work Orders, changes, corrections, notes, revisions, `rm_forecasts`, `rm_safety_stocks`, model decisions | unchanged (existing reset and delete paths), scoped to item rows | old RM rows stay until S12 | BR2, ADR 0029 |
| `items` referenced by the history FKs | Restrict; items use soft delete; a permanent delete with planning history is refused (409 `ITEM_HAS_FORECAST`) | – | keeps the planning history |
| Parameters, overrides, visibility | Cascade with the item | – | configuration of the item (L514) |

## Data rules

- Exactly one owner per row: `num_nonnulls(rm_id, item_id) = 1` (CHECK, BR2).
- `item_id` and `item_type` are set together (CHECK).
- One GENERAL Work Order per item and month: partial unique on `item_id` (BR13, AB3). An item Work Order is GENERAL
  (CHECK).
- One note, correction, override, visibility, forecast, safety, and model decision row per item and month (uniques).
- One parameter row per item (unique `item_id`, BR25).
- Every S3b reader filters `item_id IS NOT NULL` (BR3). The flag that scopes the old rows is `item_id IS NULL` (L223).
