# Stock recap per Warehouse and flow — UI

Design rules: `docs/DESIGN.md`. Rules and criteria: [README.md](README.md).
Feature code (existing): `apps/web/src/features/warehouse/stock/`.
Routes (existing): `/warehouse/stock/rm`, `/warehouse/stock/fg`, and `/warehouse/stock/{rm,fg}/$itemId/kartu-stok`.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-stock-recap.md`.

Status of every item in this file: planned. This file holds the requirements of `SA`. `ARC` adds the endpoints; "(ARC)" marks each one.
It shows only what changes in the two stock screens. The rest stays as in the [ui.md of item-stock-live](../item-stock-live/ui.md).
The examples use the fixture of the README.

## Screen flow

```mermaid
flowchart LR
  menu["Sidebar: Stok Raw Material, Stok Finish Goods"] --> daftar["Tab Daftar"]
  menu --> ringkasan["Tab Ringkasan"]
  daftar -->|"Filter: Status"| daftar
  ringkasan -->|"Gudang, Status, Tampilkan baris nol"| ringkasan
  ringkasan -->|"open a row"| detail["Flows of the item"]
  ringkasan -->|"SKU"| card["Kartu Stok, with the Warehouse and the range"]
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/warehouse/stock/rm`, `/warehouse/stock/fg`, tab Daftar (changed) | One more filter: "Status" | `warehouse:item-stock:{rm,fg}:read` | none new | planned |
| The same routes, tab Ringkasan (changed) | A Warehouse, a status, and the flows of a row | `warehouse:item-stock:{rm,fg}:read` | CSV, Print PDF (same key) | planned |
| Kartu Stok (existing) | Opens with the Warehouse and the range of Ringkasan | existing | existing | planned |

## Screen design decisions (frontend-design, 2026-12-30)

| Screen | Decision | Rules |
|---|---|---|
| Ringkasan | It stays a list report, the second tab. No new page and no new menu item | DS-F01, F02; README Q1 |
| "Gudang" | A select in the filter row, not in a dialog, because it changes the meaning of each number | DS-G01, O02; README BR1 |
| "Status" | In Ringkasan a select beside "Gudang". In Daftar one more field of the dialog "Filter", which holds "Lokasi" and "Kondisi" today | DS-G01; README BR7 |
| Flows | They open below the row, in the same columns Masuk and Keluar. So the numbers stand under the numbers that they explain | README BR5 |
| Zero rows | A switch in the filter row, as "Tampilkan stok nol" in Detail Gudang. It shows only with one Warehouse | DS-O02, O03; README BR8 |
| Title of the table | With one Warehouse, it names the Warehouse, so a reader and a print always know what the numbers mean | **SA choice, user can change it** |

User decisions: the filter and the detail (Q1), no daily print (Q2), and the status filter (Q3).

## Elements

### Tab Ringkasan

Task: a reader checks why the stock of an item rose or fell in a month, mostly at the end of a month. Floorplan: list report.

```wireframe
Stok Raw Material @primary
Daftar | Ringkasan
Cari SKU atau nama | Des 2026 - Des 2026 | Gudang: Gudang Manukan | Status: Semua Status | Tampilkan baris nol
Item RM di Gudang Manukan (281) | Muat Ulang @muted | Kolom @muted | CSV | Print PDF
SKU | Nama | Saldo Awal | Masuk | Keluar | Saldo Akhir | Tersedia @table
v FO-GOR | FRAGRANCE OIL GORGEOUS TUBEROSE | 201.750 | 1.021.600 | 295.500 | 927.850 | 927.850
   Dari vendor | | | 1.000.000 | | |
   Bibit kembali dari Gudang Produksi | | | 21.600 | | |
   Dikirim ke Gudang Produksi | | | | 295.500 | |
> FO-HOL | FRAGRANCE OIL HOLY SWEET | 1.020.045 | 132.885 | 45.560 | 1.107.370 | 1.107.370
< 1 2 3 > @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Gudang" | "Semua Gudang", then the STANDARD Warehouses by name | pick → `GET` summary (ARC) | read | AC1, AC2, AC13 |
| "Status" | "Semua Status", "Active", "New Launching", "Discontinue" | pick → `GET` summary (ARC) | read | AC9 |
| "Tampilkan baris nol" | Off at first. Hidden in "Semua Gudang" | switch → `GET` summary (ARC) | read | AC10 |
| Table row | As today, for the chosen Warehouse. "Tersedia" is "–" for a range that ends before this month | – | read | AC1, AC2 |
| Arrow of a row | The flows with a value. A row without a flow has no arrow | open → flows of the item (ARC) | read | AC3, AC4, AC8 |
| Row of a flow | The text of the flow, its Masuk, and its Keluar. An empty side stays empty | – | read | AC3 to AC7, AC14 to AC16 |
| SKU link | SKU | open → Kartu Stok with the Warehouse, GOOD, and the range | read | AC12 |
| "CSV" | The visible columns, then Masuk and Keluar of each flow | → summary report (ARC) | read | AC11 |
| "Print PDF" | The visible columns, without the flows | → summary report (ARC) | read | AC11 |

The rows of the flows have a fixed order: Vendor, QC, Transfer, Produksi, Berita acara, Opname, Pemusnahan, Lainnya.
A flow with several other places has one row per place, by name.

### Tab Daftar

```wireframe
Stok Raw Material @primary
Daftar | Ringkasan
Cari SKU atau nama | Filter 1
Item RM (57) | Muat Ulang @muted | Kolom @muted | CSV | Print PDF
SKU | Nama | Gudang Manukan | Gudang Produksi | Good | Reject | Total | Aksi @table
PB100E-ICO | BOX 100ML ICON EXTRAIT DE PARFUM | 750 | 0 | 750 | 0 | 750
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Filter", dialog | "Lokasi" and "Kondisi" as today, and "Status" with the same four choices | "Terapkan" → `GET` list (ARC) | read | AC9 |
| "CSV", "Print PDF" | As today, for the rows of the filter | → list report (ARC) | read | AC9 |

## Permission matrix

| Action | Reader of materials | Reader of products | Staff with `warehouse:stock:read` only |
|---|---|---|---|
| Ringkasan and Daftar of materials, with the filters and the reports | allow, each Warehouse | deny | deny |
| Ringkasan and Daftar of products, with the filters and the reports | deny | allow, each Warehouse | deny |

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | maxPages | staleTime | Decided |
|---|---|---|---|---|---|
| Daftar and Ringkasan | paged, as today | 25 | – | as today | item-stock BR33 |

## List state in the URL (FD04)

| Key | Values | Default |
|---|---|---|
| `location_slug` (Ringkasan, new) | slug of a STANDARD Warehouse | empty (Semua Gudang) |
| `status` (both tabs, new) | `ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE` | empty (Semua Status) |
| `include_zero` (Ringkasan, new) | `true` | empty (off) |

A change of a filter goes back to page 1. The status stays when the user changes the tab. An opened row is not in the URL.

## Messages

| Situation | Channel | Indonesian text |
|---|---|---|
| Title of the table | above the table | "Item RM di Gudang Manukan (281)", in "Semua Gudang" as today "Item RM (440)" |
| Flows of a row | text | "Dari vendor", "Diambil QC", "Dikembalikan QC", "Dikirim ke {tempat}", "Diterima dari {tempat}", "Bibit kembali dari {tempat}", "Bibit kembali ke {tempat}", "Selisih transfer", "Dipakai produksi", "Hasil produksi", "Berita acara", "Selisih opname", "Dimusnahkan", "Adjust, saldo awal, dan lainnya" |
| Head of the reports | CSV and print | "Ringkasan Stok Raw Material", "Gudang: Gudang Manukan", "Status: Semua Status", "Des 2026" |
| Columns of the flows in the CSV | head row | "Vendor Masuk", "Vendor Keluar", "Transfer Masuk", "Transfer Keluar", and so on for each flow |

## States

| Screen | Empty | Loading | Error |
|---|---|---|---|
| Ringkasan, one Warehouse without a stock or a movement | "Tidak ada stok dan pergerakan di Gudang Manukan pada Des 2026." | table skeleton | as today |
| Ringkasan and Daftar, no result of the filters | "Item tidak ditemukan. Ubah pencarian atau filter." | – | – |
| Flows of a row | – | "Memuat rincian..." | "Rincian tidak dapat dimuat", with "Coba Lagi" |
