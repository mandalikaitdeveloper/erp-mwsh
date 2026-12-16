# Outlet on items (S10) — UI

Delta on the existing outlet screens. Rules: [README](README.md#business-rules). The Sales and BARDAT upload wizard, the
Sales and BARDAT grids, the Safety Stock tables and KPI, the outlet item stock screens (S7f, S7g), the list modes, and the
URL state stay. Only the rows below change.

## Screen flow

```mermaid
flowchart LR
    SB["Sidebar 'Outlet and Sales'"] -->|"Stok Outlet"| ST["/outlet/stock (item outlet stock, tabs Daftar, Transfer, Impor Penjualan)"]
    SB -->|"Safety Stock Sales"| SS["/outlet/sales/safety-stock"]
    SB -->|"Upload Sales / Upload BARDAT"| UP["/outlet/sales/upload, /outlet/bardat/upload"]
    SB -->|"Sales Outlet / BARDAT"| GR["/outlet/sales, /outlet/bardat"]
    OL["/outlet (list)"] -->|"row"| OD["/outlet/$slug (detail)"]
    OD -->|"Lihat Stok"| ST
    ST -->|"row, Kartu Stok"| CARD["/outlet/stock/$itemId"]
    ST -->|"Buat Transfer"| TN["/outlet/stock/transfer/new"]
    ST -->|"Impor Penjualan"| SI["/outlet/stock/sales-import/new"]
```

Entry points: outlet stock staff → "Stok Outlet"; sales staff and planners → "Sales" group; outlet master staff →
`/outlet`. The old FG screen "Stok Outlet" and every `/outlet/item-stock/*` URL leave (BR9, BR10).

## Screen design decisions

| Screen | Task | Floorplan | Create/edit pattern | Primary action | Decision |
|---|---|---|---|---|---|
| Sidebar "Outlet and Sales" | Open the outlet stock | – | – | – | One entry "Stok Outlet" at `/outlet/stock` with `outlet:item-stock:read`. The entry "Stok Item Outlet" and the old FG entry leave (BR10, AC14) |
| `/outlet/stock/*` (8 routes) | Read and move outlet item stock | list report and object pages (unchanged, S7f/S7g) | unchanged | unchanged | Same screens at the new path: `/outlet/stock`, `/$itemId`, `/condition/$slug`, `/transfer/new`, `/transfer/$slug`, `/transfer/$slug/edit`, `/sales-import/new`, `/sales-import/$slug`. Each route keeps its guard, its components, and its API calls (list, options, report, adjust, condition, reverse, card, transfer, sales import under `/api/app/warehouse/stock/outlet`, `apps/web/src/features/warehouse/stock/outlet/outlet.service.ts:25-26`; S7f/S7g rows of `docs/modules/warehouse/item-stock/ui.md`). Every internal link uses the new path (41 files, README weak point 5). The old FG route file `outlet/stock/index.tsx` and `features/outlet/stock/` leave first in the same task. No redirect: `/outlet/item-stock/*` shows the not-found page (BR10, AC13) |
| `/outlet/$slug` | Read the outlet master data | object page (unchanged) | – | – | The FG stock card leaves. Header action "Lihat Stok" (outline, secondary) opens `/outlet/stock?outlet=<slug>`; shown with `outlet:item-stock:read` and only for an outlet that is not in Trash (`headerSource.isTrashed`, mapped from the outlet `deleted_at` in `features/outlet/components/detail-header.ts`; an outlet in Trash holds no item stock, `outlet.service.ts:238-258`). The page guard changes from any of `outlet:read`, `outlet:stock:read` to `outlet:read` only; the stock query and its search schema leave the route; "Kembali ke Daftar" always opens `/outlet` (BR11, AC15) |
| `/outlet/sales/safety-stock` scope panel | Choose the Safety Stock scope | worklist (unchanged) | – | – | Status select lists the item statuses with the item labels "Active", "New Launching", "Discontinue" (`ITEM_STATUS_LABEL`); default ACTIVE. Category combobox lists the item categories through `useItemCategories(search)`: the typed text goes to the lookup `search`, and each answer holds at most 100 categories (`use-item-categories.ts`, the same lookup as the FG Forecast filter). The Others switch stays (BR5–BR7, AC7, AC9, AC10) |
| `/outlet/sales/safety-stock` tables | Read Safety Stock rows | worklist (unchanged) | – | – | The status pill shows the item status with the item list colors: ACTIVE success, NEW_LAUNCHING primary, DISCONTINUE destructive (muted row). Rows group ACTIVE, NEW_LAUNCHING, DISCONTINUE (BR5) |
| Safety Stock saved selection | Restore the last scope | – | – | – | The browser storage key changes from `outlet.sales-safety-stock.prefs.v1` to `.v2`; a v1 value is not read (BR8, AC11) |
| Upload preview (Sales, BARDAT) | Check the rows | wizard (unchanged) | – | unchanged | No layout change. The invalid reason text "Produk '<code>' tidak ditemukan" stays; it now means no FG item with that SKU (BR1, AC1–AC3) |
| Sales and BARDAT grids | Read the month | list report (unchanged) | – | – | No layout change. The product name comes from the FG item (BR3, AC5) |

## Elements (changed rows only)

| Element | Data shown or sent | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Sidebar entry "Stok Outlet" | link `/outlet/stock` | – | `outlet:item-stock:read` | AC14 |
| Outlet stock routes | unchanged S7f/S7g data | unchanged `warehouse/stock/outlet` endpoints | `outlet:item-stock:*` (unchanged) | AC13 |
| Detail header action "Lihat Stok" | outlet `slug`, `isTrashed` (from `deleted_at`) | navigate `/outlet/stock?outlet=<slug>` (list: `GET /api/app/warehouse/stock/outlet?outlet=<slug>`) | `outlet:item-stock:read` | AC15 |
| Detail page | outlet master fields (unchanged) | `GET /api/app/outlet/:slug` | `outlet:read` | AC15 |
| Safety Stock status select | `status[]` of `ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE` | `GET /api/app/outlet/sales/safety-stock` (and `/summary`) query `status` | `outlet:sales:read` | AC7, AC8 |
| Safety Stock category combobox | item category `slug`, `name` | `GET /api/app/item/category` (global lookup, no key; existing `useItemCategories`); query `category_slug` | `outlet:sales:read` | AC9 |
| Safety Stock Others switch | `include_others` | same query | `outlet:sales:read` | AC10 |
| Safety Stock row status pill | `product_status` (item status) | same response | `outlet:sales:read` | AC7 |
| Upload invalid row | `product_code`, reasons | `POST /api/app/outlet/{sales,bardat}/upload/preview` and `/execute` (unchanged) | `outlet:sales:upload`, `outlet:bardat:upload` | AC1–AC3 |
| Grid product name | `product_name` (nullable) | `GET /api/app/outlet/{sales,bardat}/grid` (unchanged) | `outlet:sales:read`, `outlet:bardat:read` | AC5 |

## Permission matrix

| Action | `outlet:read` | `outlet:item-stock:read` | `outlet:sales:read` | `outlet:sales:upload` / `outlet:bardat:upload` | none |
|---|---|---|---|---|---|
| Open `/outlet/$slug` | allow | deny | deny | deny | deny |
| See "Lihat Stok" on the detail page | deny (needs both keys) | deny (needs `outlet:read` for the page) | deny | deny | deny |
| See "Lihat Stok" with `outlet:read` + `outlet:item-stock:read` | allow | allow | deny | deny | deny |
| Open `/outlet/stock` and its sub-routes (reads) | deny | allow | deny | deny | deny |
| Open Safety Stock, change scope | deny | deny | allow | deny | deny |
| Preview and save an upload | deny | deny | deny | allow | deny |

The write keys of the outlet item stock (`outlet:item-stock:write`, `:return`, `:transfer`, `:sales-import`) keep their S7f/S7g
rows. The key `outlet:stock:read` no longer exists (BR12).

## States (changed)

- Safety Stock with no FG item for any code of the month: the existing empty state of the table shows, and the KPI
  "produk dikecualikan" counts every code (BR4, weak point 2).
- Grid row of a code without an FG item: the name cell shows "—" (existing null rendering, BR3).
- `/outlet/item-stock/*`: the app not-found page (AC13).
- Detail page of an outlet in Trash: no "Lihat Stok" action.
