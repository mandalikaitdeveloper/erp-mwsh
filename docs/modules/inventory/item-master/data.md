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
    ITEM ||--o{ ITEM_LEGACY_REF : "old ids"
    ITEM ||--o{ ITEM_STOCK : balances
    ITEM ||--o{ ITEM_ISSUANCE : issues
    ITEM ||--o{ STOCK_MOVEMENT : moves
    FINISH_GOOD_SIZE ||--o{ FINISH_GOOD_DETAIL : sizes
    FINISH_GOOD_DETAIL ||--o| FG_RECIPE : "recipe header"
    FG_RECIPE ||--o{ FG_RECIPE_ITEM : lines
    RAW_MATERIAL_DETAIL ||--o{ FG_RECIPE_ITEM : component
    ITEM ||--o{ PURCHASE_ORDER_ITEM : "bought as"
    ITEM ||--o{ SUPPLIER_MATERIAL : "supplied by"
    PURCHASE_ORDER_ITEM ||--o{ QC_INCOMING_ITEM : "composite (po_item_id, po_id, rm_id)"
    QC_INCOMING_ITEM ||--o{ QC_LOT : "composite (..., rm_id)"
    ITEM {
        uuid id PK "reused FG or RM id"
        string sku "unique, never reused (old FG code / RM barcode)"
        string slug UK
        string name
        enum status "ItemStatus"
        datetime deleted_at
    }
    FINISH_GOOD_DETAIL {
        uuid item_id PK "FK items"
        datetime removed_at "soft role removal"
    }
    RAW_MATERIAL_DETAIL {
        uuid item_id PK "FK items"
        datetime removed_at "soft role removal"
    }
    ITEM_LEGACY_REF {
        string source "FG or RM"
        uuid source_id PK
        string source_slug
        string source_code
        uuid item_id "FK items"
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `Item` (`items`) | One physical good; shared fields | `slug` unique; `sku` unique (Trash included, IM1) | partial active `updated_at`; GIN trigram `name`, `sku`; `category_id`; `unit_id`; `(status, deleted_at)`; `(is_others, deleted_at)` | implemented |
| `FinishGoodDetail` (`finish_good_details`) | FG role: gender, size, description, `removed_at` | PK = FK `item_id` → `items` | `size_id`; `gender`; `removed_at` | implemented |
| `RawMaterialDetail` (`raw_material_details`) | RM role: minimum stock, `removed_at` | PK = FK `item_id` → `items` | `removed_at` | implemented |
| `ItemLegacyRef` (`item_legacy_refs`) | Maps every old FG and RM id, slug, and old FG code or RM barcode to its item (IM18) | PK `source_id`; unique `(source, source_slug)`; FK `item_id` → `items` (Cascade) | `item_id`, `source_slug` | implemented |
| `ItemCatalogTombstone` (`item_catalog_tombstones`) | Integration catalog tombstone that outlives the item (IM22). Typed columns for every filter and keyset field: FG id, `sku` (served as the wire `code`), `slug`, `name`, `deleted_at`. An immutable `Json` snapshot holds the other catalog fields (`packages/shared/src/integration/catalog/fg/fg.schema.ts`) | PK FG id; no FK | `sku`; GIN trigram `sku`, `name` (as the live catalog search); `(deleted_at, slug)` for the incremental keyset; `slug` for the full keyset | implemented |
| `ItemSkuRegistry` (`item_sku_registry`) | Every SKU ever used (IM1): `sku`, `item_id` (no FK, kept after the item is deleted), `created_at` | PK `sku` | `item_id` | implemented |
| `ItemCategory` (`item_categories`) | One category list | `slug` unique | `name` | implemented |
| `ItemStock` (`item_stocks`) | One balance per item, location, condition, period | unique `(item_id, location_id, stock_condition, period_month)`; CHECK (Data rules) | `(period_month, location_id, stock_condition, item_id)`, `(period_month, item_id)`, `location_id` | implemented |
| `ItemIssuance` (`item_issuances`) | Monthly issuance per item and channel | unique `(item_id, channel_id, year, month)`; CHECK `qty >= 0` | `(year, month)`, `(channel_id, year, month)` | implemented |
| `ItemArchive` (`items_archive`) | Retention target: the item row and its role rows as one snapshot | PK `id` | `archived_at` | implemented |
| `StockMovement` (`stock_movements`) | Adds `item_id` FK → `items`; `entity_type`, `entity_id` stay as posted history | — | `(item_id, created_at)`, `(item_id, period_month)` | implemented |
| `StockConditionDocument` (`stock_condition_documents`) | Adds `item_id` FK → `items`; `entity_id` stays as posted history | — | `item_id` | implemented |

## FK graph

Every incoming FK of `finish_goods` and `raw_materials`, with today's `onDelete`, its new target, and its new `onDelete`.
Column names stay (K5). Role rows are never hard-deleted outside clean Trash and retention, so `onDelete` acts only there.

| Child column | Today | New target | New `onDelete` | Kind |
|---|---|---|---|---|
| `finish_good_forecast_params.fg_id`, `raw_material_forecast_params.rm_id` | Cascade | role table | Cascade | configuration, created with the role |
| `fg_safety_stocks.fg_id`, `rm_safety_stocks.rm_id`, `rm_planning_visibilities.rm_id`, `rm_need_overrides.rm_id` | Cascade | role table | Cascade | planning configuration |
| `supplier_materials.raw_material_id` | Cascade | `items` (IM26) | Restrict | supplier price per item; Restrict because a price is history for POs |
| `forecasts.fg_id`, `rm_forecasts.rm_id`, `fg_recipes.fg_id`, `prodev_recommendation_corrections.rm_id` | Cascade | role table | Restrict | history: blocks clean Trash and retention |
| `fg_recipe_items.rm_id`, `rm_work_orders.rm_id`, `rm_work_order_changes.rm_id`, `rm_recommendation_corrections.rm_id`, `rm_planning_notes.rm_id`, `rm_planning_note_revisions.rm_id`, `rm_anchor_group_items.rm_id`, `discontinue_anchors.anchor_rm_id`, `purchase_approval_corrections.anchor_rm_id` | Restrict | `raw_material_details` | Restrict | history |
| `purchase_order_items.rm_id` | Restrict | `items` (IM15: RM, FG, or general item) | Restrict | history; the column name stays (K5) |
| `prodev_projection_members.fg_id`, `prodev_projection_members.reference_fg_id`, `discontinue_anchors.fg_id`, `qc_handover_items.fg_id` | Restrict | `finish_good_details` | Restrict | history |
| `qc_incoming_items (po_item_id, po_id, rm_id)` → `purchase_order_items` | composite | unchanged chain | Restrict | follows `purchase_order_items.rm_id` |
| `qc_lots (incoming_item_id, incoming_id, po_item_id, rm_id)` → `qc_incoming_items` | composite | unchanged chain | Restrict | follows the chain |
| `prodev_forecasts.fg_id`, `prodev_sales_copies.fg_id` → `prodev_projection_members.fg_id` | Cascade | unchanged chain | Cascade | follows the member |
| `fg_stocks`, `rm_stocks`, `fg_issuances`, `rm_issuances` | Cascade | stay on the old tables | unchanged | frozen (K1, K9) |
| `raw_materials.paired_fg_id` | SetNull | stays | unchanged | frozen |

Retarget order, in one migration after the role tables are filled:
1. Create and fill `items`, the role tables, and `item_legacy_refs`.
2. Drop every incoming FK of the table above that targets `finish_goods` or `raw_materials`, and the chain FKs (`qc_lots` → `qc_incoming_items`, `qc_incoming_items` → `purchase_order_items`).
3. Remap the RM id of each merged pair to the FG id in every RM child, chain columns included.
4. Add each FK on its new target with its new `onDelete`, then the chain FKs. FK names and composite columns stay.
5. Validate: every child row joins the row of its new FK target, a role row or `items` (RC7).

Columns with no FK stay without one: `fg_sheet_sync_failures.fg_id`, `raw_material_sheet_sync_failures.raw_material_id` (sync logs).

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `ItemStatus` | `ITEM_STATUS` in `packages/shared/src/enums.ts` | `ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE` | implemented |
| `ItemLegacySource` | internal (not on the wire) | `FG`, `RM` | implemented |
| `FGStatus`, `MovementEntityType` | kept for the frozen columns | unchanged | implemented |

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `Item` | `id`, `slug`, `sku` | Columns describe the good, not a role. No role flag: a role is an active role row (schema-design §1.4) | BCNF |
| `FinishGoodDetail`, `RawMaterialDetail` | `item_id` | Columns describe one role. `removed_at` is the role lifecycle | BCNF |
| `ItemLegacyRef` | `source_id`; `(source, source_slug)` | Immutable mapping, written once by the backfill | BCNF |
| `ItemCategory` | `id`, `slug` | `name` depends on the key | BCNF |
| `ItemStock` | `id`, natural key | `qty`, `qty_before` are atomic counters (D08) | BCNF |
| `ItemIssuance` | `id`, natural key | lock columns depend on the key | BCNF |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `Item` | soft delete, restore, clean Trash | `items_archive` after 90 days when no Restrict reference exists; purge after 365 days | New soft-delete table (D11 rules 5–7) |
| Role rows | soft removal (`removed_at`); hard delete only together with their item in clean Trash and retention, after the configuration children (Cascade) | archived inside the item snapshot | Tombstones for the integration catalog (review r1 F17) |
| `ItemLegacyRef` | deleted with its item (Cascade) | none | An item with posted history keeps Restrict references (movements, condition documents), so its item and refs are never deleted; an item without history needs no old reference |
| `ItemCatalogTombstone` | never delete; the snapshot is immutable (allowed `Json` snapshot, D07) | none | A client may sync from any old watermark (`catalog.schema.ts:59-73` has no age limit) |
| `ItemSkuRegistry` | never delete | none | Reserves a SKU after clean Trash and retention (IM1) |
| `ItemCategory` | hard delete; P2003 → 409 | none | Same as the old category tables |
| `ItemStock`, `StockMovement`, `StockConditionDocument` | never delete | none | Posted records |
| `ItemIssuance` | same delete behavior as `fg_issuances` and `rm_issuances` today <!-- verify in the plan --> | none | Keep current behavior |
| Old tables | never delete, never write (K1, K9) | none | User constraint |

Clean Trash and retention run in one transaction per item: check Restrict references → copy the item, its role rows, and its legacy refs to `items_archive` (retention only) → write an `item_catalog_tombstones` row with the catalog snapshot when the item ever had the FG role → delete the configuration children → delete the role rows → delete the item (legacy refs cascade).

## Data rules

- `items.sku` and `items.name` refuse blank text (`~ '[^[:space:]]'`, L131).
- `item_stocks`: CHECK `qty >= 0 OR stock_condition = 'GOOD'`. Only integration stock documents use the negative case (IM11).
- `item_issuances`: CHECK `qty >= 0`.
- HOLD (IM10), whole numbers (IM9), and role guards (IM7) depend on role rows, so services enforce them after the item lock (D13 limit).
- The old CHECKs and the pair trigger stay on the old tables.

## Backfill

One release (flow.md#release). The backfill is a set of `--create-only` migrations with data SQL, one logical change each (D01), tested on the real tables (L021) and run on a copy of production first.

Preconditions (the migration raises an error and applies nothing when one fails):

| ID | Precondition | Source |
|---|---|---|
| BF-P1 | No FG code equals an RM barcode unless the two rows are a pair, Trash included (IM1). `A10M-GOR` and `A10M-HOL` must be paired in the app (Edit FG → pair RM) before the release; the backfill has no code list (user decision 2026-11-15, after the first dev-copy run stopped here) | Q2 |
| BF-P2 | No longer a stop (user decision 2026-11-15). For every pair key (location, condition, period) where the FG and RM balances are both nonzero: the 5 keys of Q3 (the 4 KTB keys and `A10M-HOL`, Pusat SBY, GOOD, 2026-08) take the FG balance; every other key takes the sum of both sides (`qty` and `qty_before`). The backfill lists each summed key in the run log (`RAISE NOTICE`) | Q3; user decisions 2026-11-15 |
| BF-P3 | For every pair: no issuance key (channel, year, month) where the FG and RM quantities are both nonzero | review r1 F4 |
| BF-P4 | FG `KA-0.4MM` is in Trash. Its child rows are only: `fg_issuances` (stay in the old table), `fg_stocks` rows with `qty = 0` (stay in the old table), its own 1:1 recipe whose only line is the RM with the same code, and its forecast parameter. Any other child row (a nonzero stock, a forecast, a Prodev row, a QC handover, another recipe line) stops the backfill | Q2; user decision 2026-11-15 after the copy-of-production run |
| BF-P5 | Every FG and RM row has a non-blank FG code or RM barcode, and a non-blank name | IM1 |
| BF-P6 | No two rows that become separate items share a slug | review r1 F5 |
| BF-P7 | Every `stock_movements` and `stock_condition_documents` row resolves to an existing FG or RM id, or is listed in the run log with a decision | review r1 F14 |
| BF-P8 | After the mapping: every item with an active FG role has whole quantities in `item_stocks` and `item_issuances`; every `HOLD` balance belongs to an item with an active RM role. No rounding | review r2 F27 |
| BF-P9 | No canonical item slug equals a legacy slug (`item_legacy_refs.source_slug`) of another item | review r2 F5, IM21 |
| BF-P10 | After the mapping: every member of an `OPEN` Prodev projection is FG-only (no active RM role). Legacy adoption did not refuse a paired RM (`prodev/projection/projection.service.ts:367-393`) | review r3 F22, IM12 |
| BF-P11 | After the mapping: no item with an active FG role has a fractional obligation ([flow.md#fractional-obligation](flow.md#fractional-obligation)) | review r3 F30, r4 F30, IM9 |
| BF-P12 | After the suffixing of duplicate category slugs, no final category slug equals another final category slug. The check runs before the insert into `item_categories` and lists every colliding pair. Example: slug `x` appears twice and becomes `x-2`, while another category already uses `x-2`. | CODE review r1 F1, D13 |

Merge matrix for a pair (FG row F, RM row R; the item keeps F's id):

| Field | Value |
|---|---|
| `id`, `slug`, `sku` (= F's code), `name`, `category`, `unit`, `is_others` | from F (the pair rules already force one unit and `is_others = false`) |
| `status` | from F, mapped (`PENDING`, `FAVOURITE` → `ACTIVE`) |
| `deleted_at` | null when F or R is live; else the later of the two |
| `finish_good_details` | from F; `removed_at` = F's `deleted_at` when only R is live |
| `raw_material_details` | from R; `removed_at` = R's `deleted_at` when only F is live |
| `item_legacy_refs` | one row for F, one row for R (R's slug and barcode stay resolvable) |
| `item_sku_registry` | one row per FG code and per RM barcode (a pair shares one SKU); the registry rows of RM barcodes of merged pairs point to the item; FG `KA-0.4MM` keeps its row with its old FG id |
| `item_catalog_tombstones` | FG `KA-0.4MM`: one row with its catalog snapshot from `finish_goods` |

Other mappings:

| Source | Target |
|---|---|
| FG row (not a pair) | `items` (sku = FG code) + `finish_good_details` + a legacy row |
| RM row (not a pair) | `items` (sku = RM barcode) + `raw_material_details` + a legacy row; status `ACTIVE` |
| FG `KA-0.4MM` | not migrated; its 28 `fg_issuances` rows and its zero `fg_stocks` rows stay in the old tables only. After the tombstone snapshot, the backfill deletes its 1:1 recipe (`fg_recipes`, `fg_recipe_items`) and its `finish_good_forecast_params` row, which would break the retargeted FKs, and lists them with `RAISE NOTICE` (user decision 2026-11-15). RM `KA-0.4MM` keeps the SKU in `item_sku_registry`; the FG gets only a catalog tombstone. A stock document for `KA-0.4MM` resolves to the RM-only item and answers 422 (IM23: it never had the FG role) |
| Soft-deleted FG or RM | migrated as soft-deleted items |
| Categories | `item_categories` with new ids; a name in both lists becomes one category |
| `fg_stocks`, `rm_stocks` | `item_stocks`. One side only → copy it. Both sides nonzero at one key → the FG row for the 5 Q3 keys (`qty` and `qty_before`), the sum of both sides for any other key (BF-P2). One side zero → the nonzero side |
| `fg_issuances`, `rm_issuances` | `item_issuances`. Both sides at one key → the nonzero side (BF-P3); `locked_at`, `locked_by` from the locked side, or the later lock when both are locked |
| `stock_movements`, `stock_condition_documents` | `item_id` from `item_legacy_refs`; `entity_type`, `entity_id` stay |

## Reconciliation

Let E = the excluded rows: FG `KA-0.4MM` and its 28 issuance rows, and the RM rows of the 5 Q3 keys.

| ID | Formula |
|---|---|
| RC1 | count(`items`) = count(FG) + count(RM) − count(pairs) − 1 (`KA-0.4MM`) |
| RC2 | count(`items` with `deleted_at IS NULL` joined to `finish_good_details` with `removed_at IS NULL`) = count(FG with `deleted_at IS NULL`); the same for RM with `raw_material_details` and live RM (`KA-0.4MM` is in Trash, so it is not in the live FG count) |
| RC3 | Σ `item_stocks.qty` per location, condition, period = Σ FG + Σ RM − Σ RM rows of the 5 Q3 keys (summed keys keep both sides, so they need no correction) |
| RC4 | Σ `item_issuances.qty` per channel and month = Σ FG + Σ RM − Σ `KA-0.4MM` issuance |
| RC5 | count(`item_legacy_refs`) = count(FG) + count(RM) − 1 |
| RC6 | `stock_movements` and `stock_condition_documents` with a null `item_id` = the rows listed under BF-P7 |
| RC7 | every child FK row points to an existing row of its new target (role table or `items`, as the FK graph lists); the QC chain rows match their PO item |
| RC8 | the old tables keep their row counts (K1) |
