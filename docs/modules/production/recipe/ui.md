> History note (S12b, 2026-12-18): this file uses terms of the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM). S12 removes those masters. Read each hit of these terms as history. Items replace them (`docs/modules/item/`).

# Production — Resep (BOM) — UI

Slice S3a-1 of the item master, and Foundation F1 (section F1 delta). Requirements: [README.md](README.md) (BR, AC, Slices). Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/production/`. Routes: `apps/web/src/app/(application)/production/recipe/`. Status of every row: implemented on the branch `feature/item-recipe` (QA pending).

The screens copy the legacy "Resep (BOM)" under "Forecast FG" (`apps/web/src/features/forecast/recipe/`), because the user chose "same as legacy" (README BR28). They run on items, not on `finish_goods`. Where a legacy part breaks a rule of `docs/DESIGN.md`, the table "Screen design decisions" says what is kept and why.

Task: PPIC keep the BOM of each FG item. They create, change, check, import, and print recipes, and they look at the sales history of the FG items beside them. Weekly to monthly use; heavier at the first data move.

The FG Builder step "Resep" is S3a-2 (Foundation F2). Its design is the section "F2 delta" below.

Endpoint paths below are the paths of `api.md` (ARC, 2026-11-30), under `/api/app/production/recipe`.

## Screen flow

```mermaid
flowchart LR
  S[Sidebar: Produksi, Resep BOM] --> L[List /production/recipe, 2 tabs]
  L -->|Filter| F{{Filter dialog}}
  F -->|Terapkan| L
  L -->|row: Ubah Resep or Buat Resep| E[Edit sheet]
  E -->|Simpan or Buat| L
  L -->|row: Hapus Resep| D{{Delete confirm}}
  L -->|expanded row: bahan link| C[Component detail page]
  C -->|Kembali ke Resep| L
  L -->|Import CSV| I[Import page, 4 steps]
  I -->|Kembali ke Resep| L
  L -->|CSV, Print PDF| X[File or print window]
```

Entry: the sidebar group "Produksi" shows "Resep (BOM)" with `production:recipe:read`. It opens the tab "Sudah Ada Resep". A user without the key does not see the group, and a direct link answers "Akses Ditolak".

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/production/recipe` (`app/(application)/production/recipe/index.tsx`) | List report with the tabs "Sudah Ada Resep" and "Belum Ada Resep" | `production:recipe:read` | Import CSV, Ubah Resep, Buat Resep, Hapus Resep (`production:recipe:write`); CSV, Print PDF (`production:recipe:read`) | implemented |
| `/production/recipe` (edit sheet, component state, no URL key) | Create or change the recipe of one FG item | `production:recipe:read` | Buat, Simpan (`production:recipe:write`) | implemented |
| `/production/recipe/materials/$item_id` | Component detail: stock status, component information, allocation to FG items | `production:recipe:read` | none | implemented |
| `/production/recipe/import` | Import CSV wizard | `production:recipe:write` | Mulai Import (`production:recipe:write`) | implemented |
| `/item/fg`, `/item/rm` (delta, BR26, BR30, and BR36) | Messages when a recipe blocks a delete, Clean Trash, or turning "Rencanakan Pembelian" off; the choice "Hapus juga Resep (BOM)" in the FG "Hapus" confirmation | existing item keys; `production:recipe:write` for the choice | existing item keys | implemented |
| Sidebar (`apps/web/src/components/layout/sidebar.config.ts`) | Group "Produksi", relabeled old entry | the keys of each entry | – | implemented |

## Screen design decisions (frontend-design, 2026-11-30)

These decisions come before the Elements tables (L326). "User" marks a decision of the user. "Legacy" marks a part copied from the legacy screen on the user's choice "same as legacy".

| Screen | Decision | Rules |
|---|---|---|
| List | Task: PPIC find an FG item and keep its recipe. Floorplan: list report. Order: h1 "Resep (BOM)" with one header action "Import CSV" (the page's one primary action, only with write), the line "Periode 11/2026 · Horizon 4 bulan · Riwayat 4 bulan" (legacy; the route adds `start_month`, `start_year`, `horizon` to the URL), tabs, filter row, table | DS-F01, F02, F06, B01 |
| List | Tabs "Sudah Ada Resep (n)" and "Belum Ada Resep (n)": text only, with the count of each tab (both lists load at route entry, as legacy). The active tab, and the search, filter, and sort of each tab, live in the URL with the prefixes `recipes_` and `missing_` | DS-G01, `list-and-table.md` → Views and tabs |
| List | Filter row: the search box (live, debounced) and one "Filter" button with the count of active filters. The button opens the dialog "Filter Produk": Kategori, Ukuran, Status FG ("Semua status", "Active", "Discontinue"; NEW_LAUNCHING is never offered), footer "Reset Semua", "Batal", "Terapkan". The select "Kategori" lists the item categories (`GET /api/app/item/category`) and sends the category id as `category_id` (as built, T20). The dialog edits a draft and writes the URL on "Terapkan". Legacy and the item lists of `feature/item-ui-revisions` do the same; DS-G01 carries an ERP note for it there | DS-G01 (ERP note), O01 |
| List, tab "Sudah Ada Resep" | **User, Q2 (2026-11-30): keep the legacy combined cell "Produk".** One cell: the FG name on top, bold, upper case; below it small pills: the SKU (monospace), "Discontinue" only for a DISCONTINUE FG, and the unit. The header "Produk" sorts by name. Reason: parity with the legacy BOM screen. This breaks DS-G02 (the identifier must be the first data column). `docs/DESIGN.md` → Known Deviations needs a row for it (README → Answers of ARC, 12: a plan task) | DS-G02 (deviation), G03 |
| List, tab "Sudah Ada Resep" | Columns after the checkbox: "Produk"; "Materials" (a button "n bahan" with a chevron that expands the row); "Sales" (4 months before the anchor month); "Forecast"; "Safety Stock"; the row menu. Header captions as legacy: "4 bulan terakhir" and "n bulan ke depan" | DS-G03 |
| List, tab "Belum Ada Resep" | Copy of the legacy tab: SKU (monospace, bold, first data column, sortable), "Nama" (with the pill "Discontinue"), "Satuan", "Baris Bahan" (a pill "Belum Ada Resep"), "Terakhir Update" (sortable), row menu. No expand column and no BOM columns. The legacy header "Kode FG" becomes "SKU" (README BR21) | DS-G02, G03 |
| List, BOM cells | **User, Q1 (2026-11-30): one label per column.** "Sales" shows the four month pills (history style, "7/26 120"; 0 for a month without rows). "Forecast" and "Safety Stock" show one pill "Belum tersedia" in place of the month pills, because items have no forecast or safety stock yet. When the data exists, the legacy month pills return. An FG item that is not ACTIVE shows the pill "FG tidak memenuhi syarat" in the three BOM columns, as legacy (README BR28) | DS-G06, M01 |
| List, expanded row | As legacy: "Komposisi bahan", "n baris bahan", "Deskripsi: …" ("—" when empty), a table with "Material" (SKU small above, the name as a link to the component detail when the line is valid, the unit below, a pill "RM" or "FG", and a pill "Tidak valid" when the component is no longer eligible), "BOM Qty" (the quantity, with "× ukuran FG" or "per FG"), "Needs Buy" and "Safety Stock × BOM" (one pill "Belum tersedia" each). Lines show in saved order | BR14, BR11 |
| List, toolbar | One toolbar above the headings. Left: title with count ("Resep (120)" or "FG Tanpa Resep (30)"), "n terpilih" with a clear control. Right: "Muat Ulang Daftar", "Kolom", "CSV", "Print PDF". With a selection, the same two buttons read "CSV (n)" and "Print PDF (n)" and report only the selected rows (the shared `ReportButtons`; `docs/DESIGN.md` DS-B02 ERP note, user 2026-11-30). The labels follow `feature/item-ui-revisions` (README BR3 there). No picker on the screen: CSV sends the default columns of README BR15, and Print PDF sends the same columns (the legacy screen has no picker either). The legacy label "Cetak / PDF" becomes "Print PDF" | DS-B02, B04, `list-and-table.md` → Export |
| List, row actions | One menu "Pilih aksi" (accessible name with the SKU), because a row has three actions (DS-G04). Tab "Sudah Ada Resep": "Ubah Resep", "Print PDF" (this one recipe), separator, "Hapus Resep" (destructive). Tab "Belum Ada Resep": "Buat Resep". Hide what the user cannot use; a user with read only sees "Print PDF" only. Legacy shows icon buttons with `title` text; this removes them (DS-N02) | DS-G04, N02, W04 |
| List, loading | **User, Q13 (2026-11-30): infinite scroll on both tabs** (mode 2). The footer is `LoadMoreStatus` (`apps/web/src/components/ui/table/load-more-status.tsx`): a sentinel loads the next batch, "Menampilkan N dari total" shows the loaded rows, and "Muat lagi" is the fallback for keyboard users. Batch 50 rows, `maxPages` 20 (1,000 rows). At the cap the footer asks the user to narrow the filter. `page` and `take` are not in the URL; a reload starts at the first rows | FD04, FU04, `list-modes.md` |
| List, empty states | Four cases per tab, in sentence case: no recipe yet ("Belum ada resep", "Buat resep dari tab Belum Ada Resep atau import CSV.", with "Import CSV" when allowed), no FG without recipe ("Semua produk sudah punya resep"), no result ("Resep tidak ditemukan", "Ubah pencarian atau filter.", "Atur Ulang"), load failed ("Resep tidak dapat dimuat", "Muat Ulang Daftar") | DS-G06, W05 |
| Edit sheet | **User, Q10 (2026-11-30): a quick edit sheet like the legacy `recipe-dialog.tsx`.** A right `Sheet`, wide (`sm:max-w-3xl`, `lg:max-w-4xl`), one column. It holds line items with add and remove, so it breaks the side-panel test of DS-F04 (no line items). It is a user decision, as the "Catat" panel of `feature/item-ui-revisions`; `docs/DESIGN.md` DS-F04 needs a note (README → Answers of ARC, 12: a plan task). Title "Resep — <nama>" with the SKU below it. Header "Buat Resep" for an FG item without recipe | DS-F04 (deviation), O01 |
| Edit sheet | Body: "Keterangan" (textarea, 500-character counter, optional); "Bahan (n)" with the button "Tambah Bahan" (outline); one row per line: the component combobox (server search; options show SKU, name, and a pill "RM" or "FG"; it lists RM items and bought FG items only), "Kuantitas" (right-aligned number, up to 6 decimals), the switch "Size-Calc" (legacy label), and a "Keluarkan Bahan" icon button. The same component may appear in two rows (README BR35). The wrapper renders the required marks. A line whose component is no longer eligible keeps its row with the pill "Tidak valid" and a text under the row that names the reason ("Bahan ini ada di Sampah.", "Bahan ini bertanda Others.", "Produk ini tidak lagi direncanakan dibeli."); "Simpan" stays enabled and the server answers 400 until the user removes the row (BR11) | DS-O01, O02, O03, W01 |
| Edit sheet | Footer: "Batal" and the finishing action "Buat" (first recipe) or "Simpan" (change), success variant, the one primary action. A user without write sees the lines read-only and no footer action. With changed data, a close ("Batal", Esc, outside click, navigation) asks "Buang perubahan?" ("Buang", "Batal"). The sheet saves with the FG item `version` that it loaded. The success toast reads "Resep GOR-30 disimpan" and the list refreshes. A server message on a field shows at the row; a loop message shows in an `Alert` at the top of the body: "Resep berputar: KTB-GOR → KEM-GIF → KTB-GOR. Keluarkan salah satu bahan." | DS-B01, B02, O05, M01, W03 |
| Edit sheet | A stale save (409 `STALE_VERSION`) keeps the sheet open with an `Alert`: "Resep sudah diubah orang lain. Muat ulang untuk melihat versi terbaru." and the action "Muat Ulang". A lost answer shows the uncertain outcome with `components/ui/mutation-outcome-notice.tsx`: fields read-only, the warning "Status penyimpanan belum pasti", the footer primary "Kirim Ulang". The save has no stored key, and every save increments the FG item `version` (BR33), so a resend does not prove the first save. A resend that answers 409 `STALE_VERSION` keeps the uncertain notice and changes its text to one sentence: "Status penyimpanan belum pasti. Resep sudah berubah sejak Anda membukanya, mungkin oleh simpanan ini." The action "Muat Ulang" replaces "Kirim Ulang" and loads the current recipe. The client never says that the save succeeded. A resend that succeeds shows the normal success toast. A load failure of the detail shows an `Alert` with "Muat Ulang" | DS-M07, G06 |
| Delete | `ConfirmDialog`, destructive: "Hapus resep GOR-30?" with the description "Semua baris bahan resep ini dihapus. Produknya tetap ada." and the buttons "Hapus" and "Batal". Toast "Resep GOR-30 dihapus" | DS-O06, W04, M03 |
| Component detail page | Floorplan: object page in display mode, read only, as legacy. A back link "Kembali ke Resep" keeps the period only (`start_month`, `start_year`, `horizon`), not the other list filters (as built, T22). The page title is "Resep (BOM)". h1 is the component name with a pill for the SKU, and below it "<kategori> · <supplier>" only for a user who may see them (README BR28). Header chips: "Horizon display: n bulan" and the period range. Body: two columns from `lg` (left cards, right table), one column below | DS-F03, F06 |
| Component detail page | **User, Q1 (2026-11-30): one label per card.** Left card "Status persediaan": one info strip "Stok, kebutuhan, dan stock gap belum tersedia." in place of the stock, the totals, the progress bar, and the status. Left card "Informasi material": "Harga beli" (preferred supplier price and currency, only with commercial access, in the shared `formatUnitPrice` format, for example "Rp2.500,50"), "Produk terdampak" ("n produk"), "Satuan". Right card "Alokasi material ke produk": columns "Kode", "Nama produk", four history months (right-aligned), one column "Kebutuhan dari Forecast" and one column "Safety Stock × BOM" with one pill "Belum tersedia" per row; the footer row "Total alokasi material" totals the history only. Empty text as legacy: "Material belum digunakan oleh produk yang memenuhi syarat." Applied without a question: the single "Belum tersedia" column replaces the legacy month columns, as in the list | DS-G06, M01 |
| Component detail page | States: loading "Memuat perhitungan material…" in the page region; not found "Material tidak ditemukan." with a back link; load failed with "Coba lagi". A user without commercial access sees no supplier line and no "Harga beli" row | DS-M04, G06 |
| Import page | Stand-alone wizard page (DS-F05), as legacy and the item import pages: "1. Unggah CSV", "2. Tinjau dan pilih mode", "3. Proses Import", "4. Hasil Import". The header action "Kembali ke Resep". The file is picked with the visible `Input` (CSV, 10 MiB, 50,000 rows). The text names the required headers `FG SKU`, `RM SKU`, `QUANTITY`, `USE SIZE CALC`, and says that `DESCRIPTION`, `FG NAME`, `FG UNIT`, `RM NAME`, `RM UNIT` are ignored | DS-F05, M05 |
| Import page | Step 2: counters "Total FG", "Total baris", "FG valid", "FG dilewati", "Tanpa kode", and the new "Baris pair dilewati"; the preview table "Baris CSV", "FG SKU", "RM SKU", "Quantity", "USE SIZE CALC", "Status" ("Valid", "Peringatan", "Dilewati"), "Masalah". A pair line (README BR29) shows "Peringatan" and the text "Baris pair dilewati. SKU KTB-GOR sama dengan produknya." and its group stays valid. A preview that has errors shows the list "Detail data tidak valid (dilewati)" and, apart from it, the list "Peringatan". The mode is one select with a visible label "Mode Import" and the options "Ganti resep yang ada" and "Tambahkan bahan ke resep yang ada", with no default; "Mulai Import" stays disabled until a mode is chosen. The legacy toggle cards (raw `button`) and the native `<progress>` go away (DS-N02) | DS-O02, N02, G06 |
| Import page | Step 3 shows a `Progress` with a label and the state ("Menunggu antrean" or "Import sedang diproses"). Step 4 shows the counters "FG dibuat", "FG diganti", "FG ditambahkan", "FG dilewati", "Baris diterapkan", "Baris dilewati", and the new "Resep tidak dibuat (hanya baris pair)"; the list of skipped groups; the buttons "Kembali ke Resep" and "Import File Baru". A failed job says "Import gagal. Sebagian data mungkin sudah diterapkan." | DS-M05, M01 |
| Item screens (delta) | The item screens keep their layout. The messages change, and the "Hapus" confirmation of an FG item that has a recipe gets a choice (table "Item screens (delta of BR26, BR30, and BR36)") | DS-M01, W03 |
| FG list, "Hapus" confirmation | **User, 2026-11-30 (Trash choice, BR36).** The row action "Hapus" of an FG item keeps its `ConfirmDialog`: title "Hapus produk GOR-30?", the buttons "Hapus" (destructive) and "Batal". When the row has a recipe (`recipe_line_count` above 0) and the user holds `production:recipe:write`, the dialog adds one text "Produk ini punya Resep (BOM) dengan 2 bahan." and one checkbox "Hapus juga Resep (BOM)", unticked at the start (the recipe delete is hard and cannot be undone, so "tidak" is the default). A ticked box shows a warning text under it: "Resep dihapus permanen." The dialog stays one decision with one primary action. A user with `production:recipe:read` only sees the text "Produk ini punya Resep (BOM) dengan 2 bahan. Resep tetap tersimpan karena Anda tidak punya izin menghapusnya." and no box. A user without `production:recipe:read`, and a row without a recipe, see the existing dialog. The RM dialog does not change. The list has no bulk Trash, so there is no bulk wording | DS-M03, O06, W04, B01 |
| Sidebar | A new group with the label "Produksi" right after the group "PPIC" (user, Q3, 2026-11-30). It holds "Resep (BOM)" (`/production/recipe`, `production:recipe:read`). The old entry in "Forecast FG" becomes "Resep (BOM) (Lama)". The group shows only with `production:recipe:read` | DS-F01 |
| Messages | Success toasts name the object without "berhasil". An error says what happened and what to do, without a code or an API field name. The server message passes the shared error mapper. Report errors (AC23, `use.recipe-report.ts`): a 409 for a selection that changed shows "Pilihan resep sudah berubah. Pilih ulang resep, lalu coba lagi."; a 400 for a report over 50,000 rows shows "Laporan melebihi 50.000 baris. Persempit pilihan atau filter, lalu coba lagi." The selection stays as it is in both cases | DS-M01, W03 |
| Wording | One term per meaning. In the UI the component is "bahan" ("Baris Bahan", "Tambah Bahan", "Komposisi bahan"): a bought FG can be a component, so "bahan baku" would be wrong. Actions: "Buat Resep" (first recipe), "Ubah Resep", "Hapus Resep", "Simpan", "Buang", "Keluarkan Bahan", "Print PDF" | DS-W01, W02 |

## Elements

### List `/production/recipe`

Floorplan: list report. One component set serves both tabs.

```wireframe
Resep (BOM) @primary | Import CSV @primary
Periode 11/2026 · Horizon 4 bulan · Riwayat 4 bulan @muted
Sudah Ada Resep (120) | Belum Ada Resep (30)
Cari SKU atau nama FG, SKU atau nama bahan | Filter (2)
Resep (120) · 3 terpilih [x] | Muat Ulang Daftar | Kolom | CSV (3) | Print PDF (3)
[ ] Produk | Materials | Sales 4 bulan terakhir | Forecast 4 bulan ke depan | Safety Stock | ⋯ @table
Menampilkan 50 dari 120 | Muat lagi @muted
```

Tab "Belum Ada Resep":

```wireframe
FG Tanpa Resep (30) · 0 terpilih | Muat Ulang Daftar | Kolom | CSV | Print PDF
[ ] SKU (bold) | Nama | Satuan | Baris Bahan (Belum Ada Resep) | Terakhir Update | ⋯ @table
Menampilkan 30 dari 30 @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tabs | tab names, count per tab | filter → `GET /api/app/production/recipe?recipe_state=with_recipe` and `without_recipe` | `production:recipe:read` | AC16 |
| Search, Filter dialog | `search`; Kategori, Ukuran, Status FG; item categories and sizes from the existing lookups | filter → `GET /api/app/production/recipe?search&category_id&size&status` | `production:recipe:read` | AC17 |
| Table row (tab "Sudah Ada Resep") | `sku`, `name`, `unit`, `status`, `line_count` | – | `production:recipe:read` | AC16, AC44 |
| Table row (tab "Belum Ada Resep") | `sku`, `name`, `unit`, `status`, `line_count` (0), `updated_at` | – | `production:recipe:read` | AC16 |
| Cells "Sales" | the four months of FG item issuance: `month`, `year`, `amount` | – | `production:recipe:read` | AC49, AC50 |
| Cells "Forecast", "Safety Stock" | one pill "Belum tersedia", or "FG tidak memenuhi syarat" | – | `production:recipe:read` | AC52, AC53 |
| Sort headers | – | sort → `sortBy`, `sortOrder` | `production:recipe:read` | AC19 |
| Footer "Muat lagi" | `total`, loaded count | next batch → `GET …?page=n&take=50` (page is state, not URL) | `production:recipe:read` | AC18 |
| Expanded row | `description`, lines: `component sku`, `component name`, `unit`, `type`, `quantity`, `use_size_calc`, `valid` | – | `production:recipe:read` | AC10, AC13, AC20 |
| Component link | – | → `/production/recipe/materials/$item_id` | `production:recipe:read` | AC62 |
| Import CSV | – | → `/production/recipe/import` | `production:recipe:write` | AC24 |
| Row menu "Ubah Resep", "Buat Resep" | – | → edit sheet | `production:recipe:write` | AC1, AC73 |
| Row menu "Hapus Resep" | `sku`, `name` | → delete confirm → `DELETE /api/app/production/recipe/:item_id` | `production:recipe:write` | AC12 |
| CSV, "CSV (n)" | default columns | `POST /api/app/production/recipe/report/csv` (`scope` ALL or SELECTED) | `production:recipe:read` | AC21, AC23 |
| Print PDF, "Print PDF (n)", row "Print PDF" | default columns | `POST /api/app/production/recipe/report/print` | `production:recipe:read` | AC23 |
| Empty and error states | texts of the decisions table | – | `production:recipe:read` | – |

### Edit sheet (on `/production/recipe`)

Floorplan: object create and edit in a side panel (user decision, line items).

```wireframe
Resep — GORGEOUS TUBEROSE 30ML (GOR-30) | Buat Resep for a new recipe
Keterangan (textarea, 0/500)
Bahan (2) | Tambah Bahan
Bahan (SKU — nama, RM or FG) | Kuantitas | Size-Calc | Keluarkan
FO-AAA — FRAGRANCE OIL AAA RM | 0,9 | on | x
BTL-30 — BOTOL 30ML RM | 1 | off | x
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Sheet load | `description`, lines (`component sku`, `name`, `type`, `quantity`, `use_size_calc`, `valid`), item `version` | open → `GET /api/app/production/recipe/:item_id` | `production:recipe:read` | AC1, AC13 |
| Keterangan | `description` | – (sent on save) | `production:recipe:write` | AC6 |
| Component combobox | `sku`, `name`, `type` | search → `GET /api/app/production/recipe/lookup/components?search&page&take` | `production:recipe:write` | AC8, AC9, AC46, AC70 |
| Kuantitas, Size-Calc | `quantity`, `use_size_calc` | – (sent on save) | `production:recipe:write` | AC4, AC5, AC11 |
| Tambah Bahan, Keluarkan Bahan | – | add or drop a row in the form | `production:recipe:write` | AC63 |
| Pill "Tidak valid" and its reason | `valid`, reason | – | `production:recipe:read` | AC13 |
| Buat, Simpan | all lines, `description`, `version` | `PUT /api/app/production/recipe/:item_id` | `production:recipe:write` | AC1, AC2, AC3, AC7, AC64, AC65 |
| Alert "Resep berputar", stale Alert, uncertain outcome (lost answer, then a resend that answers `STALE_VERSION`: the notice stays, "Muat Ulang") | server messages | – | – | AC64, AC66, AC65 |
| Close with changes | – | "Buang perubahan?" | `production:recipe:write` | – |

### Delete confirm

`ConfirmDialog`, destructive. Text and buttons in the decisions table. Endpoint `DELETE /api/app/production/recipe/:item_id` (`production:recipe:write`, AC12).

### Component detail `/production/recipe/materials/$item_id`

Floorplan: object page, display mode.

```wireframe
Kembali ke Resep
FRAGRANCE OIL AAA (h1) | FO-AAA | Parfum · PT Kaca Jaya | Horizon display: 4 bulan | 11/2026 – 2/2027
Status persediaan: strip info Stok, kebutuhan, dan stock gap belum tersedia @table
Informasi material: Harga beli | Produk terdampak 3 produk | Satuan ML @table
Alokasi material ke produk @table
Kode | Nama produk | 7/26 | 8/26 | 9/26 | 10/26 | Kebutuhan dari Forecast | Safety Stock × BOM
Total alokasi material | totals of the history months only
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Page load | `sku`, `name`, `unit`, `category`, `affected_fg_count`, allocations, history totals, period | `GET /api/app/production/recipe/components/:item_id?start_month&start_year&horizon` | `production:recipe:read` | AC62 |
| Supplier line, "Harga beli" | preferred supplier `name`, `unit_price`, `currency`, `category` | – (in the same response, only with commercial access) | `production:recipe:read` and the read key of the component type and the supplier keys (README BR28) | AC62, AC69 |
| Card "Status persediaan" | one info strip | – | `production:recipe:read` | AC62 |
| Allocation table | per FG item: `sku`, `name`, four history months; the pills "Belum tersedia" | – | `production:recipe:read` | AC62 |
| Kembali ke Resep | – | → `/production/recipe` with the saved list URL | `production:recipe:read` | – |

### Import page `/production/recipe/import`

Floorplan: wizard page, stand-alone.

```wireframe
Import Resep CSV (h1) | Kembali ke Resep
1 Unggah CSV | 2 Tinjau dan pilih mode | 3 Proses Import | 4 Hasil Import
Pilih atau tarik file CSV ke sini | CSV, maksimal 10 MiB | Lihat Preview @primary
Counters | Tabel pratinjau (Baris CSV, FG SKU, RM SKU, Quantity, USE SIZE CALC, Status, Masalah) @table
Mode Import (select) | Mulai Import @primary | Ganti File @muted
Progress | Hasil: counters, daftar dilewati, daftar peringatan | Kembali ke Resep | Import File Baru
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Upload | file name | `POST /api/app/production/recipe/import/preview` (multipart) | `production:recipe:write` | AC24, AC25, AC32 |
| Preview counters and table | `total_fg`, `total_rows`, `valid_fg`, `invalid_fg`, `orphan_rows`, pair-line warnings, per row: `row_number`, `fg_sku`, `rm_sku`, `quantity_text`, `use_size_calc_text`, status, errors | after a reload with `import_id` in the URL: `GET /api/app/production/recipe/import/preview/:import_id` | `production:recipe:write` | AC26, AC27, AC28, AC35, AC36 |
| Mode Import | the two modes | – (sent on execute) | `production:recipe:write` | AC29, AC30 |
| Mulai Import | – | `POST /api/app/production/recipe/import/execute` (`import_id`, `mode`) | `production:recipe:write` | AC24, AC31 |
| Progress and result | state, progress, counters, groups, warnings, `not_created_pair_only` | `GET /api/app/production/recipe/import/status/:import_id` | `production:recipe:write` | AC24, AC47 |

### Item screens (delta of BR26, BR30, and BR36)

| Element | Change | Endpoint | AC |
|---|---|---|---|
| Hapus Permanen error (FG) | The 409 message in a toast: "Produk GOR-30 punya resep, jadi tidak bisa dihapus permanen. Pulihkan produk, hapus resepnya, lalu hapus lagi." | `DELETE /api/app/item/fg/:id/permanent` | AC41 |
| Hapus Permanen error (FG or RM that is a component) | "Item KA-0.4MM dipakai di resep KTB-GOR, KTB-HOL, dan 2 lainnya, jadi tidak bisa dihapus permanen." (RM: "Bahan baku …"). At most 3 SKUs, then "dan n lainnya" | `DELETE /api/app/item/{fg,rm}/:id/permanent` | AC42 |
| Kosongkan Sampah confirm and result | The confirm adds "Item yang punya resep atau dipakai di resep tetap di Sampah." The result toast adds the line "n produk tetap di Sampah karena punya data issuance atau resep." (RM: "karena punya data issuance atau dipakai di resep"). One count for all reasons | `DELETE /api/app/item/{fg,rm}/trash` | AC42 |
| FG Builder, edit (setting off) | A 409 shows an `Alert` at the top of the panel: "Rencanakan Pembelian tidak bisa dimatikan. KEM-GIF dipakai di resep GS15-B, GS15-B5, GS15-P, dan 2 lainnya. Keluarkan bahan itu dari resep dulu." The panel stays open with the setting on | `PUT /api/app/item/fg/:id` | AC56 |
| Mass-edit side panel "Rencanakan Pembelian" (setting off) | The refused batch shows the same `Alert` text and lists the blocking SKUs; all selected items keep the setting | `PATCH /api/app/item/fg/plan-purchase` | AC58 |
| FG item import preview | A row error in the column "Masalah": "Rencanakan Pembelian tidak bisa dimatikan. Item dipakai di resep GS15-B, GS15-B5, dan 3 lainnya." | `POST /api/app/item/fg/import/preview` | AC59 |
| FG list data for the dialog | The list and detail rows carry `recipe_line_count` (null without `production:recipe:read`) and `version` | `GET /api/app/item/fg`, `GET /api/app/item/fg/:id` | AC80 |
| "Hapus" confirmation, FG with a recipe, user with `production:recipe:write` | Title "Hapus produk GOR-30?"; text "Produk ini punya Resep (BOM) dengan 2 bahan."; checkbox "Hapus juga Resep (BOM)", unticked; a ticked box adds the text "Resep dihapus permanen."; buttons "Hapus" and "Batal". The box sends `delete_recipe` and the row `version` | `DELETE /api/app/item/fg/:id?delete_recipe=true&version=<n>` (ticked) or `DELETE /api/app/item/fg/:id` (unticked) | AC76, AC77, AC84 |
| "Hapus" confirmation, FG with a recipe, user with `production:recipe:read` only | The same title; the text "Produk ini punya Resep (BOM) dengan 2 bahan. Resep tetap tersimpan karena Anda tidak punya izin menghapusnya."; no box | `DELETE /api/app/item/fg/:id` | AC79 |
| "Hapus" confirmation, FG without a recipe, or user without `production:recipe:read` | The existing dialog: "Hapus produk GOR-30?" with the text `"<nama>" pindah ke Sampah. Pulihkan dari Sampah bila perlu.` | `DELETE /api/app/item/fg/:id` | AC78, AC80 |
| Result toast after "Hapus" | Without the recipe delete: "Produk GOR-30 dipindah ke Sampah" (existing). With it: "Produk GOR-30 dipindah ke Sampah dan resepnya dihapus" | – | AC76 |
| Errors of the dialog | 409 `STALE_VERSION`: an `Alert` in the dialog "Data produk atau resepnya sudah diubah orang lain. Muat ulang daftar, lalu coba lagi." with the action "Muat Ulang Daftar". 403: an `Alert` "Anda tidak punya izin menghapus resep. Hapus tanpa resep, atau minta izin ke admin." The dialog stays open in both cases | the same `DELETE` | AC79, AC81 |
| FG Builder save of the existing steps | No screen change. The recipe stays; the item version increments as today | `PUT /api/app/item/fg/:id` | AC74 |

### Sidebar (BR25)

| Element | Data shown | Action | Permission | AC |
|---|---|---|---|---|
| Group "Produksi", entry "Resep (BOM)" | – | → `/production/recipe` | `production:recipe:read` | AC40 |
| Old entry in "Forecast FG" | label "Resep (BOM) (Lama)" | → `/forecast/recipe` (unchanged) | `forecast:recipe:read` | AC40 |

The new group sits right after the group "PPIC". The label change of the old entry breaks the exact-title checks in `apps/web/src/test/layout/sidebar.permissions.test.ts:179-180,251`, the option name in `apps/web/src/test/layout/menu-search.test.tsx:322`, and the link names in `apps/web/src/test/layout/sidebar-nav.test.tsx:62,69`. The plan updates them. The rule `"recipe"` in `sidebar.config.ts:662` keeps "Forecast FG" inactive on the old child; the new entry lives in another group and needs no rule.

## F1 delta — unit on recipe lines (SA, 2026-12-07)

Requirements: README BR37–BR48, AC86–AC107. Status of every row: implemented ([plan](../../../plans/2026-12-07-item-recipe-line-unit.md)). The screens, routes, menu, list mode, and permission matrix stay as above. Only the parts below change.

### Screen design decisions (frontend-design, F1)

| Screen | Decision | Rules |
|---|---|---|
| Edit sheet | Each line gets the column "Satuan" between "Kuantitas" and "Size-Calc": a shadcn `Select` (no native select). Options: the item unit first, with the suffix "(satuan item)", then the other units of the component's conversion in tree order (BR43). A component without a conversion shows its item unit as plain text, not a select. The default is the item unit | DS-N01, O01, BR43 |
| Edit sheet | When the line unit is not the item unit and the quantity is valid, a muted text under "Kuantitas" shows the value in the item unit: "= 0,001437 KG". The client computes it exactly from the unit options of the line (shared fraction helper), rounded half-up to 6 decimals, Indonesian number format. An empty or invalid quantity shows no text | BR39, BR43, DS-W01 |
| Edit sheet | A change of the component resets "Satuan" to the new item unit. The quantity stays | BR43 |
| Edit sheet | A server refusal of a unit (400 `INVALID_RECIPE_UNIT`) shows the server message at its row: "Satuan tidak ada di konversi bahan" | DS-M01, BR38 |
| List, expanded row | "BOM Qty" shows the quantity with the line unit ("1 PCS KTP"). When the line unit is not the item unit, a second muted line shows "= 0,001437 KG". "× ukuran FG" or "per FG" stays after it. The unit under the material name stays the item unit | BR43 |
| Import page | The preview table gets the column "Unit" after "Quantity": the raw cell, or a muted "satuan item" when the cell is empty or the file has no `UNIT` column. A unit error shows in "Masalah" with the text of api.md | BR45 |
| Conversion sheet (`/master/unit`, tab "Konversi") | A 409 `UNIT_IN_RECIPE_LINE` uses the existing fallback of the sheet (`unit-conversion-sheet.tsx:64`): the server message goes to `errorAtom`, for example "Satuan PCS KTP masih dipakai di resep: KTP-GOR. Ubah baris resep itu dulu." The sheet stays open with the user's edits. No code change is needed; a UI test proves it | BR46, DS-M01 |
| RM form and FG Builder | Today a 409 other than `SKU_TAKEN` falls to the generic failed-save text (`rm-item-form-sheet.tsx:116-117`, `fg-builder-form.tsx:137-141`), because `handleApiFormError` maps only 400 and 422 (`lib/utils/error.ts:81-83`). New: a 409 `UNIT_IN_RECIPE_LINE` shows the server message in the form message area of each form (`setFormMessage`). The FG Builder moves to the step that holds the field "Konversi". The form stays open | BR47, DS-M01 |

### Edit sheet (F1 wireframe)

```wireframe
Resep — KERTAS TESTER GORGEOUS (KTP-GOR)
Keterangan (textarea, 0/500)
Bahan (2) | Tambah Bahan
Bahan (SKU — nama, RM or FG) | Kuantitas | Satuan | Size-Calc | Keluarkan
KA-0.6MM — KERTAS ABSORB 0.6MM RM | 1 (= 0,001437 KG) | PCS KTP (select) | off | x
BTL-30 — BOTOL 30ML RM | 1 | PCS | off | x
Batal @muted | Simpan @primary
```

### Elements (F1 changes)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Sheet load | lines also carry `unit_id`, `unit`, `quantity_in_item_unit`, `unit_options[]` (`unit_id`, `name`, `ratio`) | open → `GET /api/app/production/recipe/:item_id` | `production:recipe:read` | AC86, AC98 |
| Component combobox | options also carry `unit_options[]` | search → `GET /api/app/production/recipe/lookup/components` | `production:recipe:write` | AC98 |
| Satuan (select or text) | `unit_options[].name`; the item unit first | – (sent on save as `unit_id`) | `production:recipe:write` | AC90, AC91, AC98 |
| Value in the item unit (sheet) | quantity × `unit_options[].ratio`, the item unit name | – (client, exact) | `production:recipe:write` | AC98 |
| Buat, Simpan | lines with `unit_id` | `PUT /api/app/production/recipe/:item_id` | `production:recipe:write` | AC86–AC92, AC96, AC97 |
| Expanded row "BOM Qty" | `quantity`, `unit`, `quantity_in_item_unit`, `component_unit` | – | `production:recipe:read` | AC86, AC92, AC95 |
| CSV, Print PDF | default columns with `UNIT` and `QUANTITY RM UNIT` | `POST /api/app/production/recipe/report/csv`, `/print` | `production:recipe:read` | AC99 |
| Import preview column "Unit" | `rows[].unit_text` | `POST /api/app/production/recipe/import/preview` | `production:recipe:write` | AC100, AC101 |
| Conversion sheet error (`errorAtom`) | server message of 409 `UNIT_IN_RECIPE_LINE` | `PUT /api/app/master/unit-conversion/:id` | `master:unit:update` | AC103, AC104 |
| RM form and FG Builder form message | server message of 409 `UNIT_IN_RECIPE_LINE` | `PUT /api/app/item/rm/:id`, `PUT /api/app/item/fg/:id` | `item:rm:write`, `item:fg:write` | AC105, AC106 |

No new permission key and no new screen, so the permission matrix below is unchanged.

## F2 delta — step "Resep" in the item FG Builder (SA, 2026-12-07)

Requirements: README BR27, BR49–BR55; AC45, AC54, AC55, AC71, AC72, AC75, AC108–AC119. Status of every row: implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)). The screen is the FG Builder side panel on `/item/fg` (item [ui.md](../../item/ui.md) → FG Builder). No new route, menu, or list.

Task: an editor creates or changes an FG item with its recipe, and new RM components, in one wizard and one save.

### Screen flow (F2)

```mermaid
flowchart LR
  L[List /item/fg] -->|Tambah or row Ubah| I[Step Identitas]
  I -->|Lanjut| D[Step Detail]
  D -->|Lanjut, with recipe write| R[Step Resep]
  D -->|Lanjut, without recipe write| P[Step Pembelian]
  R -->|Lanjut| P
  P -->|Tinjau| T[Step Tinjau]
  T -->|Ubah per section| R
  T -->|Tambah or Simpan| L
```

### Screen design decisions (frontend-design, F2)

| Screen | Decision | Rules |
|---|---|---|
| FG Builder | Floorplan stays the wizard in a side panel (DS-W). The stepper becomes Identitas, Detail, Resep, Pembelian, Tinjau (user, Q-F2-2). Without `production:recipe:write` the step "Resep" is absent and the stepper has four steps (user, Q-F2-6) | DS-W01, BR49 |
| Step "Resep" | An optional step: the step button "Lanjut" never requires a line. Body: one muted line "Opsional. Kosongkan jika produk ini belum punya resep." (create only), "Keterangan" (textarea, 500-character counter, optional, A-F2-3), "Bahan (n)" with two outline buttons "Tambah Bahan" and "Tambah Bahan Baru" (the second only with `item:rm:write`, user Q-F2-3) | DS-W, B01, BR50, BR51 |
| Step "Resep", existing line | The line row of the recipe edit sheet with F1: the component combobox (server lookup), "Kuantitas", "Satuan" select with the item unit first, the preview "= 0,001437 KG", "Size-Calc", "Keluarkan Bahan". The Builder reuses the production row parts (FA03); it does not copy them | BR52, BR43, F1 decisions above |
| Step "Resep", new line | **User, Q-F2-8: one row "Bahan baru".** The row has the pill "Baru" and four fields in the row: "SKU", "Nama", "Kategori" (creatable combobox, as the RM form), "Satuan" (creatable combobox, as the RM form); then "Kuantitas", the unit as read-only text equal to the typed "Satuan" (no select, user Q-F2-5), "Size-Calc", "Keluarkan Bahan". One new RM item is one row | BR51, DS-O01, O03 |
| Step "Resep", edit mode | The step loads the stored description and lines with their units. When the editor does not change the step, the save sends no recipe and the recipe stays. When every line is removed, the step shows "Resep minimal punya 1 bahan baku" at "Bahan", and "Lanjut" stays on the step; the recipe screen or the Trash choice deletes a recipe (user, Q-F2-4) | BR50, DS-M01 |
| Step "Resep", status NEW_LAUNCHING | When Detail holds the status New Launching, the step shows an `Alert` (info) "Resep bisa diisi setelah status Active atau Discontinue" and no line controls; the save sends no recipe. In edit, the stored lines show read-only below it (user, Q-F2-9) | BR55, BR5 |
| Step "Resep", load failure | Edit mode: when the recipe cannot load, the step shows an `Alert` "Resep tidak dapat dimuat" with "Muat Ulang". Until it loads, the step cannot be changed and the save sends no recipe | DS-O05, G06 |
| Tinjau | A new section "Resep" between "Detail" and "Pembelian": per line SKU and name, the quantity with its unit, the preview in the item unit when the unit is not the item unit, "Size-Calc" as "× ukuran FG" or "per FG", the pill "Baru" for a new row; then "Keterangan" ("—" when empty); "Ubah" opens the step "Resep". With no line: "Tanpa resep". In edit mode without a change: "Resep tidak diubah" above the stored lines (user, Q-F2-7) | BR54, DS-W01 |
| Errors | A field or row error opens the step of its first field: `recipe.*` → step "Resep". 400 `INVALID_RECIPE_COMPONENT` and `INVALID_RECIPE_UNIT` show at their row (the index of `details.lines[]`); 400 `RECIPE_LOOP` shows an `Alert` in the step with the chain; 409 `SKU_TAKEN` on a new row shows at that row's "SKU"; 403 shows the standard "Akses Ditolak" message | DS-M01, M02, BR52 |
| Unsaved-changes guard | A change in the step counts as a change (item ui.md → FG Builder) | DS-O05 |
| Success | The existing Builder toast. With new RM items, it adds the count: "Produk disimpan. 1 bahan baru dibuat." | DS-M03 |

### Step "Resep" (F2 wireframe)

```wireframe
Side panel title: Produk Baru (edit: Ubah Produk <SKU>)
Stepper: 1 Identitas | 2 Detail | 3 Resep | 4 Pembelian | 5 Tinjau
Opsional. Kosongkan jika produk ini belum punya resep. @muted
Keterangan (textarea, 0/500)
Bahan (2) | Tambah Bahan @outline | Tambah Bahan Baru @outline
Bahan (SKU — nama, RM or FG) | Kuantitas | Satuan | Size-Calc | Keluarkan
KA-0.6MM — KERTAS ABSORB 0.6MM RM | 1 (= 0,001437 KG) | PCS KTP (select) | off | x
[Baru] SKU BTL-NEW | Nama BOTOL BARU | Kategori Botol | Satuan PCS
       Kuantitas 1 | PCS (text) | off | x
Footer: Batal @muted | Kembali | Lanjut
```

### Elements (F2)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Stepper with "Resep" | – | – | `production:recipe:write` (shown), `item:fg:write` | AC108 |
| Recipe load (edit) | `description`, lines with `component_item_id`, `component_sku`, `component_name`, `quantity`, `unit_id`, `unit`, `quantity_in_item_unit`, `use_size_calc`, `unit_options[]` | open → `GET /api/app/production/recipe/:item_id` | `production:recipe:read` (held with write) | AC45 |
| Component combobox | `items[]` with SKU, name, type, `unit_options[]` | search → `GET /api/app/production/recipe/lookup/components` | `production:recipe:write` | AC71, AC114, AC116 |
| "Tambah Bahan Baru" row fields | `new_item.sku`, `new_item.name`, `new_item.category`, `new_item.unit` | category and unit search → the existing item category and unit lookups of the RM form | `item:rm:write` | AC54, AC55, AC111, AC112, AC113 |
| Kuantitas, Satuan, preview, Size-Calc | `quantity`, `unit_id`, `unit_options[].ratio`, `use_size_calc` | – (sent on save) | `production:recipe:write` | AC71, AC114 |
| Tinjau section "Resep" | the lines and `description` of the form; the preview | – | `production:recipe:write` | AC118 |
| Tambah (create) | item fields plus `recipe` | `POST /api/app/item/fg` | `item:fg:write`; with `recipe`: `production:recipe:write`; with a new line: `item:rm:write` | AC54, AC55, AC72, AC109–AC113, AC116, AC119 |
| Simpan (edit) | item fields, `version`, `recipe` only when the step changed | `PUT /api/app/item/fg/:id` | as Tambah | AC45, AC72, AC74, AC75, AC110, AC115, AC117 |

## P0b delta — recipe data for production (SA, 2026-12-22)

Requirements: README BR56–BR77; AC120–AC145; AB28–AB33. Status of every row: planned.

Only the changes are here. Each screen keeps its current floorplan, states, and rules. Where the table says "ARC", ARC names the endpoint.

### Screen flow

```mermaid
flowchart LR
  menu(["Produksi → Resep (BOM)"]) --> list["/production/recipe"]
  list -->|"Ubah"| edit{{"Edit sheet"}}
  edit -->|"Simpan"| list
  list -->|"expand a row"| lines["Lines and options"]
  list -->|"Lebih Isi"| fill{{"Lebih isi sheet"}}
  fill -->|"Simpan"| list
  fgmenu(["Item → FG"]) --> builder["FG Builder, step Resep"]
  rmmenu(["Item → RM"]) --> rmform{{"RM form"}}
```

### Screens

| Route | Change | Read | Write |
|---|---|---|---|
| `/production/recipe`, edit sheet | Alternate sets | `production:recipe:read` | `production:recipe:write` |
| `/production/recipe`, expanded row | Shows the sets | `production:recipe:read` | - |
| `/production/recipe`, "Lebih Isi" sheet | New | `production:recipe:read` | `production:recipe:write` |
| `/production/recipe/materials/$item_id` | Marks a component that is only a replacement | `production:recipe:read` | - |
| `/production/recipe/import` | Columns for the sets | `production:recipe:read` | `production:recipe:write` |
| FG Builder, step "Resep" | The same line editor as the edit sheet | `production:recipe:read` | `production:recipe:write` |
| RM list and RM form | "Tidak dilacak stok" | `item:rm:read` | `item:rm:write` |

### Screen design decisions

| Screen | Decision | Source |
|---|---|---|
| Edit sheet | Ordinary lines stay in the table "Bahan". Each set is one block below it, because its lines belong together. | BR60 |
| Edit sheet | A set shows "Opsi utama" first, then "Pengganti 1", "Pengganti 2". The order is the order of choice. | BR63 |
| Edit sheet | "Tambah Pengganti" on an ordinary line starts a set. That line becomes the main option. | BR60; proposed |
| Edit sheet | "Jadikan Utama" on a replacement swaps it with the main option. | BR64; proposed |
| Edit sheet | When a set has only the main option left, its lines go back to the table "Bahan". The user does not see an error. | BR64; proposed |
| Edit sheet | "Size-Calc" stays as it is. When the size has a lebih isi, the sheet shows "Dihitung untuk 122 ml (120 + 2)". | BR58 |
| "Lebih Isi" sheet | It lists every FG size with its value and the number of recipes that use it. | BR56, BR73 |
| "Lebih Isi" sheet | Before the save, it states the effect: "Berlaku untuk 46 resep ukuran 120 ml, di produksi dan perencanaan pembelian." | BR59; user concern about reach |
| RM form | "Tidak dilacak stok" is a checkbox next to "Others", with the help text "Kebutuhan tetap tampil di permintaan produksi. Stok tidak dicatat." | BR68, BR69 |
| FG Builder | The step "Resep" uses the same line editor. Without it, a Builder save could remove the sets. | BR52, BR74 |

### Elements

#### Edit sheet

```wireframe
Resep — GORGEOUS TUBEROSE 2ML (V2E-GOR)
Bahan (3) | Tambah Bahan
FO-GOR — FRAGRANCE OIL GORGEOUS TUBEROSE | 0,35 | ML | on | ⋯
FO-ALK — ALKOHOL SOLVEN (Tidak dilacak stok) | 0,65 | ML | on | ⋯
PB2E-GOR — KERTAS VIAL 2ML | 1 | Pcs | off | ⋯
Pilihan bahan 1
Opsi utama
GB-2GOREXT — BOTOL 2ML MANDALIKA GORGEOUS | 1 | Pcs | off | ⋯
Pengganti 1 | Jadikan Utama | Hapus
GB-2L — BOTOL 2ML POLOS LOCAL | 1 | Pcs | off | ⋯
TS2E-GOR — TRANS STICKER 2ML GORGEOUS | 1 | Pcs | off | ⋯
Tambah Bahan ke Pengganti 1 | Tambah Pengganti
Batal @muted | Simpan @primary
```

| Element | Data shown or sent | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Sheet load | ordinary lines, sets, options, main option, order | open → `GET /api/app/production/recipe/:item_id` | `production:recipe:read` | AC130 |
| Line menu, "Tambah Pengganti" | the line becomes the main option of a new set | in the form | `production:recipe:write` | AC127 |
| "Tambah Bahan" in an option | component, quantity, unit, size flag | lookup → `GET /api/app/production/recipe/lookup/components` | `production:recipe:write` | AC128, AC132 |
| "Jadikan Utama" | the main option | in the form | `production:recipe:write` | AC127 |
| "Hapus" on an option | the option and its lines | in the form | `production:recipe:write` | AC131 |
| Line count | all lines of all options, "98 dari 100 baris" from 90 lines up | - | `production:recipe:read` | AC133 |
| Pill "Tidak dilacak stok" | the flag of the component | - | `production:recipe:read` | AC137 |
| "Simpan" | description, lines, sets, item `version` | `PUT /api/app/production/recipe/:item_id` | `production:recipe:write` | AC127–AC133 |

#### Expanded row in the list

| Element | Data shown | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Ordinary lines | as today | in the list response | `production:recipe:read` | - |
| Set | "Pilihan bahan 1", then each option with its lines. Replacement lines are muted | in the list response | `production:recipe:read` | AC130 |

#### "Lebih Isi" sheet

```wireframe
Lebih Isi per Ukuran
Ukuran | Lebih isi (ml) | Resep
2 ml | 0 | 47
10 ml | 0,5 | 26
120 ml | 2 | 46
Berlaku untuk 46 resep ukuran 120 ml, di produksi dan perencanaan pembelian.
Batal @muted | Simpan @primary
```

| Element | Data shown or sent | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Button "Lebih Isi" in the list toolbar | - | opens the sheet | `production:recipe:read` | AC120 |
| Size rows | size, overfill, number of recipes | load → ARC | `production:recipe:read` | AC120, AC122 |
| "Lebih isi (ml)" | the overfill, 0 or more, at most 2 decimals | - | `production:recipe:write`; read only without it | AC121, AC141 |
| Effect line | number of recipes of the changed sizes | - | `production:recipe:write` | - |
| "Simpan" | the changed sizes | save → ARC | `production:recipe:write` | AC120, AC141 |

#### Component detail

| Element | Data shown | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Allocation table | An FG that has the component only as a replacement shows the pill "Pengganti" and no quantity | as today | `production:recipe:read` | AC129 |

#### Import and export

| Element | Data shown or sent | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Import preview | the set, the option, and the main option of each row | as today | `production:recipe:write` | AC134, AC135 |
| Row error | "Pilihan bahan 1 pada V2E-GOR belum punya opsi utama." | as today | `production:recipe:write` | AB30 |
| CSV and print | columns for the set and the option, names by ARC | as today | `production:recipe:read` | AC134 |

#### RM list and RM form

| Element | Data shown or sent | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Checkbox "Tidak dilacak stok" | the flag | save of the RM form, as today | `item:rm:write`; with stock left also `warehouse:item-stock:rm:write` (BR76) | AC136, AC138, AC144 |
| Confirmation when stock is left | "FO-ALK masih punya stok 500 ML di Gudang Produksi. Stok akan dikeluarkan menjadi 0 dan tercatat di riwayat." Buttons: "Batal", "Keluarkan dan Simpan" | - | as the checkbox | AC138 |
| Refusal | "FO-ALK masih ada di transfer yang belum selesai. Selesaikan atau batalkan dulu." | - | `item:rm:write` | AC143 |
| RM list pill and filter | "Tidak dilacak stok" | as the filter "Others" | `item:rm:read` | - |

#### FG Builder, steps "Resep" and "Tinjau"

| Element | Data shown or sent | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line editor with sets | the same elements as the edit sheet | in the form | `production:recipe:write` | AC127–AC133 |
| "Tinjau", recipe section | each set with its options and its main option | - | `production:recipe:write` | AC142 |
| "Simpan" | the recipe only when the step changed (BR50) | save of the FG Builder, as today | `item:fg:write` and `production:recipe:write` | AC142 |

#### Screens without a change

RM Recommendation, Forecast Discontinue, and Prodev get no new element. They do not list an untracked item (BR72, AC140), and they count only the main option (BR62, AC129).

### Forms and states

| Form | Fields | Server refusals to show |
|---|---|---|
| Edit sheet | sets and options | no main option, component not valid, more than 100 lines, stale version |
| "Lebih Isi" | size, overfill | negative value, more than 2 decimals, no permission |
| RM form | "Tidak dilacak stok" | reservation, open document, or no permission to adjust stock |

- **No set:** the edit sheet looks the same as today.
- **Main option not valid:** the block shows the pill "Tidak valid" on the line. The set does not change its main option by itself.
- **All values 0 in "Lebih Isi":** the sheet shows the sizes with 0. It is not an empty state.
- **Loading, error, and no permission:** as the current recipe screens.

The "Lebih Isi" sheet shows all FG sizes at once, because there are few of them. It is not a list screen.

## Permission matrix

| Action (permission) | Recipe editor (`production:recipe:*`) | Recipe viewer (`production:recipe:read`) | Item editor (`item:fg:*`, `item:rm:*`) | Item editor and recipe viewer | Item editor and recipe editor | No recipe key |
|---|---|---|---|---|---|---|
| Group "Produksi", list, expanded row, component detail (`production:recipe:read`) | allow | allow | deny | allow | allow | deny |
| CSV, Print PDF, "CSV (n)", "Print PDF (n)" (`production:recipe:read`) | allow | allow | deny | allow | allow | deny |
| Supplier line and "Harga beli" on the component detail (read key of the component type and the supplier keys) | allow with those keys | allow with those keys | allow with those keys | allow with those keys | allow with those keys | deny |
| Open the edit sheet to change, "Buat Resep", "Ubah Resep", save (`production:recipe:write`) | allow | deny | deny | deny | allow | deny |
| Component lookup (`production:recipe:write`) | allow | deny | deny | deny | allow | deny |
| "Hapus Resep" (`production:recipe:write`) | allow | deny | deny | deny | allow | deny |
| Import page, preview, execute, status (`production:recipe:write`) | allow | deny | deny | deny | allow | deny |
| Hapus Permanen, Kosongkan Sampah of items (`item:fg:delete`, `item:rm:delete`) | deny | deny | allow | allow | allow | deny |
| Turn "Rencanakan Pembelian" off by edit, bulk set, or import (`item:fg:write`) | deny | deny | allow | allow | allow | deny |
| Move an FG item to Trash (`item:fg:delete`) | deny | deny | allow | allow | allow | deny |
| See the text about the recipe in the "Hapus" confirmation (`production:recipe:read`, with the row `recipe_line_count`) | deny | deny | deny | allow | allow | deny |
| Tick "Hapus juga Resep (BOM)" and send `delete_recipe` (`item:fg:delete` and `production:recipe:write`) | deny | deny | deny | deny | allow | deny |
| (F2) See and use the Builder step "Resep", send `recipe` (`item:fg:write` and `production:recipe:write`) | deny | deny | deny | deny | allow | deny |
| (F2) "Tambah Bahan Baru" in the step, send a new line (`item:fg:write`, `production:recipe:write`, and `item:rm:write`) | deny | deny | deny | deny | allow when the item editor holds `item:rm:write` | deny |
| (P0b) See alternate sets and "Lebih Isi" (`production:recipe:read`) | allow | allow | deny | allow | allow | deny |
| (P0b) Change alternate sets and "Lebih Isi" (`production:recipe:write`) | allow | deny | deny | deny | allow | deny |
| (P0b) Change "Tidak dilacak stok", no stock left (`item:rm:write`) | deny | deny | allow | allow | allow | deny |
| (P0b) Change "Tidak dilacak stok", stock left (`item:rm:write` and `warehouse:item-stock:rm:write`) | deny | deny | allow with both keys | allow with both keys | allow with both keys | deny |

A user holds several keys at once; each action checks its own key. A system position passes every check; do not use it to show a 403 or a hidden control.

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| `/production/recipe`, tab "Sudah Ada Resep" | infinite scroll (mode 2), `LoadMoreStatus` | 50 | 20 | 30 s | 2026-11-30, user ("Infinite scroll", README BR13) |
| `/production/recipe`, tab "Belum Ada Resep" | infinite scroll (mode 2), `LoadMoreStatus` | 50 | 20 | 30 s | 2026-11-30, user |

The API stays offset-based with the ADR 0013 list window (`page × take` at most 10,000).

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `tab` | tabs | `recipes` |
| `recipes_search`, `missing_search` | search input | empty |
| `recipes_sortBy`, `recipes_sortOrder`, `missing_sortBy`, `missing_sortOrder` | sort headers | last update, newest first |
| `recipes_category_id`, `missing_category_id` | filter dialog | all |
| `recipes_size`, `missing_size` | filter dialog | all |
| `recipes_status`, `missing_status` | filter dialog | all |
| `start_month`, `start_year`, `horizon` | none (set by the route, or by a link from a forecast screen later) | current month, 4 |

The query names are those of `api.md` and the item lists. `page` and `take` are not in the URL.

## Forms

| Form | Fields | Server errors mapped | Status |
|---|---|---|---|
| Edit sheet | `description`, `items` (component, `quantity`, `use_size_calc`), the item `version` | 400 component not eligible → row text; 400 loop → `Alert`; 409 `STALE_VERSION` → `Alert` with "Muat Ulang"; 422 → fields | implemented |
| Import | file, `mode` | 400 header or file → `Alert`; 413 size → `Alert` | implemented |

## States

- Loading: `TableSkeleton` for the first load of a tab; the busy state covers the table only. The sheet shows "Memuat resep..." in its body. The detail page shows "Memuat perhitungan material…".
- Empty: four cases per tab (decisions table). The tab "Belum Ada Resep" has its own "no FG without recipe" case.
- Error: a load failure shows an `Alert` with a retry in its region. A route the user may not open shows "Akses Ditolak".
- Busy: "Menyimpan..." on the save button while the mutation runs; the sheet stays open.
- Differences from the standard: the sheet holds line items (user decision), and the combined "Produk" cell breaks DS-G02 (user decision). Both are in the decisions table.
