# Item — Data

New tables only. No existing table or column changes in this slice (BR18).

## Model

```mermaid
erDiagram
  items }o--|| item_categories : "category_id"
  items }o--|| units : "unit_id"
  items }o--o| finish_good_sizes : "size_id (FG only)"
  items_archive
  items {
    uuid id PK
    string sku "unique, 100"
    ItemType type "FG or RM, fixed"
    string name
    int category_id FK
    int unit_id FK
    ItemStatus status
    string description "nullable"
    int size_id "FG only, required for FG"
    GENDER gender "FG only, required for FG"
    decimal min_stock "RM only, nullable"
    boolean is_others "both types, NOT NULL, default false"
    int version "optimistic lock (D12)"
    string updated_by "actor email; SYSTEM_IMPORT for the import job"
    datetime deleted_at "Trash"
  }
  item_categories {
    int id PK
    string slug "unique"
    string name
  }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `Item` (`items`) | One good of one type (BR1, BR5, BR6) | PK `id` (new UUID); unique `sku` (BR2, D13); CHECK `items_type_fields_check` (below); FK `category_id` → `item_categories` (Restrict); FK `unit_id` → `units` (Restrict); FK `size_id` → `finish_good_sizes` (Restrict) | `(type, deleted_at, status, updated_at)`; partial `(type, updated_at) WHERE deleted_at IS NULL` (D11); GIN trigram on `name` and `sku`; `category_id`; `unit_id` | implemented |
| `ItemCategory` (`item_categories`) | One category list for FG and RM items (BR8) | unique `slug` (from the name, as FG categories) | `name` | implemented |
| `ItemArchive` (`items_archive`) | Items archived by retention after 90 days in Trash (BR9, D11) | PK `id`; no unique on `sku`, so the SKU is free again (BR2); no FK | `archived_at` | implemented |

CHECK `items_type_fields_check` (migration SQL, D13; `schema.prisma` does not show it, L261):

- `type = 'FG'`: `size_id IS NOT NULL`, `gender IS NOT NULL`, `min_stock IS NULL`.
- `type = 'RM'`: `gender IS NULL`, `size_id IS NULL`.
- `is_others` is a column of both types: `NOT NULL DEFAULT false`, outside the CHECK (N8 migration).

CHECK `items_min_stock_check`: `min_stock IS NULL OR min_stock >= 0`.

The type cannot change (BR1): the service never writes `type` on update, and a trigger-free guard is enough because no endpoint takes `type` (the type comes from the path).

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `ItemType` | `ITEM_TYPE` in `packages/shared/src/enums.ts` | `FG`, `RM` | implemented |
| `ItemStatus` | `ITEM_STATUS` in `packages/shared/src/enums.ts` | `ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE` | implemented |
| `GENDER` (existing) | `GENDER` (existing) | `WOMEN`, `MEN`, `UNISEX` | implemented |

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `Item` (`items`) | `id`, `sku` | Every column depends on the item only. The type columns are nullable by type, not a repeating group; a split into detail tables saves nothing for two columns per type | BCNF |
| `ItemCategory` (`item_categories`) | `id`, `slug` | `name` depends on the category | BCNF |
| `ItemArchive` (`items_archive`) | `id` | A copy of an `items` row plus `archived_at` | BCNF |

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `finish_goods`, `raw_materials` (`schema.prisma:949`, model `FinishGood`) | not taken | No link in this slice; later slices map by SKU (README T6) |
| `finish_good_categories`, `raw_mat_categories` | not taken | One new list (BR8); the old lists go with FG and RM |
| `units` | kept, FK | The master unit list (README A7) |
| `finish_good_sizes` | kept, FK | The FG size list (README A7) |
| `GENDER` enum | kept | Same values as FG |
| `FGStatus` | not taken | `PENDING` and `FAVOURITE` are not item statuses (BR7) |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `Item` | soft delete (`deleted_at`) + Trash, restore, Clean Trash | Retention job: an item in Trash for 90 days moves to `items_archive`; an archive row older than 365 days is deleted ([flow.md#jobs](flow.md#jobs-and-cross-module-calls)) | User chose Trash (BR9); D11 rules for a new soft-delete table |
| `ItemArchive` | hard delete by retention only | 365 days | D11 |
| `ItemCategory` | no delete path in this slice | – | No category screen (BR8); FK Restrict protects used categories |

## Data rules

- The SKU is stored as entered after trim; equality is exact (README A6). It never changes after create (BR20).
- `name` is at most 255 characters; category and unit names at most 100 (the shared schemas).
- The partial index on live rows and the unique key on `sku` (all rows, Trash included) together give BR2: a trashed item keeps its SKU until Clean Trash or retention removes the row.
- `min_stock` uses `Decimal(18,2)`, as `raw_materials.min_stock`.
- `version` starts at 1 and every edit, status change, Trash, and restore increments it in the same conditional write (D12).

## S1b delta (item issuance)

`item_issuances` references `items` through the composite FK `(item_id, item_type)` → `items(id, type)` with `onDelete: Restrict`, and `items` gets the unique key `(id, type)`. Permanent delete, Clean Trash, and retention keep an item that has issuance (D11 "unreferenced rows"). Implemented by the S1b plan; design in [issuance/data.md](issuance/data.md).
