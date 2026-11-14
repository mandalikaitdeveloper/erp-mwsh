# Inventory — Item master — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`.
This file shows the model and the decisions, not every column type.

## Model

```mermaid
erDiagram
    ITEM_CATEGORY ||--o{ ITEM : groups
    UNIT ||--o{ ITEM : measures
    ITEM ||--o| FINISH_GOOD_DETAIL : "FG role"
    ITEM ||--o| RAW_MATERIAL_DETAIL : "RM role"
    ITEM ||--o{ ITEM_STOCK : balances
    ITEM ||--o{ ITEM_ISSUANCE : issues
    ITEM ||--o{ STOCK_MOVEMENT : moves
    FINISH_GOOD_SIZE ||--o{ FINISH_GOOD_DETAIL : sizes
    FINISH_GOOD_DETAIL ||--o| FG_RECIPE : "recipe header"
    FG_RECIPE ||--o{ FG_RECIPE_ITEM : lines
    RAW_MATERIAL_DETAIL ||--o{ FG_RECIPE_ITEM : "component"
    RAW_MATERIAL_DETAIL ||--o{ PURCHASE_ORDER_ITEM : "bought as"
    RAW_MATERIAL_DETAIL ||--o{ SUPPLIER_MATERIAL : "supplied by"
    FINISH_GOOD_DETAIL ||--o{ FORECAST : "forecast"
    ITEM {
        uuid id PK "reused FG or RM id"
        string code "unique among live items"
        string slug UK
        string name
        enum status "ItemStatus"
        datetime deleted_at
    }
    FINISH_GOOD_DETAIL {
        uuid item_id PK "FK items"
        enum gender
        int size_id
    }
    RAW_MATERIAL_DETAIL {
        uuid item_id PK "FK items"
        decimal min_stock
    }
    ITEM_STOCK {
        int id PK
        uuid item_id
        string location_id
        enum stock_condition
        date period_month
        decimal qty
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `Item` (`items`) | One physical good; fields shared by every role | PK `id`; `slug` unique; partial unique `code` where `deleted_at IS NULL` | partial active `updated_at`; GIN trigram `name`, `code`; `category_id`; `unit_id`; `(status, deleted_at)`; `(is_others, deleted_at)` | planned |
| `FinishGoodDetail` (`finish_good_details`) | FG role: gender, size, description | PK = FK `item_id` → `items` (`Restrict`) | `size_id`; `gender` | planned |
| `RawMaterialDetail` (`raw_material_details`) | RM role: minimum stock | PK = FK `item_id` → `items` (`Restrict`) | — (PK covers the FK) | planned |
| `ItemCategory` (`item_categories`) | One category list for every item | `slug` unique | `name` | planned |
| `ItemStock` (`item_stocks`) | One balance per item, location, condition, period | unique `(item_id, location_id, stock_condition, period_month)`; CHECK quantity rule (Data rules) | `(period_month, location_id, stock_condition, item_id)`, `(period_month, item_id)`, `location_id` | planned |
| `ItemIssuance` (`item_issuances`) | Monthly issuance per item and channel | unique `(item_id, channel_id, year, month)`; CHECK `qty >= 0` | `(year, month)`, `(channel_id, year, month)` | planned |
| `ItemArchive` (`items_archive`) | Retention target for old Trash rows (D11 rule 6) | PK `id` | `archived_at` | planned |
| `StockMovement` (`stock_movements`) | Adds `item_id` FK → `items` (`Restrict`); `entity_type` and `entity_id` stay as history (K1) | — | `(item_id, created_at)`, `(item_id, period_month)` | planned |

Child FK targets move; the column names stay (K5):

| Column | Old target | New target |
|---|---|---|
| `fg_recipes.fg_id`, `forecasts.fg_id`, `fg_safety_stocks.fg_id`, `finish_good_forecast_params.fg_id`, `prodev_projection_members.fg_id`, `prodev_projection_members.reference_fg_id`, `discontinue_anchors.fg_id`, `qc_handover_items.fg_id` | `finish_goods` | `finish_good_details.item_id` |
| `fg_recipe_items.rm_id`, `purchase_order_items.rm_id`, `purchase_approval_corrections.anchor_rm_id`, `supplier_materials.raw_material_id`, `discontinue_anchors.anchor_rm_id`, `rm_forecasts.rm_id`, `rm_safety_stocks.rm_id`, `raw_material_forecast_params.rm_id`, `rm_need_overrides.rm_id`, `rm_planning_visibilities.rm_id`, `rm_work_orders.rm_id`, `rm_work_order_changes.rm_id`, `rm_recommendation_corrections.rm_id`, `prodev_recommendation_corrections.rm_id`, `rm_planning_notes.rm_id`, `rm_planning_note_revisions.rm_id`, `rm_anchor_group_items.rm_id` | `raw_materials` | `raw_material_details.item_id` |

Columns without an FK today stay without one unless the plan proves the rows are live references: `prodev_forecasts.fg_id`, `prodev_sales_copies.fg_id`, `qc_incoming_items.rm_id`, `qc_lots.rm_id`, `fg_sheet_sync_failures.fg_id`, `raw_material_sheet_sync_failures.raw_material_id` (impact checklist IM-DB-C03).

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `ItemStatus` | `ITEM_STATUS` in `packages/shared/src/enums.ts` | `ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE` | planned |
| `FGStatus` | `FG_STATUS` (kept for the frozen `finish_goods` table only) | unchanged | implemented |
| `MovementEntityType` | kept for the frozen `stock_movements.entity_type` column | unchanged | implemented |

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `Item` (`items`) | `id`, `slug`, live `code` | Every column describes the good, not a role. No role flag: a role is the existence of a role row (schema-design §1.4) | BCNF |
| `FinishGoodDetail` | `item_id` | Columns describe the FG role only | BCNF |
| `RawMaterialDetail` | `item_id` | Columns describe the RM role only | BCNF |
| `ItemCategory` | `id`, `slug` | `name` depends on the key | BCNF |
| `ItemStock` | `id`, `(item_id, location_id, stock_condition, period_month)` | `qty` and `qty_before` are atomic counters (allowed denormalization, D08) | BCNF |
| `ItemIssuance` | `id`, `(item_id, channel_id, year, month)` | Lock columns depend on the key | BCNF |

The 1:1 split into role tables follows schema-design §1: each role has its own permission keys and its own read path (forecast reads the FG role, purchase and RM planning read the RM role).

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `Item` | soft delete (`deleted_at`), restore, clean Trash | `items_archive` after 90 days unless an FK references the row; purge the archive after 365 days | New soft-delete table (D11 rules 5–7) |
| `FinishGoodDetail`, `RawMaterialDetail` | hard delete (role removal) | none | A role row has no restore need; FK `Restrict` keeps history safe (IM7) |
| `ItemCategory` | hard delete; P2003 → 409 | none | Same as the old category tables |
| `ItemStock`, `StockMovement` | never delete | none | Posted records |
| `ItemIssuance` | same as `fg_issuances` and `rm_issuances` today <!-- verify in the plan --> | none | Keep current behavior |
| Old tables (K1) | never delete, never write after the cutover (K9) | none | User constraint |

## Data rules

- `items.code` and `items.name` refuse blank text (`~ '[^[:space:]]'`, L131).
- `item_stocks`: CHECK `qty >= 0 OR stock_condition = 'GOOD'`. The ledger allows the negative GOOD case only for integration stock documents (IM11).
- `item_issuances`: CHECK `qty >= 0`.
- The HOLD rule (IM10) and the whole-number rule (IM9) depend on a role row, so the ledger enforces them under the item lock (D13 limit).
- The old CHECKs and the pair trigger stay on the old tables (K1). They see no new writes (K9).

## Backfill

One migration per phase (D01). Each backfill runs on a copy of production first. Each has a migration test on the real tables (L021).

Preconditions (the migration raises an error and applies nothing when one fails):

| ID | Precondition | Source |
|---|---|---|
| BF-P1 | No live FG and live RM share a code unless they are a pair | Q2 |
| BF-P2 | No pair has a nonzero FG and RM balance at the same location, condition, and period, except the 4 keys of Q3 | Q3 |
| BF-P3 | FG `KA-0.4MM` is in Trash, and it has no child row other than `fg_issuances` | Q2 |
| BF-P4 | Every FG and RM row has a non-blank code and name | IM1 |

Mapping:

| Source | Target |
|---|---|
| FG row | `items` (id = FG id, code = FG code) + `finish_good_details` |
| RM row without a pair | `items` (id = RM id, code = barcode) + `raw_material_details` |
| Pair (FG + RM) and `A10M-GOR`, `A10M-HOL` | one `items` row with the FG id; `raw_material_details` with the same id; every RM child row moves from the RM id to the FG id |
| FG `KA-0.4MM` (in Trash) | not migrated; its 28 `fg_issuances` rows stay only in the old table (Q2) |
| Soft-deleted FG or RM (other) | migrated as soft-deleted items; child rows still reference them |
| `FGStatus` | `PENDING` → `ACTIVE`, `FAVOURITE` → `ACTIVE`, others unchanged. RM-only items → `ACTIVE` |
| FG and RM categories | `item_categories` with new ids; a name in both lists becomes one category |
| `fg_stocks`, `rm_stocks` | `item_stocks`; a pair key in both tables takes the FG balance (Q3) |
| `fg_issuances`, `rm_issuances` | `item_issuances` |
| `stock_movements.entity_id` | `stock_movements.item_id`; a paired RM id maps to the FG id |
| 1:1 recipes of a pair | rows stay; the engine ignores a recipe item that equals its own FG item (IM14) |
