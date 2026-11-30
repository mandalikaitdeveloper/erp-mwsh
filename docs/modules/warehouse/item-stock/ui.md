# Item stock — UI

Design rules: `docs/DESIGN.md`. Requirements: [README.md](README.md). Feature code (planned): `apps/web/src/features/warehouse/item-stock/`. Routes (planned): `apps/web/src/app/(application)/warehouse/item-stock/`. QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-item-stock.md`, planned.

Status of every item: planned (plan: TBD, `feature-plan`). A row is marked S7a or S7b (README → Slices). S7-0 has no screen. S7c (transfer, opname, carry) keeps its own screens and adds none here.

The old screens `/inventory/fg/stock`, `/inventory/rm/stock`, and their summary pages stay unchanged (README BR30). Item stock adds new screens beside them. The old names return in the last slice (README A7).

Dependency (orchestrator note, 2026-11-30): S7a uses components of the branch `feature/item-ui-revisions` that are not merged into `staging` yet: the filter dialog, `ListReportToolbar` (reload, column settings, "CSV", "Print PDF", "Lainnya"), and the quantity side panel. S7a waits for that merge or reuses the existing components. The endpoint paths below are proposals; `ARC` fixes them in `api.md`.

## Screen flow

Entry: the menu group "Gudang", entries "Stok FG Item" and "Stok RM Item" (S7a). Each needs the read key of its type. The RM screen is the same flow as the FG screen, without reject. The Detail Gudang tab "Stok" is an entry for warehouse staff.

```mermaid
flowchart LR
  menu["Menu Gudang: Stok FG Item"] --> fg["/warehouse/item-stock/fg Daftar"]
  fg -->|"tab Ringkasan"| sum["Ringkasan"]
  fg -->|"Filter"| flt{{"Dialog Filter"}}
  fg -->|"CSV, Print PDF"| rep["File atau jendela cetak"]
  fg -->|"Pilih aksi, Adjust Stok"| adj{{"Panel Adjust"}}
  fg -->|"Pilih aksi, Reject Stok"| rej{{"Panel Reject"}}
  rej -->|"Simpan"| doc["Dokumen reject"]
  fg -->|"Riwayat Reject"| hist["Riwayat Reject"]
  hist -->|"baris"| doc
  doc -->|"Balik Dokumen"| conf{{"Konfirmasi balik"}}
  fg -->|"Belum dipetakan"| item["/item/fg"]
```

```mermaid
flowchart LR
  wh["/warehouse/$slug tab Stok"] -->|"tab Item FG, Item RM"| wh
  wh -->|"Bulan, cari"| wh
```

Roles: warehouse staff enter by the second flow. Inventory users enter by the first. Editors of items enter the item screens (`/item/fg`, `/item/rm`) to fill "Kode Lama".

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/warehouse/item-stock/fg` (tab Daftar, Ringkasan) | FG item stock, per Warehouse and outlet | `warehouse:item-stock:fg:read` | CSV, Print PDF (read); Adjust Stok (`…:fg:write`); Reject Stok (`…:fg:reject`); Riwayat Reject (read and reject) | planned (S7a, actions S7b) |
| `/warehouse/item-stock/rm` (tab Daftar, Ringkasan) | RM item stock, per Warehouse | `warehouse:item-stock:rm:read` | CSV, Print PDF (read); Adjust (`…:rm:write`) | planned (S7a, action S7b) |
| `/warehouse/item-stock/fg/reject` | Riwayat Reject, list of reject documents | `warehouse:item-stock:fg:read` and `…:fg:reject` | open a document (same keys) | planned (S7b) |
| `/warehouse/item-stock/fg/reject/$slug` | One reject document | `warehouse:item-stock:fg:read` and `…:fg:reject` | download attachment (same keys); Balik Dokumen (`…:fg:reverse-reject`) | planned (S7b) |
| `/warehouse/$slug` (existing), tab "Stok" | Stock of one Warehouse, both item types | `warehouse:stock:read` | none (read only) | planned (S7a) |
| `/item/fg`, `/item/rm` (existing) | FG Builder, RM side panel, list column and filter, import and export: the field "Kode Lama" | `item:fg:read`, `item:rm:read` | fill "Kode Lama" (`item:fg:write`, `item:rm:write`) | planned (S7a) |

Side panels (no own route): Adjust (S7b) and Reject (S7b). Dialogs: Filter (S7a), the confirmation of Balik Dokumen (S7b).

## Screen design decisions (frontend-design, 2026-11-30)

These decisions follow `docs/DESIGN.md` → Screen Patterns, the item screens of slice 1 and `feature/item-ui-revisions`, and the user's design answers (README → Clarifications). They come before the Elements tables (L326).

| Screen | Decision | Rules |
|---|---|---|
| Item stock screens | Floorplan: list report. One `h1` ("Stok FG Item", "Stok RM Item"). Two tabs, "Daftar" and "Ringkasan", in the URL (`tab`). No create action, so no primary action in the header. The FG screen has one outline button "Riwayat Reject" at the right of the title, only for a user with the read and reject keys | DS-F01, F02, B01, G01; README BR33, BR37 |
| Filter row (Daftar) | Search (live, debounced, placeholder "Cari SKU atau nama"), the month picker ("Bulan ini"), and one "Filter" button with a count badge. The month is the view period, not a filter, so it stays in the row. The dialog holds Lokasi, Kondisi, and Pemetaan. "Terapkan" writes every value to the URL at once and resets the page to 1; "Reset Semua" clears them; "Batal" closes. This is the ERP decision of the user for filter dialogs (2026-11-30, `feature/item-ui-revisions`), and the old stock list already has this dialog. The reset action shows only while a filter is active | DS-G01 (ERP note), O01 |
| Table toolbar (Daftar) | One toolbar above the headings. Left: title with count ("Item FG (374)"). Right, in order: reload, column settings, "CSV", "Print PDF". The two report buttons are direct `outline` buttons (user, design Q3). No selection column and no "Aksi" menu: no bulk action exists, and a report always covers all filtered rows. The page has no "Lainnya" menu | DS-B02, B04; README BR36 |
| Columns (Daftar) | Selection column: none. First data column: SKU, bold, never hidden (DS-G02). Below the SKU, one row state: the pill "Belum dipetakan" when the item has no old code. Then Nama. Then one column per location that has stock on the page (Warehouse name or outlet code), then the group "Kondisi" (GOOD, HOLD, REJECT), then "Total" with the marker "Belum SO bulan ini" and the last balance. The action column is last. Numbers align right. FG quantities are whole numbers. RM quantities keep two decimals. An empty cell shows "—". A negative balance shows in the destructive color with the pill "Minus" (the old screen's English "oversold" becomes Indonesian) | DS-G02, G03, T02; README BR1, BR7, BR28 |
| Stock cells | Each cell is the sum of the old records of the item at that location, condition, and month (BR28). HOLD shows on both screens: an FG item can hold HOLD in its RM record at a QC Warehouse (BR2). The old FG screen hid HOLD, because an old FG never held it | README BR2, BR28 |
| Unmapped item row | The row shows, no action menu, the stock cells "—", and the pill "Belum dipetakan" as a link to the item list (`/item/{fg,rm}?search=<SKU>`) when the user has the item read key. The pill stays plain text without that key. No disabled control and no tooltip is needed: the pill states the cause | DS-O03; README BR35 |
| Row actions (S7b) | FG: one `DropdownMenu` "Pilih aksi" with "Adjust Stok" first and "Reject Stok" second, because the row has two actions (DS-G04). RM: one direct button "Adjust", because the row has one action. A menu item or button the user lacks the key for is hidden. A row without an old code has no menu | DS-G04, O03 |
| Ringkasan (tab) | The old summary: one row per item, one column per month of the range, month picker as a range. Cells show "Fisik", "Tersedia", Good, and Reject (Hold for items that hold it), as the old summary does. Same search. No filter dialog, no "CSV", no "Print PDF" (README AC55) | DS-F02; README BR36 |
| Empty states (Daftar and Ringkasan) | Four cases, own text each (DS-G06). None exists: "Belum ada item FG." with the hint "Tambah item di menu Finish Goods." Search or filter returned nothing: "Tidak ada item yang cocok. Ubah pencarian atau filter." Pemetaan "Belum dipetakan" returned nothing: "Semua item sudah dipetakan." Load failed: `Alert` "Stok gagal dimuat. Coba lagi." with "Coba Lagi". The first load shows `TableSkeleton` in the table region only | DS-G06, M04 |
| Adjust side panel (S7b) | Side panel (`Sheet`, right), one column, six fields (DS-F04 passes: 8 fields or fewer, one group, no line items). The quantity side panel pattern of `feature/item-ui-revisions`: the first focus goes to "Qty", Enter saves. Footer: "Batal", "Simpan" (`success`, the one primary). The panel shows the balance of the record that the posting uses (README AC32). A past month shows a warning `Alert`. With changed data, a close asks "Buang perubahan?" with "Buang" and "Batal" (DS-O05). A lost answer shows the uncertain outcome (DS-M07) | DS-F04, B01, B02, O04, O05, M07; README BR14, BR29 |
| Reject side panel (S7b) | Side panel, one column, eight fields (the old reject dialog has the same eight, DS-F04 passes at 8). Footer "Batal", "Simpan" (`success`). After a save: a toast, then the document page opens (the old screen opened its detail dialog) | DS-F04, M01; README BR15, BR37 |
| Riwayat Reject (S7b) | Floorplan: list report, built like the Gudang list. Title "Riwayat Reject", a link back to "Stok FG Item". Search (live), paged (ADR 0013 window). Identifier first (No. Dokumen, bold, a link to the document page). No create action here (the reject form opens from the stock screen) | DS-F01, F02, G01, G02 |
| Dokumen reject (S7b) | Floorplan: object page, display only (the document is never edited). Header: the document number and the status pill. Header action at the right: "Balik Dokumen" (`outline`, only for a document that can be reversed, and only with the reverse key). The key-fact group shows five pairs: Item, Lokasi, Tanggal Kejadian, Jumlah Reject, Dibuat Oleh. Sections: Rincian (Alasan, Catatan, Waktu Catat), Perubahan Saldo Kondisi, Dokumen Terkait, Lampiran. "Balik Dokumen" opens `ConfirmDialog` with a required reason field. It is a decision, so a dialog is right (DS-F04 limits dialogs for forms, not for decisions) | DS-F03, B03, O06, M03 |
| Detail Gudang tab "Stok" (S7a) | Unchanged floorplan: object page tab, read only, no primary action. The item type tabs are always "Item FG" and "Item RM" (the Warehouse type no longer limits items, README BR27, BR32). HOLD shows when the item type has it. The month picker, search, and the switch "Tampilkan stok nol" stay | DS-F03; README BR33 |
| FG Builder, RM side panel, item list (S7a) | One new field "Kode Lama" in the step Identitas after the SKU, and in the RM panel after the SKU. Empty on create. A helper text: "Kode FG atau barcode RM lama. Kosong berarti item belum punya stok." After the item has stock history the field is read-only with the helper text "Kode lama tidak bisa diubah karena item sudah punya histori stok." The review step shows it. The item list has an optional column "Kode Lama" (empty "—"), and the item CSV and print carry it as a column. The import template has the optional column KODE LAMA | DS-O01, O03; README BR34 |
| Messages | Success: a toast. A field problem: at the field ("Kode Lama", "Qty", "Alasan"). A business refusal with no field of its own (an OUT above the balance) sits at the "Qty" field. A page status: `Alert`. A decision: `ConfirmDialog` | DS-M01, M02 |

## Elements

### Item stock screens, tab Daftar: `/warehouse/item-stock/fg` and `/warehouse/item-stock/rm` (S7a)

Floorplan: list report.

```wireframe
Stok FG Item @primary | Riwayat Reject @muted
Daftar | Ringkasan
Cari SKU atau nama | Bulan ini | Filter 2
Item FG (374) | Muat Ulang @muted | Kolom @muted | CSV | Print PDF
SKU | Nama | gfg-sby | gfg-cbb | Kondisi | Total | Aksi @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `sku`, `name`, per location `qty`, `good_qty`, `hold_qty`, `reject_qty`, `total`, `last_balance`, `mapped` | list → `GET /api/app/warehouse/item-stock/{fg,rm}?search&period_month&location_slug&stock_condition&mapping&page&take&sortBy&sortOrder` | `warehouse:item-stock:{fg,rm}:read` | AC1, AC8, AC27, AC30, AC47 |
| Pill "Belum dipetakan" | `mapped = false` | open → `/item/{fg,rm}?search=<SKU>` | `item:{fg,rm}:read` for the link | AC47 |
| Search, month | – | filter → the same `GET` | read | AC1, AC8 |
| "Filter" button, dialog | Lokasi, Kondisi, Pemetaan (Semua, Dipetakan, Belum dipetakan) | "Terapkan", "Reset Semua", "Batal" → the same `GET`; the lookup of locations → `GET /api/app/warehouse/item-stock/{fg,rm}/locations` | read | AC48 |
| "CSV" | the visible columns, all filtered rows | download → `POST /api/app/warehouse/item-stock/{fg,rm}/report/csv` | read | AC49, AC51, AC52, AC53, AC54 |
| "Print PDF" | the visible columns, all filtered rows | print window → `POST /api/app/warehouse/item-stock/{fg,rm}/report/print` | read | AC50, AC53, AC54 |
| Riwayat Reject (FG only) | – | → `/warehouse/item-stock/fg/reject` | `…:fg:read` and `…:fg:reject` | AC56 |
| "Pilih aksi" (FG row, S7b) | – | "Adjust Stok" → Adjust panel, "Reject Stok" → Reject panel | `…:fg:write`, `…:fg:reject` | AC16, AC17 |
| "Adjust" (RM row, S7b) | – | → Adjust panel | `…:rm:write` | AC16 |

### Tab Ringkasan (S7a)

Floorplan: the same list report, second tab.

```wireframe
Stok FG Item @primary
Daftar | Ringkasan
Cari SKU atau nama | Jan 2026 - Nov 2026
Item FG (374) | Muat Ulang @muted | Kolom @muted
SKU | Nama | Okt 2026 | Nov 2026 @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `sku`, `name`, per month `total_qty`, `available_qty`, `good_qty`, `reject_qty` (`hold_qty` for an item that holds it) | list → `GET /api/app/warehouse/item-stock/{fg,rm}/summary?search&period_month&period_month_to&page&take` | read | AC55 |
| Month range | – | filter → the same `GET` | read | AC55 |
| (no report buttons) | – | – | – | AC55 |

### Filter dialog (S7a)

```wireframe
Filter @primary
Lokasi
Kondisi
Pemetaan
Reset Semua @muted | Batal @muted | Terapkan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lokasi | Warehouses (outlets for FG) | pick → draft | read | AC48 |
| Kondisi | GOOD, HOLD, REJECT | pick → draft | read | AC48 |
| Pemetaan | Semua, Dipetakan, Belum dipetakan | pick → draft | read | AC47, AC48 |
| Terapkan | – | writes the URL and loads → `GET …` | read | AC48 |

### Adjust side panel (S7b)

Floorplan: object create in a side panel (quantity pattern).

```wireframe
Adjust Stok FG @primary
Item: GOR-30, GORGEOUS 30ML
Lokasi | Bulan
Mode IN, OUT | Qty
Alasan
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item | `sku`, `name` (read only, from the row) | – | write | AC4 |
| Lokasi | live STANDARD Warehouses, outlets for FG, no QC Warehouse | pick; combobox with search | write | AC16 |
| Bulan | the last 7 months | pick; a past month shows a warning | write | AC16 |
| Mode | IN, OUT | pick | write | AC5, AC6 |
| Qty | FG whole number, RM two decimals | enter; Enter saves | write | AC3, AC5, AC32 |
| Alasan | text, required | enter | write | AC4 |
| Saldo record | `record_balance`, and the item total with both records when the item has two records at the location | shows after Lokasi and Bulan → `GET /api/app/warehouse/item-stock/{fg,rm}/balance?item_id&location_slug&period_month` | write | AC31, AC32 |
| "Simpan" | `item_id`, `location_slug`, `period_month`, `mode`, `qty`, `reason`, `idempotency_key` | save → `POST /api/app/warehouse/item-stock/{fg,rm}/adjust` | `…:fg:write`, `…:rm:write` | AC4, AC5, AC9, AC10, AC24, AC29 |
| Close (Batal, Esc, outside, navigation) | – | "Buang perubahan?" when changed | write | AC16 |

### Reject side panel (S7b)

```wireframe
Reject Stok FG @primary
Item: GOR-30, GORGEOUS 30ML
Jenis lokasi | Lokasi
Tanggal kejadian | Qty
Alasan | Catatan
Lampiran
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Fields | `item_id` (read only), `location_type` (Warehouse, outlet), `location_slug`, `occurred_on`, `qty`, `reason`, `notes`, attachment | enter | `warehouse:item-stock:fg:reject` | AC17 |
| "Simpan" | the fields and `idempotency_key` | save → `POST /api/app/warehouse/item-stock/fg/reject`; then the attachment → `POST /api/app/warehouse/item-stock/fg/reject/:slug/attachments` | `…:fg:reject` | AC17, AC57 |

### Riwayat Reject `/warehouse/item-stock/fg/reject` (S7b)

Floorplan: list report.

```wireframe
Riwayat Reject @primary | Kembali ke Stok FG Item @muted
Cari nomor dokumen, SKU, atau nama
Dokumen reject (n) | Muat Ulang @muted
No. Dokumen | Item | Lokasi | Qty | Status | Tanggal @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `document_number`, `sku`, `name`, location `name` and `type`, `qty`, `status` (pill "Terposting" or "Dibalik"), `occurred_on` | open → `/warehouse/item-stock/fg/reject/$slug` | `…:fg:read` and `…:fg:reject` | AC56 |
| Search | – | filter → `GET /api/app/warehouse/item-stock/fg/reject?search&page&take` | same keys | AC56 |

### Dokumen reject `/warehouse/item-stock/fg/reject/$slug` (S7b)

Floorplan: object page, display mode.

```wireframe
RJ-0001 Terposting | Balik Dokumen @muted
Item | Lokasi | Tanggal Kejadian | Jumlah Reject | Dibuat Oleh
Rincian: Alasan, Catatan, Waktu Catat
Perubahan Saldo Kondisi: GOOD 10 ke 6, REJECT 0 ke 4
Dokumen Terkait
Lampiran (n)
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header and key facts | `document_number`, `status`, item `sku` and `name`, location, `occurred_on`, `qty`, `created_by` | open → `GET /api/app/warehouse/item-stock/fg/reject/:slug` | `…:fg:read` and `…:fg:reject` | AC57 |
| Perubahan Saldo Kondisi | `balances.good.before`, `.after`, `balances.reject.before`, `.after` | – | same | AC57 |
| Dokumen Terkait | `reversal_of`, `reversed_by` (document number, link) | open → the other document | same | AC58 |
| Lampiran | title or file name, size | download → `GET /api/app/warehouse/item-stock/fg/reject/:slug/attachments/:attachment_slug/download` | same | AC57 |
| "Balik Dokumen" | – | opens the confirmation (hidden when the document is reversed, is a reversal, or the user lacks the key) | `…:fg:reverse-reject` | AC58 |
| Confirmation | `reason` (required), `expected_version`, `idempotency_key` | "Balik Dokumen" → `POST /api/app/warehouse/item-stock/fg/reject/:slug/reverse`; "Batal" | `…:fg:reverse-reject` | AC58 |

### Detail Gudang, tab "Stok" `/warehouse/$slug` (S7a)

Floorplan: object page tab (existing), read only.

```wireframe
Gudang Surabaya FG @primary
Stok | Transfer Stok | Stock Opname | Jaringan Pasokan | Informasi
Item FG | Item RM
Bulan ini | Cari kode atau nama | Tampilkan stok nol
Good 120 | Hold 0 | Reject 4
SKU | Nama | Good | Hold | Reject | Total @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tabs "Item FG", "Item RM" | – | switch → the same `GET` with `item_type` | `warehouse:stock:read` | AC36 |
| Table row | `sku`, `name`, `good_qty`, `hold_qty`, `reject_qty`, `total_qty` (the sum of the old records) | list → `GET /api/app/warehouse/:slug/stock?item_type&search&period_month&include_zero&page&take` (existing path, new source) | `warehouse:stock:read` | AC1, AC22, AC25, AC36 |
| Month, search, switch | – | filter → the same `GET` | same | AC36 |

### Item screens: the field "Kode Lama" (S7a)

Floorplan: unchanged (FG Builder wizard in a side panel, RM side panel, list report, import page). Only the touched elements show.

```wireframe
FG Builder: Identitas @primary
SKU | Nama
Kode Lama
Satuan | Kategori
Batal @muted | Lanjut @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Kode Lama" field (FG Builder step Identitas, RM panel) | `old_code`; empty on create; read only with a hint after stock history | enter → existing item create and edit endpoints, new field | `item:fg:write`, `item:rm:write` | AC42, AC43, AC44, AC45 |
| Review step (FG Builder) | `old_code` | – | write | AC42 |
| Item list column "Kode Lama" | `old_code`, "—" when empty | – | `item:{fg,rm}:read` | AC42 |
| Item CSV export, print, and import template | column KODE LAMA, optional on import | download or upload → existing item report and import endpoints | read, write | AC46 |

## Permission matrix

Role × action. Every cell is `allow` or `deny`. Roles come from README → Actors and permissions; each role lists the keys it holds (a write, reject, or reverse key depends on the read key: `permission-dependencies.ts:57-68`; the reject pages need the read key and the reject key together, as the old routes do, `reject.route.ts:39-41`). A system position passes every check and is not listed.

| Action (permission) | Pembaca FG (`fg:read`) | Penyesuai FG (`fg:read`, `fg:write`) | Pencatat reject (`fg:read`, `fg:reject`) | Pembalik reject (`fg:read`, `fg:reject`, `fg:reverse-reject`) | Pembaca RM (`rm:read`) | Penyesuai RM (`rm:read`, `rm:write`) | Staf gudang (`warehouse:stock:read`) | Editor item (`item:*:write`) |
|---|---|---|---|---|---|---|---|---|
| See "Stok FG Item", Daftar and Ringkasan (`fg:read`) | allow | allow | allow | allow | deny | deny | deny | deny |
| "CSV", "Print PDF" on FG (`fg:read`) | allow | allow | allow | allow | deny | deny | deny | deny |
| "Adjust Stok" on FG (`fg:write`) | deny | allow | deny | deny | deny | deny | deny | deny |
| "Reject Stok" on FG (`fg:reject`) | deny | deny | allow | allow | deny | deny | deny | deny |
| "Riwayat Reject" button, list, and document page (`fg:read` and `fg:reject`) | deny | deny | allow | allow | deny | deny | deny | deny |
| Download an attachment (`fg:read` and `fg:reject`) | deny | deny | allow | allow | deny | deny | deny | deny |
| "Balik Dokumen" (`fg:reverse-reject`) | deny | deny | deny | allow | deny | deny | deny | deny |
| See "Stok RM Item", Daftar and Ringkasan (`rm:read`) | deny | deny | deny | deny | allow | allow | deny | deny |
| "CSV", "Print PDF" on RM (`rm:read`) | deny | deny | deny | deny | allow | allow | deny | deny |
| "Adjust" on RM (`rm:write`) | deny | deny | deny | deny | deny | allow | deny | deny |
| Tab "Stok" of Detail Gudang (`warehouse:stock:read`, inside the Warehouse scope of ADR 0008) | deny | deny | deny | deny | deny | deny | allow | deny |
| Pill link to the item list (`item:{fg,rm}:read`) | deny | deny | deny | deny | deny | deny | deny | allow |
| Fill or change "Kode Lama" (`item:{fg,rm}:write`) | deny | deny | deny | deny | deny | deny | deny | allow |

A user holds the keys of several columns at once; each action checks its own key. The pill "Belum dipetakan" shows to every reader of the screen. The link needs two keys together: a stock read key (to see the screen) and the item read key. The column "Editor item" shows the item key only; a user with both keys sees the link.

## List loading mode (user decision, FD04)

Decided by the user: paged with the list window of ADR 0013 (README BR33, round 2, Q5). It is not asked again.

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| Daftar | paged | 25 (the old stock list default) | – | TBD <!-- verify --> | 2026-11-30, user |
| Ringkasan | paged | 25 | – | TBD <!-- verify --> | 2026-11-30, user |
| Riwayat Reject | paged | 25 | – | TBD <!-- verify --> | 2026-11-30, user (README BR33 covers the two stock tabs; the history list follows it, `ARC` confirms) |
| Detail Gudang tab "Stok" | paged | as today | – | as today | existing |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `tab` | tabs "Daftar", "Ringkasan" | `daftar` |
| `search` | search input | empty |
| `period_month` | month picker (Daftar, tab Stok) | the current month |
| `period_month_to` | month range end (Ringkasan) | the latest month of the range |
| `location_slug` | Filter dialog | all |
| `stock_condition` | Filter dialog | all |
| `mapping` | Filter dialog "Pemetaan" | `all` |
| `page`, `take` | pager | 1, 25 |
| `sortBy`, `sortOrder` | column headers | `sku`, `asc` |

An invalid value falls back to its default. The Riwayat Reject list keeps `search`, `page`, and `take`.

## Forms

| Form | Fields (names) | Server errors mapped | Status |
|---|---|---|---|
| Adjust (S7b) | `item_id`, `location_slug`, `period_month`, `mode`, `qty`, `reason`, `idempotency_key` | `STOCK_INSUFFICIENT` → field "Qty" with the text below. 409 `STOCK_WAREHOUSE_FROZEN` → field "Lokasi". 422 → fields | planned |
| Reject (S7b) | `item_id`, `location_type`, `location_slug`, `occurred_on`, `qty`, `reason`, `notes`, attachment, `idempotency_key` | 400 and 422 → fields. A failed attachment upload after a saved document shows an error toast: "Dokumen reject tersimpan, tetapi lampiran gagal diunggah." | planned |
| Balik Dokumen (S7b) | `reason`, `expected_version`, `idempotency_key` | 409 stale version → `Alert` "Dokumen berubah. Muat ulang." Missing reason → field | planned |
| Kode Lama (S7a) | `old_code` inside the item forms | 422 unknown code → field. 409 or 422 code already used by another item → field. Read-only after stock history | planned |
| Filter dialog (S7a) | `location_slug`, `stock_condition`, `mapping` | – | planned |

## States

Loading, empty, error, and no-permission states of each screen. A state that differs from `docs/DESIGN.md` is named.

| Screen | Loading | Empty | Error | No permission |
|---|---|---|---|---|
| Daftar | `TableSkeleton` in the table region | the four texts of "Screen design decisions" | `Alert` "Stok gagal dimuat. Coba lagi." with "Coba Lagi"; 429 shows "Terlalu banyak permintaan stok. Tunggu sebentar, lalu coba lagi." | no menu entry and a route guard without the read key |
| Ringkasan | `TableSkeleton` | "Belum ada stok pada rentang ini." or the search text | as Daftar | as Daftar |
| Riwayat Reject | `TableSkeleton` | "Belum ada dokumen reject." with no create action here. Search: "Tidak ada dokumen yang cocok dengan pencarian." | `Alert` "Riwayat reject gagal dimuat. Coba lagi." | no button, and the route guard needs the read key and the reject key |
| Dokumen reject | skeleton of the key facts | – (a missing document shows 404) | `Alert` "Dokumen reject gagal dimuat. Coba lagi." | route guard as above |
| Panel Adjust, Panel Reject | button busy while saving | – | field messages, or the uncertain outcome (DS-M07) after a lost answer | action hidden |
| Tab "Stok" of Detail Gudang | as today | "Belum ada stok pada periode ini." and the search text, as today | as today (429 text as today) | tab hidden without `warehouse:stock:read` |

## Messages

| Case | Channel | Text |
|---|---|---|
| OUT above the balance of the record | field "Qty" | "Saldo record FG di gudang ini 84.465. Jumlah 200.000 melebihi saldo itu. Total item di gudang ini 250.205 (FG 84.465, RM 165.740), tetapi satu transaksi memakai satu record." (the numbers come from the response) |
| Unknown old code | field "Kode Lama" | "Kode lama tidak ditemukan di data FG." or "Kode lama tidak ditemukan di data RM." |
| Old code of another item | field "Kode Lama" | "Kode lama ini sudah dipakai item lain." |
| Old code locked | helper text | "Kode lama tidak bisa diubah karena item sudah punya histori stok." |
| No unmapped item | table empty text | "Semua item sudah dipetakan." |
| Report over the cap | `errorAtom` toast | "Data terlalu besar. Persempit filter; maksimal 50.000 baris." |
| Report rate limit | `errorAtom` toast | "Terlalu banyak permintaan laporan. Tunggu sebentar, lalu coba lagi." |
| Reject saved, attachment failed | `errorAtom` toast | "Dokumen reject tersimpan, tetapi lampiran gagal diunggah." |
| Reversal confirmation | `ConfirmDialog` | "Balik dokumen RJ-0001?" with "Balik Dokumen" and "Batal"; the reason field has the label "Alasan" |
| Close a changed panel | dialog | "Buang perubahan?" with "Buang" and "Batal" |

## Known deviations kept

- The old stock screens (`/inventory/{fg,rm}/stock` and the reject dialogs) stay as they are until the last slice (README BR30). They keep inline filters and dialogs, a Known Deviation of `docs/DESIGN.md` → Known Deviations.
- The Ringkasan tab has no export (README BR36). `ARC` confirms.
