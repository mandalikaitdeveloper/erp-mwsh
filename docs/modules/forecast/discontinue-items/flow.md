# Forecast Discontinue on items (S9b) — Flow

The screen flow, the anchor save under the advisory month lock, the Work Order save with its skip codes and
idempotency batch, and the sign-off stay. This file names the new sources.

## Calculation on items

```mermaid
flowchart LR
  fg["DISCONTINUE FG items (BR1)"] --> rec["item recipe lines, counted (BR2)"]
  rec --> eff["effective qty = line qty in stock unit (BR3, lib/planning/recipe-bom.utils.ts)"]
  anc["anchor: FG item, anchor item, qty in stock unit (BR4)"] --> eq["equivalent FG = anchor qty ÷ anchor effective qty (BR5)"]
  eff --> eq
  eq --> need["need per material = equivalent FG × effective qty"]
  need --> loss["loss row (BR6, BR7)"]
  need --> mat["material row Σ over anchors (BR8)"]
  stock["live GOOD item stock, all Warehouses incl. QC"] --> loss
  stock --> mat
  opo["item Open PO (po-qc-items BR17)"] --> loss
  opo --> mat
  price["preferred supplier price → IDR"] --> loss
  mat --> wo["Discontinue item Work Orders (BR9)"]
```

## Sources (all inside the `forecast` top-level feature or `lib`)

| Need | Source | Note |
|---|---|---|
| Recipe lines with units | `production_recipe_lines` read by SQL; conversion by `lib/planning/recipe-bom.utils.ts` | Raw read of another feature's table, reason: the planning read (S3b precedent) |
| Item stock | the S3b live item stock reader in `forecast/rm/internal/` | same feature |
| Open PO | the S4 item Open PO reader in `forecast/rm/internal/rm-open-po.shared.ts` | same feature |
| Price | the item preferred supplier + exchange rate | as old BR7 |
| Notes | the item RM note readers and endpoints (`forecast/rm/note`) | same feature (BR12) |
| Finalized period | `lockFinalizedWorkOrderPeriods` on item `rm_forecasts` (S3b item key) | BR9 |
| Sign-off content | `forecast/internal/sign-off/sign-off-content.shared.ts` DISCONTINUE part on `ITEM_WO_COLUMNS` | BR13 |

## Lock order

Unchanged: the advisory month lock (anchors), then item rows `FOR UPDATE` by id, then the Work Order rows, as the
S3b item Work Order write (`rm-forecast.service.ts:270-333`).
