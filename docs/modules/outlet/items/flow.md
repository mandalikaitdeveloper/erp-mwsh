# Outlet on items (S10) — Flow

The upload preview and execute flow (Redis preview session, file revision, atomic write), the grid build, and the Safety
Stock calculation (weekly totals, sample SD × Z) stay. This file names the new master lookup, the removal order, and the
cross-module edits. Rules: [README](README.md#business-rules).

## Master lookup on items

```mermaid
flowchart LR
  file["JSON month file: outlet_code, product_code, date, qty"] --> codes["distinct product codes (batches of 1000)"]
  codes --> look{"FG item with sku = code?"}
  look -->|"upload: live, any status (BR1, BR2)"| valid["valid row"]
  look -->|"no / RM / in Trash"| invalid["invalid row 'Produk … tidak ditemukan'"]
  look -->|"grid: Trash included (BR3)"| name["product_name or null"]
  look -->|"safety stock: live (BR4)"| ss["name, item status, item category slug, is_others"]
  ss --> filt["filters: status ∈ item statuses (default ACTIVE), category slug, include_others (BR5–BR7)"]
  filt --> calc["unchanged SS calculation"]
```

The upload execute keeps its locks: the Redis preview-session lease, the period lease, and the file mutex
(`apps/api/src/modules/application/outlet/upload/upload.service.ts:207-230`, lease helpers in `upload.shared.ts:173-230`, mutex in `lib/atomic-json-file.ts`). Under them it checks the file revision, repeats the master
lookup, and replaces the file atomically. A difference from the preview stops the save with 409 and leaves the active file
as it was (BR2, `upload.service.ts:167-178`). No new lock is added, and no lock is taken on `items`: an item that goes
to Trash after the check and before the write is the same race as today with `finish_goods`. Its effect is bounded:
the file holds codes only, so the row stays in the file. The grid still shows its name, because the grid lookup
reads items in Trash too (BR3, data.md → Lookup rules). Safety Stock excludes it (BR4). The stored file stays the same
as a save made one moment before the Trash action.

## Removal of the old outlet stock (BR9–BR12)

| Step | Part | Note |
|---|---|---|
| 1 | Contract lock | Change the Safety Stock `status` and `product_status` to the item statuses. Nothing is removed yet. The status type change is breaking for the web Safety Stock files; the web track adapts them (H06) |
| 2 | Backend track | Move the upload, view, and Safety Stock lookups to `items`. Remove `outlet/stock/` and its mount `outletRoute.route("/stock", …)` (`outlet.route.ts:46`) |
| 3 | Web track | Remove the old route `app/(application)/outlet/stock/index.tsx` and the feature `features/outlet/stock/` in the same task that moves the 8 route files from `outlet/item-stock/` to `outlet/stock/` (weak point 5); regenerate `routeTree.gen.ts`; update every `/outlet/item-stock` link (about 30 files); stop every use of `PERMISSIONS.outlet.stockRead` |
| 4 | After both tracks | Remove `packages/shared/src/outlet/stock/` and `PERMISSIONS.outlet.stockRead` when no importer is left (`git grep` shows none), and add the data-only role migration (data.md → Role key migration) in the same commit. The key leaves the roles only when its last route is gone. This order keeps each commit compiling |

## Cross-module edits

The rows below are the edits outside the outlet folders. The full file inventory with every grep hit is the plan's N3
([plan](../../../plans/2026-12-16-item-s10-outlet.md)).

| Caller | Edit | Reason |
|---|---|---|
| `features/inventory/fg/stock/reject/use.reject.ts:11`, `features/inventory/rm/stock/use.stock.ts:10` | drop the invalidation of `OUTLET_STOCK_QUERY_ROOT` | the old outlet stock query no longer exists |
| `features/outlet/components/detail.tsx`, `app/(application)/outlet/$slug/index.tsx` | drop the stock card, its query, its search schema, and the `outlet:stock:read` guard; add "Lihat Stok" | BR11 |
| `components/layout/sidebar.config.ts:590-600` | one entry "Stok Outlet" → `/outlet/stock`, `outlet:item-stock:read` | BR10 |
| `features/warehouse/stock/outlet*`, `features/warehouse/stock/card/components/card-columns.tsx` | links `/outlet/item-stock/*` → `/outlet/stock/*` | BR10 |
| `apps/api/src/test/inventory/fg/stock/reject/reject.routes.test.ts:43`, `test/warehouse/stock/outlet/outlet.routes.test.ts:188` | replace the removed key and the old stock read | BR9, BR12 |
| `apps/web/src/test/lib/list-search.test.ts:4` | use another shared list schema in place of `QueryOutletStockSchema` | BR9 |

The feature folders stay where they are: the outlet item stock feature lives in `features/warehouse/stock/outlet*` and
the API in `warehouse/stock/outlet` (Decision 2026-12-08 item 1). Only the web URL moves.

## Jobs and integrations

No job, queue, or integration path changes. The FG Forecast keeps its own SKU match (S8 BR9). The integration
`outlet-stock` and the stock documents stay on `fg_stocks` until S11.
