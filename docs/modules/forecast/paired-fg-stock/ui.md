# Paired FG stock — UI

> Superseded by [item master](../../inventory/item-master/README.md) (2026-11). The pair, `paired_fg_id`, and the per-FG setting `count_fg_stock_in_rm_planning` are removed. A dual-role item counts once from `item_stocks` ([flow.md#rm-planning](../../inventory/item-master/flow.md#rm-planning), IM13). This document describes the state before the release.

Status: superseded ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md))

The FG setting control is in [FG ui.md → RM pasangan section](../../inventory/fg/ui.md#paired-fg-stock-setting).

## Recommendation and Planning rows

No new column (user answer 2026-11-12). A row with `paired_fg_stock`:

```wireframe
Net Stock
  -25 @danger
  Stok: 890 (RM 0 + FG 890) @muted
```

1. Recommendation: the stock sub-line under Net Stock shows the sum, then **(RM <x> + FG <y>)**.
2. Planning: the "Stok" column shows the sum with the sub-text **RM <x> + FG <y>** under it. The stock sub-line in the Planning Net Stock cell shows the sum only.
3. Print and CSV of both screens show the sum only.
4. `<y>` is the FG contribution in RM units: FG stock × the paired line multiplier (README PS3), not the physical FG count. With multiplier 1 (every pair in the 2026-11-12 data) both are equal.
5. A row without `paired_fg_stock` stays as today.
6. The Work Order dialog stock line uses the text of item 1.
7. Master RM: no stock column and no sub-text. The "Need Purchase" cell uses the sum. No new column.
8. Anchor rows keep their own label. The Recommendation tab "Kertas Tester" has no "Stok FG pasangan" column (user decision 2026-11-12).

The Recommendation list stays paged (no list mode change, FD04).
