# Forecast Discontinue on items (S9b) — Data

Pattern: [ADR 0029](../../../architecture/0029-item-key-on-legacy-tables.md). Same migration as S9a
(`<ts>_prodev_item_key`, [prodev items data](../../prodev/items/data.md)). No table is created, renamed, or dropped.
No row is inserted, updated, or deleted.

## Models

| Prisma model (table) | Kind | Change | Item FK on delete | Status |
|---|---|---|---|---|
| `DiscontinueAnchor` (`discontinue_anchors`) | history | `fg_id` and `anchor_rm_id` nullable; new `item_id`, `item_type`, `anchor_item_id`, `anchor_item_type`; composite FKs `(item_id, item_type)` and `(anchor_item_id, anchor_item_type)` → `items(id, type)` `ON DELETE RESTRICT ON UPDATE RESTRICT`; unique `(item_id, month, year)`; index `anchor_item_id`; CHECKs below | Restrict (both) | implemented |
| `RMWorkOrder` (`rm_work_orders`) | history | New partial unique `rm_work_orders_discontinue_item_period_key` on `(item_id, month, year) WHERE source = 'DISCONTINUE' AND item_id IS NOT NULL`; the `item_source_check` drop is in S9a data | Restrict (S3b) | implemented |
| `DiscontinueWorkOrderBatch`, `RecommendationSignOff`, `RmPlanningNote` | – | none (no item key needed, or the item key exists) | – | unchanged |

CHECKs on `discontinue_anchors` (composite FKs are `MATCH SIMPLE`, so each pair needs a CHECK):
`discontinue_anchors_owner_check` `num_nonnulls(fg_id, item_id) = 1`;
`discontinue_anchors_anchor_owner_check` `(item_id IS NULL) = (anchor_item_id IS NULL)` and
`(fg_id IS NULL) = (anchor_rm_id IS NULL)`; `_item_pair_check` `(item_id IS NULL) = (item_type IS NULL)`;
`_anchor_item_pair_check` `(anchor_item_id IS NULL) = (anchor_item_type IS NULL)`; `item_type IS NULL OR item_type = 'FG'`.
The existing `discontinue_anchors_quantity_check` stays.

## Migration (data-preserving)

In the S9a migration, after its step 4: drop `NOT NULL` on `fg_id` and `anchor_rm_id`; add the columns, FKs, unique,
index, and CHECKs; add the DISCONTINUE item partial unique on `rm_work_orders`. Old rows pass every CHECK. Rehearsal
with a seeded old anchor and an old Discontinue Work Order (counts and values equal). The test
`apps/api/src/test/migration/forecast-discontinue.test.ts:213-219` (the exact list of period keys) changes.

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `rm_anchor_groups`, `rm_anchor_group_items` | no Discontinue reader after S9b | rm-items ID1; dropped in S12 |
| `rm_stocks`, `supplier_materials`, old PO lines | no Discontinue reader after S9b | ID2–ID4 |
| Item permanent delete `HAS_FORECAST_SQL` (`item/item-trash.service.ts:188`) | extended with `discontinue_anchors.item_id` and `.anchor_item_id` | Restrict FK |
| Readers that rely on "an item Work Order is GENERAL" | listed in S9a data → Reference check | the CHECK drop |
| Test deletes of `discontinue_anchors` before `items` (L290) | to check in the plan | Restrict |

## Data rules

- One anchor per FG item and month (unique); one owner per row and per anchor (CHECKs).
- One DISCONTINUE Work Order per item and month (partial unique).
- Every Discontinue reader filters `item_id IS NOT NULL` (ADR 0029).
