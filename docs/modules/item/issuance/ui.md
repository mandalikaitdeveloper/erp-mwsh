# Item issuance — UI

> **Update 2026-12-08 ([stock module refactor plan](../../../plans/2026-12-08-stock-module-refactor.md), BR33, AC47):** the list routes of the FG and RM issuance screens read their URL search with the one lenient parser of every list route. An unknown URL key or a bad value (for example `?page=abc&foo=1`) falls back to its default, the valid keys stay, and the page renders; it no longer shows the route error page. No element, label, or message changes.

Two screen sets with the flow of the current issuance screens (BR10): one for FG items, one for RM items. They are one component set with a type parameter. Labels below name the FG text first, the RM text second. Requirements: [README.md](README.md).

> **Update 2026-11-30 ([ui-revisions](../ui-revisions/ui.md)):** "Catat" is a side panel over the list and the rekap (`?panel=catat&catat_item_id&catat_year&catat_month`); the `/catat` page is gone. The toolbar shows "CSV" (import format) and "Print PDF" (visible columns, no "Pilih Kolom"). "Unduh Template" downloads the server CSV with every eligible SKU. Where this file says otherwise, the ui-revisions file wins.

Task: issuance staff enter, import, lock, and check the monthly quantity per channel of each item, once a month after the period closes; planners read the totals.

## Screen flow

```mermaid
flowchart LR
  S[Sidebar Issuance: Finish Goods / Raw Material] --> P[Tab Per Periode]
  P <-->|tab| R[Tab Rekap Bulanan]
  P -->|Catat, or row: Catat| C[Catat page]
  R -->|Catat, or row: Catat| C
  C -->|Simpan or Batal| P
  P -->|row or Lainnya: Kunci atau Buka Kunci| K[Lock side panel]
  R -->|row or Lainnya: Kunci atau Buka Kunci| K
  P -->|Lainnya: Import| I[Import page]
  R -->|Lainnya: Import| I
  I -->|Kembali ke Daftar| P
  P -->|Ekspor| X[CSV download or print]
  R -->|Ekspor| X
```

Entry: the sidebar group "Issuance" shows "Finish Goods" (`/item/issuance/fg`) with `item:fg-issuance:read` and "Raw Material" (`/item/issuance/rm`) with `item:rm-issuance:read` (BR16). Both open the tab "Per Periode".

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/item/issuance/{fg,rm}` | Tab "Per Periode": quantity per month over a period range | `item:{type}-issuance:read` | Catat (`:write`); Kunci atau Buka Kunci (`:lock`); Import (`:import`); CSV (`:export`); print (`:read`) | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| `/item/issuance/{fg,rm}/rekap` | Tab "Rekap Bulanan": quantity per channel for one month | `item:{type}-issuance:read` | as the tab "Per Periode" | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| `/item/issuance/{fg,rm}/catat` | Catat page: quantities of one item for one period, per channel | `item:{type}-issuance:write` | Simpan (`:write`) | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| `/item/issuance/{fg,rm}/import` | Import page | `item:{type}-issuance:import` | Jalankan Import (`:import`) | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |

## Screen design decisions (frontend-design, 2026-11-27)

| Screen | Decision | Rules |
|---|---|---|
| Lists | Floorplan: list report. h1 "Issuance Finish Goods" / "Issuance Raw Material" with "Catat" beside it (the one primary action, only with `:write`). Under the h1 the tabs "Per Periode" and "Rekap Bulanan" (each a route, user 2026-11-27). Then the filter row, then the table with one toolbar | DS-F01, F02, F06, B01 |
| Lists | Toolbar: count and selected count with a clear control on the left; on the right "Muat Ulang Daftar", "Kolom", "Ekspor" (menu: group "Baris Terpilih" with CSV and Cetak only with a selection; group "Semua Hasil Filter" with CSV and Cetak; "Pilih Kolom"), "Lainnya" (menu: "Import", "Kunci atau Buka Kunci"). Each menu entry hides without its key | DS-B02, B04, `list-and-table.md` → Export |
| Lists | SKU is the first data column, bold, not hideable. Quantities and totals right-aligned; FG quantities as whole numbers, RM quantities with up to 2 decimals (id-ID; live QA QF3). "Kunci" shows the pill "Terkunci" when a record of the row in the shown range is locked; otherwise "—" | DS-G02, G03, W02 |
| Lists | Row actions in one "Pilih aksi" menu (accessible name with the SKU): "Catat" (opens the Catat page with the item and, on the rekap tab, its month; on the tab "Per Periode", the latest closed period), "Kunci atau Buka Kunci" (opens the lock side panel with the item and the same period). No destructive row action | DS-G04, W04 |
| Lists | Paged mode, 25 rows per page, list window of ADR 0013 (BR20). Filter and page state in the URL | BR20, FD04 |
| Catat page | Floorplan: object page, one layout for a new and an existing entry (user 2026-11-27: page, not a side panel, because the channel quantities are line items, DS-F04). Header action "Catat" keeps the term of the current screen; the page finishes with "Simpan" because one save creates and changes records of the key | DS-F04, W01 |
| Catat page | Item: server-search combobox of eligible items (SKU and name); read-only text when the page opens from a row. Periode: month picker up to the latest closed period. A change of item or period with unsaved quantities asks "Buang perubahan?" ("Buang", "Batal"), then loads the stored quantities | DS-O02, O05, BR4 |
| Catat page | Channel table: one row per active channel, plus each inactive channel that has a stored value for the period (read-only, with the note "Nonaktif"). A locked record shows its value read-only with the pill "Terkunci". Qty inputs right-aligned; FG accepts whole numbers, RM up to 2 decimals. A total row under the table (display only) | BR5, BR6, BR7, DS-T02 |
| Catat page | Footer: "Batal" and "Simpan" (success variant). "Simpan" sends only the channels whose value differs from the loaded value; with no difference it shows the inline note "Tidak ada perubahan". After success: toast "Issuance GOR-30 Oktober 2026 disimpan", back to the list it came from, with its filters. Unsaved-changes guard on close and navigation (`useBlocker`, as the FG Builder) | DS-B01, M01, O05 |
| Catat page | A lost answer shows the uncertain outcome with `components/ui/mutation-outcome-notice.tsx`: read-only form, warning Alert "Status penyimpanan belum pasti", primary "Kirim Ulang". The save writes absolute values, so a resend gives the same result | DS-M07 |
| Lock side panel | Side panel (4 fields, one group): Item (preset read-only, or combobox from "Lainnya"), Periode (month picker), Channel (select: "Semua Channel" first, then each channel labeled "<code> — <name>", because the master holds a channel named "Semua Channel" with code ALL; live QA QF1, QF1b), Aksi (select: "Kunci", "Buka Kunci"). The footer primary repeats the chosen action: "Kunci" or "Buka Kunci". Result toast: "4 data dikunci" / "4 data dibuka"; 0 rows: info toast "Tidak ada data issuance untuk pilihan ini." A lost answer keeps the panel open read-only with the warning Alert \"Status penyimpanan belum pasti\" and the primary \"Kirim Ulang\" (same body; review fe F-1, DS-M07). | DS-F04, O02, B01, M01 |
| Import page | Wizard page (stand-alone), as the item import page: "1. Unggah" (Periode, Mode file read from the header, Channel for a single-mode file, "Unduh Template" menu with "Template Satu Channel" and "Template Semua Channel", "Pilih File"), "2. Pratinjau" (row table with the result), "3. Jalankan" (progress and counts). Submit "Jalankan Import" only from Pratinjau The file is picked with the visible `Input` primitive (type file, CSV only). The preview is a `DataTable` that shows 200 rows per step with \"Tampilkan Lebih Banyak\"; picking a new file hides the old preview and blocks \"Jalankan Import\" until the new preview settles (CODE review fe r1 s5). | DS-F05, M05 |
| Messages | Errors say what happened and what to do, without code. The Catat page maps `ISSUANCE_LOCKED` to "Data issuance terkunci dan tidak bisa diubah. Muat ulang untuk melihat kunci terbaru."; other errors show the server message through the shared error mapper | DS-M01, W03 |

## Elements

### Tab "Per Periode" `/item/issuance/{fg,rm}`

```wireframe
Issuance Finish Goods (h1) | Catat @primary
Per Periode | Rekap Bulanan
Cari SKU atau nama | Dari Bulan | Sampai Bulan | Channel (Semua Channel) | Atur Ulang (only while a filter is active)
Item (251) · 3 terpilih [x] | Muat Ulang Daftar | Kolom | Ekspor ▾ | Lainnya ▾ (Import, Kunci atau Buka Kunci)
[ ] SKU (bold, fixed) | Nama | Satuan | Ukuran (FG) | Apr/26 … Okt/26 (right) | Total (right) | Kunci | Diperbarui | ⋯ @table
Paginasi @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Search, Dari Bulan, Sampai Bulan, Channel | – | filter → `GET /api/app/item/issuance/{fg,rm}?search&start_year&start_month&end_year&end_month&channel_code`; channels → `GET /api/app/inventory/issuance/channels` (existing endpoint, called through the item issuance feature's own service and hooks; review fe F-2) | read | AC18 |
| Table row | `sku`, `name`, `unit`, `size` (FG), `period_qtys[].qty` per month, `total_qty`, `locked_at`, `updated_at` | sort → `sortBy` `sku`, `name`, `total_qty`, `updated_at` | read | AC1, AC5 |
| Paginasi | `total`, `page`, `take` | `GET …?page&take` | read | AC28 |
| Catat (header, row menu) | – | → `/item/issuance/{fg,rm}/catat` | write | AC1 |
| Kunci atau Buka Kunci (row menu, Lainnya) | – | → lock side panel | lock | AC10 |
| Import (Lainnya) | – | → `/item/issuance/{fg,rm}/import` | import | AC11 |
| Ekspor: CSV (all or selected) | – | `POST /api/app/item/issuance/{fg,rm}/report/csv` (`scope` ALL or SELECTED) | export | AC17 |
| Ekspor: Cetak (all or selected), Pilih Kolom | chosen columns | `POST /api/app/item/issuance/{fg,rm}/report/print` | read | – |
| Empty states | no data in the range: "Belum ada data issuance" with "Ubah rentang bulan atau catat data baru." and "Catat" (with write); no search result: "Data issuance tidak ditemukan" with "Atur Ulang"; load failed: "Data issuance gagal dimuat" with "Muat Ulang Daftar" | – | read | – |

### Tab "Rekap Bulanan" `/item/issuance/{fg,rm}/rekap`

```wireframe
Issuance Finish Goods (h1) | Catat @primary
Per Periode | Rekap Bulanan
Cari SKU atau nama | Bulan (Okt 2026) | Atur Ulang
Item (120) · 0 terpilih | Muat Ulang Daftar | Kolom | Ekspor ▾ | Lainnya ▾
[ ] SKU (bold, fixed) | Nama | Satuan | ALL | B2B | BAGI_VIAL | … one column per channel (right) | Total (right) | Kunci | ⋯ @table
Paginasi @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Search, Bulan | – | `GET /api/app/item/issuance/{fg,rm}/rekap?year&month&search`; default month: the latest closed period | read | AC18 |
| Table row | `sku`, `name`, `unit`, `channels[].qty` per channel code, `total_qty`, `locked_at` | sort → `sortBy` `sku`, `name`, `total_qty` | read | AC16 |
| Channel columns | channel `code` (header), `name` (tooltip) from the response `channels` | – | read | AC16a |
| Ekspor: CSV | – | `POST /api/app/item/issuance/{fg,rm}/rekap/report/csv`; the default file is the multi import format (BR11) | export | AC17 |
| Ekspor: Cetak, Pilih Kolom | chosen columns | `POST /api/app/item/issuance/{fg,rm}/rekap/report/print` | read | – |
| Row menu, Lainnya, Paginasi | as the tab "Per Periode" | as the tab "Per Periode" | as above | AC28 |
| Empty states | no data for the month: "Belum ada issuance di Oktober 2026" with "Catat"; no search result: "Data issuance tidak ditemukan" with "Atur Ulang"; load failed as above | – | read | – |

### Catat page `/item/issuance/{fg,rm}/catat?item_id&year&month`

```wireframe
Catat Issuance Finish Goods (h1)
Item * [cari SKU atau nama ▾] (from a row: GOR-30 — GORGEOUS TUBEROSE 30ML, read-only)
Periode * [Okt 2026 ▾]
Qty per Channel
  Channel | Qty (right)
  ALL — Semua Channel | [ 0 ]
  B2B — B2B | [ 12 ]
  ONLINE — Online | 7 (Terkunci)
  LAMA — Channel Lama (Nonaktif) | 3 (read-only)
  Total | 22
Batal @muted | Simpan @success
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item combobox | eligible items: `sku`, `name` | `GET /api/app/item/issuance/{fg,rm}/items?search` | write | AC2, AC3, AC4 |
| Periode | – | month picker; the latest closed period is the maximum | write | AC6 |
| Channel table | per channel: `channel_code`, `channel_name`, `is_active`, `qty`, `locked_at` | load → `GET /api/app/item/issuance/{fg,rm}/entry?item_id&year&month` | write | AC1, AC8, AC10 |
| Qty input | `qty` | – | write | AC7 |
| Simpan | – | `PUT /api/app/item/issuance/{fg,rm}` with `item_id`, `year`, `month`, `channels[]` (`channel_code`, `qty`) | write | AC1, AC10, AC26 |
| Field and page errors | server `details` per field; a page error in an Alert | – | – | AC6, AC8, AC10 |

### Lock side panel

```wireframe
Kunci atau Buka Kunci (side panel title)
Item * [GOR-30 — GORGEOUS TUBEROSE 30ML]
Periode * [Okt 2026 ▾]
Channel [Semua Channel ▾]
Aksi * [Kunci ▾]
Batal @muted | Kunci @primary (or Buka Kunci)
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item | `sku`, `name` | preset from the row; from "Lainnya": `GET /api/app/item/issuance/{fg,rm}/items?search` | lock | AC10 |
| Periode, Channel, Aksi | channels from the channel lookup | – | lock | AC10, AC23 |
| Kunci / Buka Kunci | `affected` | `POST /api/app/item/issuance/{fg,rm}/lock` | lock | AC10, AC23 |

`GET …/items` needs `:write`. A user with `:lock` and without `:write` opens the panel only from a row (item preset); "Lainnya" → "Kunci atau Buka Kunci" hides for that user.

### Import page `/item/issuance/{fg,rm}/import`

```wireframe
Import Issuance Finish Goods (h1)
Stepper: 1 Unggah | 2 Pratinjau | 3 Jalankan
Unggah: Periode * [Okt 2026 ▾] | Channel (only for a SKU,QTY file) [ ▾ ] | Unduh Template ▾ | Pilih File
Pratinjau: Baris (right) | SKU | Channel | Qty (right) | Hasil (Ditulis, Dilewati: terkunci, Tanpa perubahan, Eror + pesan) @table
Jalankan: progress bar | Import selesai. 120 ditulis, 2 dilewati karena terkunci, 30 tanpa perubahan, 3 gagal. | Kembali ke Daftar
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Unduh Template | single: `SKU,QTY`; multi: `SKU` plus every active channel code | client file | import | AC11, AC12 |
| Pilih File (with Periode, Channel) | – | `POST /api/app/item/issuance/{fg,rm}/import/preview` (multipart: file, `year`, `month`, `channel_code` for single) | import | AC11–AC14 |
| Preview table | `source_row`, `sku`, `channel_code`, `qty`, `result`, `errors` | after a reload with `import_id` in the URL: `GET /api/app/item/issuance/{fg,rm}/import/preview/:import_id` | import | AC13, AC14, AC15 |
| Jalankan Import | – | `POST /api/app/item/issuance/{fg,rm}/import/execute` (`import_id`) | import | AC11, AC12 |
| Progress and result | `processed`, `written`, `skipped_locked`, `unchanged`, `failed`, `warnings` | `GET /api/app/item/issuance/{fg,rm}/import/status/:import_id` | import | AC15 |

### Sidebar (BR16)

| Element | Data shown | Action | Permission | AC |
|---|---|---|---|---|
| "Finish Goods" (group "Issuance") | – | → `/item/issuance/fg` | `item:fg-issuance:read` | AC25 |
| "Raw Material" (group "Issuance") | – | → `/item/issuance/rm` | `item:rm-issuance:read` | AC25 |
| Current menus renamed | "Finished Good (Lama)", "Raw Material (Lama)"; "Channel" unchanged | → the current routes | current keys | AC25 |

Order in the group: "Finish Goods", "Raw Material", "Finished Good (Lama)", "Raw Material (Lama)", "Channel". The group shows with any of the new read keys, the current read keys, or `inventory:issuance-channel:manage`. The label change of the current menus breaks the exact-title checks in `apps/web/src/test/layout/sidebar.permissions.test.ts:168,226` and the link-name query in `apps/web/src/test/item/ui/sidebar.item-menu.test.tsx:41`; the plan updates them.

### Item screens (delta of BR13)

| Element | Change | Endpoint | AC |
|---|---|---|---|
| Kosongkan Sampah confirm | Text: "Kosongkan Sampah? <n> produk di Sampah dihapus permanen. Produk yang punya data issuance atau riwayat stok tetap di Sampah. Item yang punya resep atau dipakai di resep tetap di Sampah. SKU-nya bisa dipakai lagi." (RM: "bahan baku", and "Bahan baku yang punya data issuance atau riwayat stok tetap di Sampah."); while a filter is active the clause "termasuk yang tidak tampil karena filter" is added (slice 1 DS-B06 behavior). Wording since item stock S7a (T24, `item-messages.ts` `cleanTrashDescription`); the recipe sentence comes from the recipe module (BR26) | `DELETE /api/app/item/{fg,rm}/trash` | AC20 |
| Kosongkan Sampah result | Toast "3 produk dihapus permanen" and, when `skipped` > 0, the line "1 produk tetap di Sampah karena punya data issuance, riwayat stok, atau resep." (RM: "1 bahan baku tetap di Sampah karena punya data issuance, riwayat stok, atau dipakai di resep.") (`use.fg.ts:135`, `use.rm.ts:125`, `lib/clean-trash-message.ts`) | same | AC20 |
| Hapus Permanen error | The 409 `ITEM_HAS_ISSUANCE` message in a toast: "Produk GOR-30 punya data issuance, jadi tidak bisa dihapus permanen." The 409 `ITEM_HAS_STOCK` message of item stock: "Produk GOR-30 punya riwayat stok, jadi tidak bisa dihapus permanen." (`itemHasStockMessage`, [item stock ui.md](../../warehouse/item-stock/ui.md)) | `DELETE /api/app/item/{fg,rm}/:id/permanent` | AC19 |

## Permission matrix

| Action (permission) | FG issuance staff (`item:fg-issuance:*`) | FG issuance viewer (`item:fg-issuance:read`) | RM issuance staff (`item:rm-issuance:*`) | No issuance key |
|---|---|---|---|---|
| FG tabs, print (`item:fg-issuance:read`) | allow | allow | deny | deny |
| FG Catat page, item lookup, save (`item:fg-issuance:write`) | allow | deny | deny | deny |
| FG lock and unlock (`item:fg-issuance:lock`) | allow | deny | deny | deny |
| FG CSV export (`item:fg-issuance:export`) | allow | deny | deny | deny |
| FG import (`item:fg-issuance:import`) | allow | deny | deny | deny |
| RM tabs, print (`item:rm-issuance:read`) | deny | deny | allow | deny |
| RM Catat page, item lookup, save (`item:rm-issuance:write`) | deny | deny | allow | deny |
| RM lock and unlock (`item:rm-issuance:lock`) | deny | deny | allow | deny |
| RM CSV export (`item:rm-issuance:export`) | deny | deny | allow | deny |
| RM import (`item:rm-issuance:import`) | deny | deny | allow | deny |
| Channel list lookup (existing `GET /api/app/inventory/issuance/channels`, any of its keys) | allow | allow | allow | deny |

The channel lookup keeps its current `requireAnyPerm` list and also takes the item issuance `read`, `write`, and `import` keys, so a user who may open the list, the Catat page, or the import page can load the channels (CODE review branch r1 w1 F1).

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` | `staleTime` | Decided |
|---|---|---|---|---|---|
| `/item/issuance/{fg,rm}` | paged, ADR 0013 list window | 25 | – | 30 s | 2026-11-27, user (BR20) |
| `/item/issuance/{fg,rm}/rekap` | paged, ADR 0013 list window | 25 | – | 30 s | 2026-11-27, user (BR20) |
