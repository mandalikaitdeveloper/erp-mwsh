# Paired FG stock — UI

Status: planned ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md))

The FG setting control is in [FG ui.md → RM pasangan section](../../inventory/fg/ui.md#paired-fg-stock-setting).

## Recommendation and Planning rows

No new column (user answer 2026-11-12). A row with `paired_fg_stock`:

```wireframe
Net Stock
  -25 @danger
  Stok: 890 (RM 0 + FG 890) @muted
```

1. The stock sub-line under Net Stock shows the sum, then **(RM <x> + FG <y>)**.
2. Print and CSV show the sum only.
3. A row without `paired_fg_stock` stays as today.
4. The Work Order dialog stock line uses the same text.
5. Anchor rows keep their own label and the "Stok FG pasangan" column.

The Recommendation list stays paged (no list mode change, FD04).
