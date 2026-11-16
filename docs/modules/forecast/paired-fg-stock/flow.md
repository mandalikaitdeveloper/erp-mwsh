# Paired FG stock — flow

> Superseded by [item master](../../inventory/item-master/README.md) (2026-11). The pair, `paired_fg_id`, and the per-FG setting `count_fg_stock_in_rm_planning` are removed. A dual-role item counts once from `item_stocks` ([flow.md#rm-planning](../../inventory/item-master/flow.md#rm-planning), IM13). This document describes the state before the release.

Status: superseded ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md))

## Where the stock is booked

```mermaid
sequenceDiagram
  participant PO as PO (paired RM)
  participant QC as QC incoming
  participant RM as rm_stocks
  participant FG as fg_stocks
  PO->>QC: receipt (RM in QC, "Di QC")
  QC->>RM: lot passes (RM +qty)
  QC->>FG: handover to FG (RM −qty, FG +qty of the paired FG)
  Note over RM,FG: RM stock goes back to 0. The stock is now FG stock.
```

## RM planning read with the setting (README PS1–PS7)

```mermaid
flowchart TD
  A[RM row in Recommendation] --> B{Anchor group item?}
  B -- yes --> AG[Anchor group rules BR7–BR9]
  B -- no --> C{Paired FG live, ACTIVE or FAVOURITE, setting on?}
  C -- no --> R[Today: RM stock only]
  C -- yes --> D[Stock = RM stock + FG stock × paired line multiplier]
  D --> E{Mode}
  E -- FG_BOM --> F[Paired line: gross FG forecast. Other lines of that FG: net]
  E -- RM_ENGINE --> G[Need = stored RM forecast]
  F --> H[Net Stock, Stok + Open PO, recommendation use the sum]
  G --> H
```

Example `KEM-GIF`, setting on, `FG_BOM`:
- Need = `KEM-GIF` FG gross forecast × 1 + Σ `GS15-*` net forecast × 1.
- Stock = 0 (RM) + 890 (FG) × 1 = 890.

## Cross-module read

The forecast reader reads `finish_goods` (setting, status, `deleted_at`) and `fg_stocks` through the existing stock and recipe readers in `forecast/internal/`. It never imports an inventory service (A02).
