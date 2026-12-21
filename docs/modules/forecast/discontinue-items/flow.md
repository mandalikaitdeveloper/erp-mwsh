# Forecast Discontinue on items (S9b) — Flow

The screen flow, the anchor save under the advisory month lock, the Work Order save with its skip codes and
idempotency batch, and the sign-off stay. This file names the new sources and the full lock order.

## Calculation on items

```mermaid
flowchart LR
  fg["DISCONTINUE FG items (BR1)"] --> rec["item recipe lines, counted (BR2)"]
  rec --> eff["effective qty = line qty × (FG size if use_size_calc), in stock unit, exact ratios (BR3)"]
  anc["anchor: FG item, anchor item, qty in stock unit (BR4)"] --> eq["equivalent FG = anchor qty ÷ anchor effective qty (BR5)"]
  eff --> eq
  eq --> need["need per material = equivalent FG × effective qty"]
  need --> loss["loss row (BR6, BR7)"]
  need --> mat["material row Σ over anchors (BR8)"]
  stock["live GOOD item balance: STANDARD, QC_INCOMING, IN_TRANSIT Warehouses, plus HOLD in a QC Warehouse"] --> loss
  stock --> mat
  opo["item Open PO (po-qc-items BR17)"] --> loss
  opo --> mat
  price["preferred item supplier price, item_suppliers.currency → IDR"] --> loss
  mat --> wo["Discontinue item Work Orders (BR9)"]
```

## Sources (all inside the `forecast` top-level feature, `lib`, or `@erp/shared`)

| Need | Source | Note |
|---|---|---|
| Recipe lines with units and `use_size_calc` | `production_recipe_lines` read by SQL (S3b precedent `forecast/recipe/recipe-bom.item.shared.ts:71`) | Raw read of another feature's table, reason: the planning read |
| Unit conversion | `readLevels`, `conversionRatios`, `lineRatio` (`forecast/recipe/recipe-bom.item.shared.ts:82-116`) and `@erp/shared/lib/unit-ratio` | Exact ratios. Not `itemBomProduct` (`lib/planning/recipe-bom.utils.ts:57`): it rounds its first argument, and anchors are fractional |
| Item stock | `loadLiveStockOfItems` (`forecast/internal/forecast.stock.shared.ts:71`) | same feature |
| Open PO | the S4 item Open PO reader `fetchItemOpenPoQuantityMap` (`forecast/rm/internal/rm-open-po.shared.ts:61`) | same feature, item unit |
| Price | the preferred `item_suppliers` row with its `currency`, live supplier only (`supplier.deleted_at IS NULL`), latest valid exchange rate | old BR7 on items |
| Notes | the item RM note readers and endpoints (`forecast/rm/note`) | same feature (BR12) |
| Finalized period | `lockFinalizedItemPeriods` moves from `purchase/po/candidates/candidates.bulk-approve.shared.ts:9` into `forecast/rm/internal/rm-work-order.shared.ts`; `purchase/po/candidates` keeps reaching that file through edge E3 | `forecast` cannot import `purchase` (A02) |
| Sign-off content | `forecast/internal/sign-off/sign-off-content.shared.ts`, DISCONTINUE part on item Work Orders with `wo.item_id IS NOT NULL` | BR13 |

## Lock and gate order (Work Order save)

1. `lockUnits(tx, [{ scope: "DISCONTINUE", month, year }], "SHARED")` — first, because the sign-off takes the unit
   `EXCLUSIVE` first (`forecast/internal/sign-off/sign-off.shared.ts:135`, `sign-off.approver.shared.ts:62`;
   today `material/material.service.ts:297-306`).
2. `lockDiscontinuePeriod` (advisory month lock).
3. `items` `FOR UPDATE` by id.
4. `rm_forecasts` `FOR SHARE` by `item_id` (finalized periods, `lockFinalizedItemPeriods`).
5. `rm_work_orders` with `source = 'DISCONTINUE' AND item_id IS NOT NULL` `FOR UPDATE` by id.
6. `assertUnitStage(tx, units, WRITER_GATE)`, then the writes.

The anchor save keeps its order: the advisory month lock, then the anchor row.
