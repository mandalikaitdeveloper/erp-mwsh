# Item stock live balance — UI

Design rules: `docs/DESIGN.md`. Requirements: [README.md](README.md). Parent screens: [item stock ui.md](../item-stock/ui.md). Feature code: `apps/web/src/features/warehouse/stock/` (planned; was `.../item-stock/`). Routes: `apps/web/src/app/(application)/warehouse/stock/` (planned; was `.../item-stock/`). Changed on 2026-12-08 by the stock module refactor ([plan](../../../plans/2026-12-08-stock-module-refactor.md)): read `/warehouse/item-stock/` in a route of this file as `/warehouse/stock/`. QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-item-stock-live.md`, planned.

This file is the delta of this change. Every item is `planned` (plan: [2026-12-01-item-stock-live](../../../plans/2026-12-01-item-stock-live.md), approved 2026-12-01). A screen or text that this file does not name keeps the parent `ui.md`. `feature-design` part B copies the final state into the parent `ui.md` in the records task.

Written by SA on 2026-12-01 (`feature-design` step 6 part A). The design choices below come from the user's answers (README → Clarifications, Session 2026-12-01, design).

## Screen flow

Entry: the menu group "Gudang", entries "Stok Finish Goods" and "Stok Raw Material" (README BR20). Each needs the read key of its type. Warehouse staff enter by the tab "Stok" of Detail Gudang.

```mermaid
flowchart LR
  menu["Menu Gudang: Stok Finish Goods"] --> fg["/warehouse/item-stock/fg Daftar"]
  fg -->|"tab Ringkasan"| sum["Ringkasan (laporan mutasi)"]
  fg -->|"Filter"| flt{{"Dialog Filter"}}
  fg -->|"klik SKU"| card["/warehouse/item-stock/fg/$itemId/kartu-stok"]
  fg -->|"Pilih aksi, Adjust Stok"| adj{{"Panel Adjust"}}
  card -->|"Kembali ke Stok Finish Goods"| fg
  wh["/warehouse/$slug tab Stok"] -->|"klik SKU (punya key read item)"| card
```

The RM screen is the same flow with "Stok Raw Material" and the direct row button "Adjust". The FG reject (S7b) and the import "Saldo Awal" (S7d) keep their parent flow.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/warehouse/item-stock/fg`, `/warehouse/item-stock/rm` (tabs Daftar, Ringkasan) | The live stock of all Warehouses, and the stock movement report of a month range | `warehouse:item-stock:{fg,rm}:read` | CSV, Print PDF (read); Adjust (`…:write`); SKU link → Kartu Stok (read) | planned (changes the S7a screens) |
| `/warehouse/item-stock/fg/$itemId/kartu-stok`, `/warehouse/item-stock/rm/$itemId/kartu-stok` | Kartu Stok: the movements of one item at one Warehouse and one condition, with the running balance | `warehouse:item-stock:{fg,rm}:read`, every Warehouse, like Daftar (README BR18) | none (read only) | planned (new) |
| `/warehouse/$slug` (existing), tab "Stok" | The live stock of one Warehouse, both item types | `warehouse:stock:read` | SKU link → Kartu Stok, only with the read key of the item type | planned (changes S7a) |
| Sidebar group "Gudang" | Menu entries "Stok Finish Goods" and "Stok Raw Material" | the read key of each type | – | planned (renames S7a entries) |

Side panel: Adjust (S7a, changed). Dialog: Filter (S7a, unchanged).

## Screen design decisions (frontend-design, 2026-12-01)

These decisions come before the Elements tables (L326). They follow `docs/DESIGN.md`, `frontend-design` → `references/list-and-table.md`, and the user's answers.

| Screen | Decision | Rules |
|---|---|---|
| Item stock screens | Floorplan: list report, unchanged. The `h1` and the menu entry become "Stok Finish Goods" and "Stok Raw Material". The tabs stay "Daftar" and "Ringkasan" | DS-F01, F02; README BR20 |
| Filter row, Daftar | One row, as the item list (`item-filter-row.tsx:12-31`): `flex flex-wrap items-center gap-2`. The search box is an `InputGroup` with the search icon, the placeholder "Cari SKU atau nama", and a clear button; it takes the full width on a phone and at most `max-w-md` from `sm` up. Then the "Filter" button with the count badge. No month picker. Every control stays inside the card at 390 px and at 1280 px | DS-G01, L388; README BR5, BR21 |
| Filter row, Ringkasan | The same search box. Then one `MonthRangePicker` with a fixed width (about `w-56`), as the old summary uses it (`inventory/fg/stock/components/stock-summary.tsx:45`). The two "Dari" and "Sampai" pickers go away. The range defaults to the current month. The range picker shows its own field error | DS-G01, L388; README BR7, BR21 |
| Daftar table | Columns unchanged, except: the "Total" cell loses the line "Belum SO bulan ini · Saldo terakhir …". The SKU cell becomes a link (bold, the identifier, not hideable) to the Kartu Stok of the item. The row actions stay as S7a built them: one direct "Adjust Stok" button per row with the write key (FG and RM). S7b adds "Reject Stok" and then a "Pilih aksi" menu (DS-G04) | DS-G02, G04, list-and-table → Row actions ("keep its identifier link"); README BR5, BR16 |
| Ringkasan table | One row per item. Columns: SKU (bold, link to the Kartu Stok), Nama, "Saldo Awal", "Masuk", "Keluar", "Saldo Akhir", "Tersedia". No month columns. Numbers align right; FG whole, RM up to two decimals | DS-G02, G03, T02; README BR7, BR15 |
| Kartu Stok | Floorplan: list report on its own page (user, design Q1). The `h1` is "Kartu Stok", with the item SKU and name under it, and a link "Kembali ke Stok Finish Goods" (RM: "Kembali ke Stok Raw Material"). The route uses the item id: a SKU can hold any character except a leading formula character (`packages/shared/src/item/item.schema.ts:31-36`), so it is not a safe path segment | DS-F01, F02; README BR16 |
| Kartu Stok filter row | Three controls, no "Filter" dialog: "Gudang" (select), "Kondisi" (select: always GOOD, REJECT, HOLD; user, 2026-12-01), and the month range (`MonthRangePicker`, fixed width). They apply at once and live in the URL. "Gudang" lists the live Warehouses that hold a balance row of the item, by name. It opens with the first of them with a balance above 0, else the first. Kondisi opens with GOOD (ASSUMPTION A3). An item with no balance row shows the empty state "Item ini belum punya stok di gudang mana pun." and no table | list-and-table → Filter row; README BR16, BR17, A3, A4 |
| Kartu Stok summary | One line above the table: "Saldo awal <n> · Masuk <n> · Keluar <n> · Saldo akhir <n>" for the chosen range. It stays the same on every page. Saldo awal + Masuk − Keluar = Saldo akhir | README BR7, BR16 |
| Kartu Stok table | Columns: "Waktu" (date and time, Asia/Jakarta), "Jenis" (Masuk, Keluar, Koreksi), "Keterangan" (the movement reason), "Oleh" (the actor), "Masuk", "Keluar", "Saldo" (running balance). Oldest first. Paged, 25 per page, list window of ADR 0013 (user, round 3). No selection column, no row action, no toolbar export (A4). Toolbar: the title with the count and the reload | DS-G02, G03; README BR16, BR17 |
| Adjust side panel | The field "Bulan" and the past-month warning go away. Five fields remain: Item (read only), Lokasi, Mode, Qty, Alasan. The movement time is the posting time (README BR4) | DS-F04; README BR4 |
| Detail Gudang tab "Stok" | The month picker goes away; the search and the switch "Tampilkan stok nol" stay. The table gets the shared table toolbar above its headings: title with the count, reload, and column settings, no export (CODE review fe r1, S10-F1; `list-and-table.md` → Table toolbar and title). The SKU is a link to the Kartu Stok of that item with this Warehouse chosen, only for a user with `warehouse:item-stock:{fg,rm}:read` of the item type. Without that key the SKU is plain text (hide what the user can never use) | DS-O03; README BR5, user design Q3 |
| Sidebar | The group "Gudang" shows "Stok Finish Goods" and "Stok Raw Material" in place of "Stok FG Item" and "Stok RM Item". The old entries "Stok FG", "Summary Stok FG", "Stok RM", "Summary Stok RM" stay; their removal is a later change (README → Non-goals) | README BR20 |

## Fiori references (frontend-design, user at the start bundle)

The ERP screen rules come from SAP Fiori for Web v1.154, rewritten for this stack in `frontend-design` (L390). Each screen
follows these sections. The ERP keeps Poppins, its palette, and shadcn/ui (`frontend-design` → What stays ERP).

| Screen | Fiori behavior | Reference |
|---|---|---|
| Daftar, Ringkasan | List report: one `h1`, tabs as views, a filter row (search first, then "Filter"), one table toolbar for counts, column settings, and export; identifier first and bold; numbers right | `frontend-design/references/floorplans.md` (List report); `references/list-and-table.md` (Filter row, Search, Views and tabs, Table toolbar and title, Columns, Export) |
| Filter row | Search live with a debounce and a placeholder; the period is a range picker of fixed width; the reset shows only while a filter is active; no control leaves the card | `references/list-and-table.md` (Filter row, Search); L388 |
| Row navigation | The identifier (SKU) is the link to the object view (Kartu Stok); row controls stay apart from row navigation; actions the user cannot use are hidden | `references/list-and-table.md` (Row actions and navigation) |
| Kartu Stok | List report of one object's movements: header with the object identity and a back link, filters that apply at once, a summary line, a paged table, no primary action | `references/floorplans.md` (List report); `references/list-and-table.md` (Filter row, Empty and loading states) |
| Adjust panel | Side panel for 8 fields or fewer, one primary action in the footer, labels above fields, "Buang perubahan?" on a changed close, uncertain outcome after a lost answer | `references/object-and-form.md` (side-panel test, validation); `references/actions-and-messages.md` (Action placement, Emphasis, Which message goes where; DS-M07) |
| Empty, loading, error | Each empty case has its own text; a skeleton in the waiting region only; an `Alert` with "Coba Lagi" for a failed load | `references/list-and-table.md` (Empty and loading states); `references/actions-and-messages.md` (Which message goes where, Busy and loading) |
| Wording | Standard Indonesian labels and message patterns | `references/ux-writing.md` (DS-W01–W05) |

## Elements

### Item stock screens, tab Daftar

Floorplan: list report.

```wireframe
Stok Finish Goods @primary | Riwayat Reject @muted
Daftar | Ringkasan
Cari SKU atau nama | Filter 2
Item FG (374) | Muat Ulang @muted | Kolom @muted | CSV | Print PDF
SKU (link) | Nama | gfg-sby | gfg-cbb | Good | Reject | Total | Aksi @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `item_id`, `sku`, `name`, per Warehouse (`locations[]`, `balances[]` with `good_qty`, `hold_qty`, `reject_qty`, `total_qty`), `good_qty`, `hold_qty`, `reject_qty`, `total_qty` (live; no `period_month`, no `last_balance`) | list → `GET /api/app/warehouse/item-stock/{fg,rm}?search&location_slug&stock_condition&page&take&sortBy&sortOrder` | `warehouse:item-stock:{fg,rm}:read` | AC6 |
| SKU link | `sku` | → `/warehouse/item-stock/{fg,rm}/$itemId/kartu-stok` | read | AC19 |
| Search | – | filter → the same `GET` | read | AC6, AC24 |
| "Filter" button, dialog | Lokasi, Kondisi (unchanged) | → the same `GET` | read | AC24 |
| "CSV", "Print PDF" | the visible columns, all filtered rows, live balance | → the report endpoints of the parent (no month in the body) | read | AC16 |
| Row actions | unchanged (parent) | Adjust panel | `…:write` | AC1 |

### Tab Ringkasan

Floorplan: the same list report, second tab.

```wireframe
Stok Finish Goods @primary
Daftar | Ringkasan
Cari SKU atau nama | Des 2026 - Des 2026
Item FG (374) | Muat Ulang @muted | Kolom @muted | CSV | Print PDF
SKU (link) | Nama | Saldo Awal | Masuk | Keluar | Saldo Akhir | Tersedia @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `item_id`, `sku`, `name`, `opening_qty`, `in_qty`, `out_qty`, `closing_qty`, `available_qty` | list → `GET /api/app/warehouse/item-stock/{fg,rm}/summary?search&period_month&period_month_to&page&take&sortBy&sortOrder` | read | AC8, AC9, AC10, AC11, AC14, AC18 |
| SKU link | `sku` | → Kartu Stok | read | AC19 |
| Search, month range | – | filter → the same `GET` | read | AC8, AC24 |
| "CSV", "Print PDF" | the visible columns, all filtered rows, the range | → the summary report endpoints of the parent | read | AC16 |

The data names are fixed in [api.md](api.md).

### Kartu Stok `/warehouse/item-stock/{fg,rm}/$itemId/kartu-stok`

Floorplan: list report on its own page.

```wireframe
Kartu Stok @primary | Kembali ke Stok Finish Goods @muted
GOR-30 · GORGEOUS 30ML @muted
Gudang: gfg-sby | Kondisi: GOOD | Nov 2026 - Des 2026
Saldo awal 10 · Masuk 6 · Keluar 4 · Saldo akhir 12
Mutasi (2) | Muat Ulang @muted
Waktu | Jenis | Keterangan | Oleh | Masuk | Keluar | Saldo @table
< 1 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | `sku`, `name` of the item | load → `GET /api/app/warehouse/item-stock/{fg,rm}/:itemId/card?location_slug&stock_condition&period_month&period_month_to&page&take` | `warehouse:item-stock:{fg,rm}:read` | AC19 |
| "Gudang" select | `locations[]`, `location`: the live Warehouses with a balance row of the item, and the chosen one | pick → the same `GET` | read | AC22 |
| "Kondisi" select | GOOD, REJECT, HOLD (always) | pick → the same `GET` | read | AC19 |
| Month range | at most 12 months | pick → the same `GET`; over 12 months shows the field error | read | AC21 |
| Summary line | `summary` (`opening_qty`, `in_qty`, `out_qty`, `closing_qty`) of the range | – | read | AC19, AC20 |
| Table row | `created_at`, `movement_type`, `reason`, `actor`, `in_qty`, `out_qty`, `balance_qty` | – | read | AC19, AC21 |
| Pager | `page`, `take` | → the same `GET` | read | AC21 |
| "Kembali ke Stok …" | – | → `/warehouse/item-stock/{fg,rm}` | read | – |

The endpoint and the data names are fixed in [api.md](api.md).

### Detail Gudang, tab "Stok" `/warehouse/$slug`

Floorplan: object page tab (existing), read only.

```wireframe
Gudang Surabaya FG @primary
Stok | Transfer Stok | Stock Opname | Jaringan Pasokan | Informasi
Item FG | Item RM
Cari kode atau nama | Tampilkan stok nol
SKU (link) | Nama | Good | Reject | Total @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `item_id`, `sku`, `name`, `good_qty`, `hold_qty` (when held), `reject_qty`, `total_qty` (live) | list → `GET /api/app/warehouse/:slug/item-stock?item_type&search&include_zero&page&take&sortBy&sortOrder` | `warehouse:stock:read` | AC7 |
| SKU link | `sku` | → Kartu Stok with `location_slug` of this Warehouse | `warehouse:item-stock:{fg,rm}:read`; plain text without it | AC7, AC19 |
| Search, switch | – | filter → the same `GET` | same | AC7 |

### Adjust side panel (changed)

```wireframe
Adjust Stok FG @primary
Item: GOR-30, GORGEOUS 30ML
Lokasi
Mode IN, OUT | Qty
Alasan
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lokasi, Mode, Qty, Alasan | unchanged (parent) | – | write | AC1, AC3 |
| "Simpan" | `item_id`, `location_slug`, `mode`, `qty`, `reason`, `idempotency_key` (no `period_month`) | save → `POST /api/app/warehouse/item-stock/{fg,rm}/adjust` | `…:fg:write`, `…:rm:write` | AC1, AC4, AC5, AC15 |

The texts of the parent "Adjust panel texts" stay, except the row "Past month chosen", which goes away.

### Sidebar group "Gudang"

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Stok Finish Goods" | – | → `/warehouse/item-stock/fg` | `warehouse:item-stock:fg:read` | AC23 |
| "Stok Raw Material" | – | → `/warehouse/item-stock/rm` | `warehouse:item-stock:rm:read` | AC23 |

## Permission matrix

The roles of the parent `ui.md` → Permission matrix. Only the new or changed actions are listed.

| Action (permission) | Pembaca FG (`fg:read`) | Penyesuai FG (`fg:read`, `fg:write`) | Pembaca RM (`rm:read`) | Penyesuai RM (`rm:read`, `rm:write`) | Staf gudang (`warehouse:stock:read`) | Staf gudang + Pembaca FG |
|---|---|---|---|---|---|---|
| Menu "Stok Finish Goods" and its page (`fg:read`) | allow | allow | deny | deny | deny | allow |
| Menu "Stok Raw Material" and its page (`rm:read`) | deny | deny | allow | allow | deny | deny |
| Kartu Stok of an FG item (`fg:read`, every Warehouse) | allow | allow | deny | deny | deny | allow |
| Kartu Stok of an RM item (`rm:read`, every Warehouse) | deny | deny | allow | allow | deny | deny |
| SKU link in the tab "Stok", FG item (`warehouse:stock:read` and `fg:read`) | deny | deny | deny | deny | deny | allow |
| Adjust without a month (`…:write`) | deny | allow (FG) | deny | allow (RM) | deny | deny |

A user holds the keys of several columns at once; each action checks its own key. The Kartu Stok has no Warehouse scope, like Daftar and Ringkasan (README BR18). Only the tab "Stok" keeps the Warehouse scope of ADR 0008.

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` | `staleTime` | Decided |
|---|---|---|---|---|---|
| Daftar | paged (unchanged) | 25 | – | as today | 2026-11-30, user |
| Ringkasan | paged (unchanged) | 25 | – | as today | 2026-11-30, user |
| Kartu Stok | paged, list window of ADR 0013 | 25 | – | the query client default | 2026-12-01, user (round 3) |

## List state in the URL (FD04)

| Screen | URL param | Control | Default |
|---|---|---|---|
| Daftar | `period_month` | removed | – |
| Ringkasan | `period_month`, `period_month_to` | month range | the current month for both |
| Kartu Stok | `location_slug` | "Gudang" | the first Warehouse of the item with a balance above 0, else the first with a balance row |
| Kartu Stok | `stock_condition` | "Kondisi" | `GOOD` |
| Kartu Stok | `period_month`, `period_month_to` | month range | the current month for both |
| Kartu Stok | `page`, `take` | pager | 1, 25 |
| Tab "Stok" | `period_month` | removed | – |

An invalid value falls back to its default. An old link with `period_month` on Daftar or the tab "Stok" ignores it.

## States

| Screen | Loading | Empty | Error | No permission |
|---|---|---|---|---|
| Daftar, Ringkasan | as the parent | as the parent | as the parent | as the parent |
| Kartu Stok | `TableSkeleton` in the table region; the summary line shows a skeleton | No balance row at any Warehouse: "Item ini belum punya stok di gudang mana pun." No movement in the range: "Belum ada mutasi pada rentang ini." The summary line still shows Saldo awal and Saldo akhir. An unknown or trashed item: 404 page "Item tidak ditemukan." with the link back | `Alert` "Kartu stok gagal dimuat. Coba lagi." with "Coba Lagi" | route guard without the read key; a Warehouse without a balance row of the item answers 404 and the page shows "Gudang tidak ditemukan." with the Warehouse choice |
| Tab "Stok" | as today | "Belum ada stok di gudang ini." and the search text (the old text "pada periode ini" no longer fits) | as today | as today |

## Messages

| Case | Channel | Text |
|---|---|---|
| Range over 12 months (Ringkasan, Kartu Stok) | field of the range picker | "Rentang bulan maksimal 12 bulan." (unchanged text) |
| Kartu Stok load failed | `Alert` | "Kartu stok gagal dimuat. Coba lagi." |
| Kartu Stok empty range | table empty state | "Belum ada mutasi pada rentang ini." |
