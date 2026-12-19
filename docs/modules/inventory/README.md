# Inventory (history)

Status: removed (S12b, 2026-12-18; [plan](../../plans/2026-12-18-item-s12b-removal.md)).

> History: every folder below describes the old FG and RM masters. S12b removed their code (API, web, `@erp/shared`, queues, scripts). The legacy tables stay in the database, frozen. Read these docs as history only. They use the old terms ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM) on purpose.

| Folder | Status |
| --- | --- |
| [`fg/`](fg/README.md) | removed (history) |
| [`rm-stock/`](rm-stock/README.md) | removed (history) |
| [`rm-supplier-currency/`](rm-supplier-currency/README.md) | removed (history) |
| [`rm-supplier-limit/`](rm-supplier-limit/README.md) | removed (history) |

Replacements:

- Goods: [`docs/modules/item/`](../item/README.md).
- Stock: [`docs/modules/warehouse/item-stock/`](../warehouse/item-stock/README.md).
- Removal design: [`docs/modules/item/release/`](../item/release/README.md).
