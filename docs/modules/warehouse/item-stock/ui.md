# Item stock — UI

Changed on 2026-12-08 for the stock module refactor (SA; plan [2026-12-08-stock-module-refactor](../../../plans/2026-12-08-stock-module-refactor.md), BR5, BR6, BR19, BR33; status `planned`). Routes only; no screen, element, or message changes. Every web route `/warehouse/item-stock/...` becomes `/warehouse/stock/...` (17 route files): `/warehouse/stock/fg`, `/warehouse/stock/fg/import`, `/warehouse/stock/fg/$itemId/kartu-stok`, `/warehouse/stock/fg/condition`, `/warehouse/stock/fg/reject`, `/warehouse/stock/fg/disposal`, `/warehouse/stock/fg/outlet-return`, and the same for `rm` (index, import, Kartu Stok). The sidebar items "Stok Finish Goods" and "Stok Raw Material", every link, and every route id follow. The outlet routes `/outlet/item-stock/...` do not change (slice S10). An old bookmark `/warehouse/item-stock/...` shows the app not-found page; there is no redirect (user, Q1). Search params on every list route use one lenient parser: a bad or unknown URL value falls back to its default and the page still renders (BR33, AC47). **Path text in this file:** the rows below keep the old route text as history; read `/warehouse/item-stock/` as `/warehouse/stock/`.

Design rules: `docs/DESIGN.md`. Requirements: [README.md](README.md). Feature code: `apps/web/src/features/warehouse/stock/` (planned; was `features/warehouse/item-stock/`, S7a, implemented). Routes: `apps/web/src/app/(application)/warehouse/stock/` (planned; was `.../warehouse/item-stock/`, S7a, implemented). QA report (black box per AC): `docs/qa/2026-11-30-item-stock-s7a.md`, planned (T30).

Status of every item: S7a items are implemented (plan [S7a](../../../plans/2026-11-30-item-stock-s7a.md)). S7d items are implemented on branch `feature/item-stock-opening-import` (records written 2026-12-02, status `qa`; [the S7d plan](../../../plans/2026-12-02-item-stock-opening-import.md)); S7b items are implemented on branch `feature/item-stock-fg-reject` (records written 2026-12-02, status `qa`; QA pending; [the S7b plan](../../../plans/2026-12-02-item-stock-fg-reject.md)). A row is marked S7a, S7b, or S7d (README → Slices). S7c (transfer, opname, carry) keeps its own screens and adds none here. The texts in this file for S7a are the texts of the code (checked on 2026-12-01).

Changed on 2026-12-02 for S7d by [ADR 0024](../../../architecture/0024-csv-import-excel-sheets.md) (Accepted; merged into main in #672, into staging by the back-merge of #672) (SA, user decision of the same day): step 1 of the import page shows the shared info Alert "Aturan file CSV" (`CsvRulesAlert`), the S7d format help text loses the lines that the Alert repeats, and Messages gets the text for an `.xlsx` file. Each changed row says "changed for S7d: ADR 0024 rules (2026-12-02)". Only the S7d import page shows the Alert in this branch.

Changed on 2026-12-02 for S7d on the live model (SA, `feature-design` step 6 part A; branch `feature/item-stock-opening-import`): the import page (steps, Elements, Forms, States, Messages) and its entry point "Lainnya" on both tabs. Each changed row says "changed for S7d on the live model (2026-12-02)". The live screens (menu names "Stok Finish Goods" and "Stok Raw Material", no month picker, Kartu Stok) are in [item stock live ui.md](../item-stock-live/ui.md); this file keeps the S7a text for the other screens. The wizard words follow the live screens: the page title and the link back use the live menu names.

Changed on 2026-12-02 for S7b on the live model (SA, `feature-design` step 6 part A; branch `feature/item-stock-fg-reject`): the three S7b screens (the Reject side panel, Riwayat Reject, Dokumen reject), the confirmation "Balik Dokumen", the S7b rows of the Screen design decisions, Permission matrix, List loading mode, Forms, States, and Messages. Inputs: README Ready of 2026-12-02 (BR15, BR37, AC17, AC56–AC58, AC96–AC98, A26–A29, Q1, Q2, S7b-2, S7b-7, S7b-11). Each changed row says "changed for S7b on the live model (2026-12-02)". The live screens (menu names "Stok Finish Goods" and "Stok Raw Material", Kartu Stok) are in [item stock live ui.md](../item-stock-live/ui.md); the S7b back links use those names. The status of every S7b item is `planned` (plan: TBD, `feature-plan`).

Reopen note (2026-11-30): item stock is a fresh ledger with no link to the old stock (README BR21). This file has no field "Kode Lama", no pill "Belum dipetakan", no filter "Pemetaan", and no record balance text. Both tabs have CSV and Print PDF.

The old screens `/inventory/fg/stock`, `/inventory/rm/stock`, and their summary pages stay unchanged and keep showing the old stock (README BR30). Item stock adds new screens beside them. The old names return in the last slice (README A7).

Dependency (orchestrator note, 2026-11-30): S7a uses components of the branch `feature/item-ui-revisions`: the filter dialog (copied and adapted into `stock-filter-dialog.tsx`), `ListReportToolbar` (reload, column settings, "CSV", "Print PDF", "Lainnya"), and the quantity side panel (the pattern of `stock-adjust-panel.tsx`). The endpoint paths below are the paths of `api.md`.

Outlets (user, round 4, Q2): outlets are not item stock locations in S7a, S7b, and S7d. No screen has an outlet column or a field "Jenis lokasi". Outlet stock and the stock opname on items are planned follow-ups (README → Follow-ups).

## Screen flow

Entry: the menu group "Gudang", entries "Stok FG Item" and "Stok RM Item" (S7a). Each needs the read key of its type. The RM screen is the same flow as the FG screen, without reject. The Detail Gudang tab "Stok" is an entry for warehouse staff.

```mermaid
flowchart LR
  menu["Menu Gudang: Stok FG Item"] --> fg["/warehouse/item-stock/fg Daftar"]
  fg -->|"tab Ringkasan"| sum["Ringkasan"]
  fg -->|"Filter"| flt{{"Dialog Filter"}}
  fg -->|"CSV, Print PDF"| rep["File atau jendela cetak"]
  sum -->|"CSV, Print PDF"| rep
  fg -->|"Lainnya, Import Saldo Awal"| imp["/warehouse/item-stock/fg/import"]
  sum -->|"Lainnya, Import Saldo Awal"| imp
  imp -->|"Kembali ke Daftar"| fg
  fg -->|"Pilih aksi, Adjust Stok"| adj{{"Panel Adjust"}}
  fg -->|"Pilih aksi, Reject Stok"| rej{{"Panel Reject"}}
  rej -->|"Simpan"| doc["Dokumen reject"]
  fg -->|"Riwayat Reject"| hist["Riwayat Reject"]
  hist -->|"baris"| doc
  doc -->|"Balik Dokumen"| conf{{"Konfirmasi balik"}}
  doc -->|"Kembali ke Riwayat Reject"| hist
```

S7b entry and roles (changed for S7b on the live model (2026-12-02)): the button "Riwayat Reject", the list, the document page, and the download need the keys `…:fg:read` and `…:fg:reject` together (README BR37). "Balik Dokumen" lives on the document page only, so it needs those two keys and `…:fg:reverse-reject`. A user with the reverse key and no reject key (README S7b-11) has no route to the page and sees no button. The page has no upload action (README Q2).

```mermaid
flowchart LR
  wh["/warehouse/$slug tab Stok"] -->|"tab Item FG, Item RM"| wh
  wh -->|"Bulan, cari"| wh
```

The import wizard (S7d, changed for S7d on the live model (2026-12-02)). The page follows DS-F05: a stand-alone wizard with four steps. The entry is "Import Saldo Awal" in the menu "Lainnya" of the Daftar tab and the Ringkasan tab, for a user with the write key of the type (README AC85).

```mermaid
flowchart LR
  entry["Daftar atau Ringkasan: Lainnya, Import Saldo Awal"] --> s1["1. Unggah: Gudang, Unduh Template, Pilih File"]
  s1 -->|"file diterima"| s2["2. Pratinjau: baris dan error"]
  s2 -->|"Jalankan Import"| s3["3. Jalankan: progres"]
  s3 -->|"selesai atau gagal"| s4["4. Hasil: ringkasan"]
  s4 -->|"Kembali ke Daftar"| back["Stok Finish Goods atau Stok Raw Material"]
  s2 -->|"Unggah file lain"| s1
```

Roles: warehouse staff enter by the second flow. Inventory users enter by the first. The import wizard needs the write key of the type, so a user with only the read key has no entry (Permission matrix).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/warehouse/item-stock/fg` (tab Daftar, Ringkasan) | FG item stock, per Warehouse | `warehouse:item-stock:fg:read` | CSV, Print PDF (read); Adjust Stok (`…:fg:write`); Reject Stok (`…:fg:reject`); Riwayat Reject (read and reject) | implemented (S7a: Daftar, Ringkasan, CSV, Print PDF, Adjust Stok), implemented (S7b branch: Reject Stok, Riwayat Reject) |
| `/warehouse/item-stock/rm` (tab Daftar, Ringkasan) | RM item stock, per Warehouse | `warehouse:item-stock:rm:read` | CSV, Print PDF (read); Adjust (`…:rm:write`) | implemented (S7a) |
| `/warehouse/item-stock/fg/import`, `/warehouse/item-stock/rm/import` | Import "Saldo Awal" of one item type into one Warehouse (wizard page) | `warehouse:item-stock:{fg,rm}:write` (every step, the preview reload included, README BR47) | Unduh Template, Pilih File, Jalankan Import (`…:write`); entry: "Import Saldo Awal" in the menu "Lainnya" of Daftar and Ringkasan (README AC85) | implemented (S7d branch; changed for S7d on the live model (2026-12-02)) |
| `/warehouse/item-stock/fg/reject` | Riwayat Reject, list of reject documents | `warehouse:item-stock:fg:read` and `…:fg:reject` | open a document (same keys) | implemented (S7b branch; changed for S7b on the live model (2026-12-02): search, paged, columns) |
| `/warehouse/item-stock/fg/reject/$slug` | One reject document | `warehouse:item-stock:fg:read` and `…:fg:reject` | download attachment (same keys); Balik Dokumen (`…:fg:reverse-reject`, on top of the two page keys) | implemented (S7b branch; changed for S7b on the live model (2026-12-02): document date and posting time, no upload) |
| `/warehouse/$slug` (existing), tab "Stok" | Stock of one Warehouse, both item types | `warehouse:stock:read` | none (read only) | implemented (S7a) |
| `/warehouse` (existing), the Sampah view | Empty the Warehouse Trash. The result and the confirmation text change (README BR48) | `warehouse:read` | Kosongkan Sampah (`warehouse:delete`) | implemented (S7a) |
| `/item/fg`, `/item/rm` (existing), the Sampah view | Empty the item Trash and delete one item for good. Only the wording of the confirmation, the toast, and the 409 text changes (README BR19, AC21; section "Item screens: Sampah wording" below) | the existing item keys | Kosongkan Sampah, Hapus Permanen (the existing item keys) | implemented (S7a) |

Side panels (no own route): Adjust (S7a) and Reject (S7b). Dialogs: Filter (S7a), the confirmation of Balik Dokumen (S7b). The item master screens keep their layout; S7a changes only the Sampah wording of items.

## Screen design decisions (frontend-design, 2026-11-30)

These decisions follow `docs/DESIGN.md` → Screen Patterns, the item screens of slice 1 and `feature/item-ui-revisions`, and the user's answers (README → Clarifications). They come before the Elements tables (L326).

| Screen | Decision | Rules |
|---|---|---|
| Item stock screens | Floorplan: list report. One `h1` ("Stok FG Item", "Stok RM Item"). Two tabs, "Daftar" and "Ringkasan", in the URL (`tab`). No create action, so no primary action in the header. The FG screen has one outline button "Riwayat Reject" at the right of the title, only for a user with the read and reject keys | DS-F01, F02, B01, G01; README BR33, BR37 |
| Filter row (Daftar and Ringkasan) | Search (live, debounced, placeholder "Cari SKU atau nama") and the month picker ("Bulan ini"; the month range picker on Ringkasan). The month is the view period, not a filter, so it stays in the row. Daftar also has one "Filter" button with a count badge. The dialog holds Lokasi and Kondisi. "Terapkan" writes every value to the URL at once and resets the page to 1; "Reset Semua" clears them; "Batal" closes. As built: the dialog title is "Filter Stok FG Item" or "Filter Stok RM Item", and the two selects show "Semua Lokasi" and "Semua Kondisi" while empty (`stock-filter-dialog.tsx`). This is the ERP decision of the user for filter dialogs (2026-11-30, `feature/item-ui-revisions`), and the old stock list already has this dialog. The reset action shows only while a filter is active | DS-G01 (ERP note), O01 |
| Table toolbar (both tabs) | One toolbar above the headings. Left: title with count ("Item FG (374)"). Right, in order: reload, column settings, "CSV", "Print PDF", "Lainnya". The two report buttons are direct `outline` buttons on both tabs (user, design Q3 and "Ya, Ringkasan juga"). No selection column and no "Aksi" menu: no bulk action exists, and a report always covers all filtered rows. "Lainnya" holds one data action, "Import Saldo Awal" (S7d), as the item list holds "Import"; the menu is hidden without the write key of the type. Below `xl`, the reload moves into it. As built in S7a: the reload label is "Muat Ulang Daftar". Below `xl` the "Lainnya" menu shows and holds only the reload "Muat Ulang Daftar". From `xl` up it stays hidden, because its data action, "Import Saldo Awal", belongs to S7d and joins the menu then (`list-report-toolbar.tsx`, `stock-daftar.tsx`, `stock-ringkasan.tsx`). Changed for S7d on the live model (2026-12-02): both tabs pass the slot `manageData` of `ListReportToolbar` (as the item list does, `item-list-screen.tsx:248`) with one link "Import Saldo Awal" to the import page, only for a user with the write key of the type. With the slot set, the "Lainnya" button shows at every width (`list-report-toolbar.tsx:132`) and the popover shows the group "Kelola Data" (`:147`) with the link; below `xl` it also holds the reload. A user without the write key keeps the S7a behavior (no import link; the button shows below `xl` only) | DS-B02, B04; README BR36, BR41, AC85 |
| Columns (Daftar) | Selection column: none. First data column: SKU, bold, never hidden (DS-G02). Then Nama. Then one column per Warehouse that has stock on the page, then the columns "GOOD" and "REJECT" (S7a builds no HOLD column: no HOLD balance exists before S7c, so HOLD shows only in the tab "Stok" of Detail Gudang when a row holds some), then "Total" (sortable). A "Total" cell that has `last_balance` adds the line "Belum SO bulan ini · Saldo terakhir <bulan>: <qty>" under the number (`stock-columns.tsx`). The action column is last. Numbers align right. FG quantities are whole numbers. RM quantities show up to two decimals, with no trailing zeros, for example "10,5" (`formatQuantity`, FD08). An item with no stock shows 0 | DS-G02, G03, T02; README BR1, BR7, BR35 |
| Row actions (S7a, S7b) | FG: one `DropdownMenu` "Pilih aksi" with "Adjust Stok" first and "Reject Stok" second, because the row has two actions (DS-G04). In S7a the FG row holds "Adjust Stok" only, shown as one direct `outline` button "Adjust Stok" until S7b adds the second action (the wording of AC60). Changed for S7b on the live model (2026-12-02): S7b adds "Reject Stok". A holder of both keys (`…:fg:write` and `…:fg:reject`) sees the menu "Pilih aksi" with "Adjust Stok" first and "Reject Stok" second. A holder of one key sees that one action as a direct `outline` button. A holder of neither key sees no action (`list-and-table.md` → Row actions: one action is a direct button). RM: one direct button "Adjust" (`stock-columns.tsx`). A menu item or button the user lacks the key for is hidden | DS-G04, O03 |
| Ringkasan (tab) | One row per item, one column per month of the range. Cells show "Fisik", "Tersedia", Good, and Reject (Hold when held), as the old summary does. Same search. CSV and Print PDF as on Daftar. The CSV and the print send the Hold columns only for a month where the screen shows Hold (`heldPeriodsOf`, BR36, AC55). Known limit: the rule reads the loaded page, not all filtered rows. It matters from S7c, when HOLD balances exist. The month range picker replaces the month picker | DS-F02; README BR10, BR36 |
| Import page (S7d) | Floorplan: wizard, a stand-alone page (DS-F05: 3 to 8 steps, ends with a read-only summary; the page does not belong to a list panel). Four steps: "1. Unggah", "2. Pratinjau", "3. Jalankan", "4. Hasil" (the item import has three, with the result inside step 3; the fourth step is the read-only summary of DS-F05). Step 1: the select "Gudang" (live STANDARD Warehouses, required mark by the wrapper), "Unduh Template", and "Pilih File" (hidden input and button). Changed for S7d: ADR 0024 rules (2026-12-02): the info Alert "Aturan file CSV" (`CsvRulesAlert`, DS-M01: page-level information) is the first element of the upload area, above the select and the buttons and so above the format help text. It is static text, visible before a file is chosen, with no action. Step 2: the preview table with a row result and the row errors, and the count line "<n> valid, <n> dilewati, <n> error". "Jalankan Import" is the one primary action, only in step 2, disabled while no row is valid. Step 3: the progress bar and counts. Step 4: the result text and "Kembali ke Daftar". A reload with `import_id` in the URL loads the preview again. Each load failure shows its own `Alert` with a retry. There is no mode select: the import has one behavior (BR43). Changed for S7d on the live model (2026-12-02): (1) The `h1` is "Import Saldo Awal FG" or "Import Saldo Awal RM", and the link back reads "Kembali ke Daftar" (it returns to the Daftar tab of "Stok Finish Goods" or "Stok Raw Material"). (2) Step 1 shows a format help text under the file picker, as muted helper text like the item import page (`features/item/import/components/import-upload-section.tsx`, the line "Pakai titik untuk desimal, tanpa pemisah ribuan."): three short lines that name the QTY format, the decimal separator, and the column delimiter (README BR42, BR46, A23, A24). It is always visible, not a tooltip, because the user reads it before the upload (DS-W). The exact wording is in Elements below. (3) The row error names its cause (README BR42, A23): "Jumlah bukan angka", a separator error, a sign error, and so on; the texts are in Messages. (4) The file may use a comma or a semicolon as the column delimiter; the template uses a comma. The page shows no delimiter select: the header line sets it. (5) Step 3 starts at once after "Jalankan Import" and shows the counts of the status. No date, month, or posting-time field exists on the page: the movement time is the posting time (README BR44, A21). (6) The result step names the reason that the movements carry: "Impor saldo awal" (README A22) | DS-F05, B01, G06, M01, M05, W01–W05; README BR41–BR47 |
| Empty states (Daftar and Ringkasan) | Three cases, own text each (DS-G06). No item of this type exists: "Belum ada item FG." with the hint "Tambah item di menu Finish Goods." (RM: "Belum ada item RM." with the hint "Tambah item di menu Raw Material.") Search or filter returned nothing: "Tidak ada item yang cocok. Ubah pencarian atau filter." This case shows one empty state only: the table is not rendered, and the toolbar stays (`stock-daftar.tsx`, `stock-ringkasan.tsx`). Load failed: `Alert` with the title "Stok gagal dimuat. Coba lagi.", the line "Periksa koneksi, lalu coba lagi.", and the button "Coba Lagi" (`stock-empty-state.tsx`). The first load shows `TableSkeleton` in the table region only. An item with no stock is not an empty case: it shows 0 | DS-G06, M04 |
| Adjust side panel (S7a) | Side panel (`Sheet`, right), one column, six fields (DS-F04 passes: 8 fields or fewer, one group, no line items). The quantity side panel pattern of `feature/item-ui-revisions`: the first focus goes to "Qty", Enter saves. Footer: "Batal", "Simpan" (`success`, the one primary). The title is "Adjust Stok FG" or "Adjust Stok RM". The Lokasi select has the placeholder "Pilih Lokasi". A past month shows a warning `Alert` (see "Adjust panel texts" below). With changed data, a close asks "Buang perubahan?" with "Buang" and "Batal" (DS-O05). A lost answer shows the uncertain outcome (DS-M07) | DS-F04, B01, B02, O04, O05, M07; README BR14 |
| Reject side panel (S7b) | Changed for S7b on the live model (2026-12-02). Task: a warehouse staff member moves a counted quantity of one FG item from GOOD to REJECT at one Warehouse, a few times a day at most. Side panel (`Sheet`, right), one column, seven fields in this order: Item (read only), Lokasi, Tanggal Kejadian, Jumlah Reject, Alasan, Catatan, Lampiran (optional, one file). DS-F04 passes: 8 fields or fewer, one group, no line items. Warehouses only (README BR1). The first focus goes to "Jumlah Reject". The title is "Reject Stok FG". Footer: "Batal", "Simpan" (`success`, the one primary). "Lokasi" lists the live STANDARD Warehouses of the lookup `GET …/fg/locations` (A26), with the placeholder "Pilih Lokasi". The wording rule: the user word is "Jumlah", never "Qty" (`ux-writing.md:16`). After a save: a toast, then the document page opens. With changed data, a close asks "Buang perubahan?" with "Buang" and "Batal" (DS-O05). A lost answer shows the uncertain outcome (DS-M07), as the Adjust panel does | DS-F04, B01, B02, O04, O05, M01, M07, W02; README BR15, BR37, AC17 |
| Field "Tanggal Kejadian" (S7b) | New for S7b on the live model (2026-12-02). A `DatePickerForm` (`object-and-form.md`: "Set the minimum and maximum date from the business rule"). It opens on today in Asia/Jakarta (the old panel does the same, `reject-dialog.tsx:73`). The maximum is today. The minimum is the first day of the month six months before the current month, so on 2026-12-02 the oldest date is 2026-06-01 (README BR15, AC98; Q1, user, Ready stop). The server decides: the picker only mirrors the rule. Muted helper text under the field: "Tanggal pada dokumen. Stok berubah saat Simpan." It tells the user that this date does not move the stock (A27). A reversal has no date field | DS-O01, O04, W03; README BR15, A27, AC98 |
| Riwayat Reject (S7b) | Changed for S7b on the live model (2026-12-02). Floorplan: list report, built like the Gudang list. The `h1` is "Riwayat Reject", with a link back to "Stok Finish Goods". One filter row with the search box only (placeholder "Cari nomor dokumen, SKU, atau nama"): it matches a part of the document number, or the SKU or name of the item, ignoring case (A28). No "Filter" button and no other filter (A29, README → old behaviors row 11). Paged, 25 per page, the list window of ADR 0013 (A29). Identifier first (No. Dokumen, bold, a link to the document page). Columns after it: Item (SKU, then name), Lokasi, Jumlah, Status (pill "Terposting" or "Dibalik"), Tanggal Kejadian. Newest document first. No create action here: the panel opens from the stock screen. The list shows every document, also one whose Warehouse or item is in Trash (README S7b-8, AC96) | DS-F01, F02, G01, G02, G03, G06, T02; README BR37, A28, A29, AC56 |
| Dokumen reject (S7b) | Changed for S7b on the live model (2026-12-02). Floorplan: object page, display only (the document is never edited). Header: the document number and the status pill. Header action at the right: "Balik Dokumen" (`outline`). It shows only for a document that can be reversed (status POSTED, a reject document, not yet reversed), and only for a user with the reverse key. The page keys are the read and the reject key (README BR37), so a user with the reverse key and no reject key reaches no page and no button (S7b-11). The key-fact group shows six pairs: Item, Lokasi, Tanggal Kejadian, Waktu Posting, Jumlah Reject, Dibuat Oleh. "Tanggal Kejadian" is the date of the document. "Waktu Posting" is the date and time of the stock change, in Asia/Jakarta, with the same format as the column "Waktu" of the Kartu Stok (A27, `item-stock-live/ui.md:51`). The two can differ (README S7b-2). Sections: Rincian (Alasan, Catatan), Perubahan Saldo Kondisi, Dokumen Terkait, Lampiran. The section Lampiran lists the files with a download action and has no upload and no delete action (README BR37, Q2). With no file it shows "Tidak ada lampiran." A document of a reversal shows the link to its original in Dokumen Terkait, and a reversed original shows the link to its reversal | DS-F03, B03, O06, M03; README BR37, A27, AC57, AC58 |
| Confirmation "Balik Dokumen" (S7b) | New row for S7b on the live model (2026-12-02). A decision, so a dialog (`ConfirmDialog`), not a page. Title "Balik dokumen <No. Dokumen>?". One required field "Alasan" (1 to 500 characters). Buttons "Balik Dokumen" and "Batal". The primary button keeps the default emphasis, because a reversal deletes nothing. The dialog shows no date: the reversal posts at the time of the click and its document date is today (README BR15, AC58). Refusals show as an `Alert` inside the dialog (Messages): a stale version, a document already reversed, a REJECT balance below the quantity, and a Warehouse or an item in Trash (AC96). A lost answer shows the uncertain outcome (DS-M07) | DS-B01, B03, M03, M07; README BR15, BR37, AC58, AC96 |
| Detail Gudang tab "Stok" (S7a) | Unchanged floorplan: object page tab, read only, no primary action. The item type tabs are always "Item FG" and "Item RM" (the Warehouse type no longer limits items, README BR27, BR32). The month picker, search, and the switch "Tampilkan stok nol" stay | DS-F03; README BR33 |
| Messages | Success: a toast. A field problem: at the field ("Qty", "Alasan"). A business refusal with no field of its own (an OUT above the balance) sits at the "Qty" field. A page status: `Alert`. A decision: `ConfirmDialog` | DS-M01, M02 |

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
| Table row | `sku`, `name`, per Warehouse (`locations[]`, `balances[]` with `good_qty`, `hold_qty`, `reject_qty`, `total_qty`), `good_qty`, `hold_qty`, `reject_qty`, `total_qty`, `last_balance` | list → `GET /api/app/warehouse/item-stock/{fg,rm}?search&period_month&location_slug&stock_condition&page&take&sortBy&sortOrder` | `warehouse:item-stock:{fg,rm}:read` | AC1, AC8, AC27, AC59, AC60 |
| Search, month | – | filter → the same `GET` | read | AC1, AC8 |
| "Filter" button, dialog | Lokasi, Kondisi | "Terapkan", "Reset Semua", "Batal" → the same `GET`; the lookup of Warehouses → `GET /api/app/warehouse/item-stock/{fg,rm}/locations` | read | AC63 |
| "CSV" | the visible columns, all filtered rows | download → `POST /api/app/warehouse/item-stock/{fg,rm}/report/csv` | read | AC49, AC51, AC52, AC53, AC54 |
| "Print PDF" | the visible columns, all filtered rows | print window → `POST /api/app/warehouse/item-stock/{fg,rm}/report/print` | read | AC50, AC53, AC54 |
| Riwayat Reject (FG only) | – | → `/warehouse/item-stock/fg/reject` | `…:fg:read` and `…:fg:reject` | AC56 |
| "Pilih aksi" (FG row) | – | "Adjust Stok" → Adjust panel, "Reject Stok" (S7b) → Reject panel. With one key only, that action is a direct button (changed for S7b on the live model (2026-12-02), Screen design decisions → Row actions) | `…:fg:write`, `…:fg:reject` | AC16, AC17 |
| "Adjust" (RM row) | – | → Adjust panel | `…:rm:write` | AC16 |
| "Lainnya" menu | – | the group "Kelola Data" with the link "Import Saldo Awal" → `/warehouse/item-stock/{fg,rm}/import` (S7d). Changed for S7d on the live model (2026-12-02): the button shows at every width when the user has the write key; without the key there is no link | `…:fg:write`, `…:rm:write` | AC72, AC76, AC85 |

### Tab Ringkasan (S7a)

Floorplan: the same list report, second tab.

```wireframe
Stok FG Item @primary
Daftar | Ringkasan
Cari SKU atau nama | Okt 2026 - Nov 2026
Item FG (374) | Muat Ulang @muted | Kolom @muted | CSV | Print PDF
SKU | Nama | Okt 2026 | Nov 2026 @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `sku`, `name`, per month `total_qty`, `available_qty`, `good_qty`, `reject_qty` (`hold_qty` when held) | list → `GET /api/app/warehouse/item-stock/{fg,rm}/summary?search&period_month&period_month_to&page&take` | read | AC62 |
| Month range | – | filter → the same `GET` | read | AC62 |
| "CSV" | the visible columns, all filtered rows | download → `POST /api/app/warehouse/item-stock/{fg,rm}/summary/report/csv` | read | AC55, AC52, AC53, AC54 |
| "Print PDF" | the visible columns, all filtered rows | print window → `POST /api/app/warehouse/item-stock/{fg,rm}/summary/report/print` | read | AC61, AC53, AC54 |
| "Lainnya" menu | – | the group "Kelola Data" with the link "Import Saldo Awal" → `/warehouse/item-stock/{fg,rm}/import` (S7d, changed for S7d on the live model (2026-12-02): the same link as on Daftar) | `…:fg:write`, `…:rm:write` | AC85 |

### Filter dialog (S7a)

```wireframe
Filter @primary
Lokasi
Kondisi
Reset Semua @muted | Batal @muted | Terapkan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lokasi | live STANDARD Warehouses | pick → draft | read | AC63 |
| Kondisi | GOOD, REJECT (HOLD after S4) | pick → draft | read | AC63 |
| Terapkan | – | writes the URL and loads → `GET …` | read | AC63 |

### Adjust side panel (S7a)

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
| Lokasi | live STANDARD Warehouses, no QC Warehouse and no "Dalam Perjalanan"; combobox with search | pick | write | AC16, AC27 |
| Bulan | the current month and the 6 months before it | pick; a past month shows a warning | write | AC16 |
| Mode | IN, OUT | pick | write | AC5, AC6 |
| Qty | FG whole number, RM two decimals | enter; Enter saves | write | AC3, AC5, AC6 |
| Alasan | text, required, free text (many first entries use the import, whose reason is "Impor saldo awal", README BR41, A22). Changed for S7d on the live model (2026-12-02): the hint no longer offers "Saldo awal" as a reason, because that term means the balance at the start of a range in Ringkasan and Kartu Stok | enter | write | AC4 |
| "Simpan" | `item_id`, `location_slug`, `period_month`, `mode`, `qty`, `reason`, `idempotency_key` | save → `POST /api/app/warehouse/item-stock/{fg,rm}/adjust` | `…:fg:write`, `…:rm:write` | AC2, AC4, AC5, AC10, AC24 |
| Close (Batal, Esc, outside, navigation) | – | "Buang perubahan?" when changed | write | AC16 |

#### Adjust panel texts (S7a, as built)

The texts below are the texts of `stock-adjust-panel.tsx`, `stock-adjust-form.tsx`, `stock.schema.ts` (web), and `stock-list-screen.tsx`. They are derived choices of T21 and the review rounds.

| Case | Channel | Text |
|---|---|---|
| Panel title | `SheetTitle` | "Adjust Stok FG" or "Adjust Stok RM" |
| Lokasi empty | field "Lokasi" | "Pilih lokasi." (form text; the shared request keeps its own wire message) |
| Locations failed to load | `Alert` in the panel | "Daftar lokasi gagal dimuat." with "Coba Lagi" |
| Past month chosen | `Alert` (`warning`) | "Bulan ini sudah lewat. Adjust mengubah saldo bulan itu dan semua bulan sesudahnya." |
| Qty is not a number | field "Qty" | "Qty harus berupa angka" (the text must be digits with one `.` or `,`) |
| FG qty has a fraction | field "Qty" | "Qty FG harus bilangan bulat" |
| RM qty has more than 2 decimals | field "Qty" | "Maksimal 2 angka desimal" |
| OUT above the balance (400 `STOCK_INSUFFICIENT`) | field "Qty" | the server message "Saldo GOOD di gudang ini <n>. Jumlah <m> melebihi saldo itu." (see Messages) Changed by S7c1: see Messages (S7c1), field text "Melebihi stok tersedia (Tersedia: n)". |
| Close with changed data | `ConfirmDialog` | "Buang perubahan?", description "Isian yang belum disimpan akan hilang.", buttons "Buang" and "Batal" |
| Save refused with no field of its own | `Alert` in the panel | the server message, or "Adjust belum tersimpan. Periksa isian lalu coba lagi." when the error has no message |
| Saved | toast (`notificationAtom`) | title "Adjust Stok FG Item" or "Adjust Stok RM Item", message "Stok FG item diadjust" or "Stok RM item diadjust"; the panel closes and the list refetches |
| Answer lost (uncertain, DS-M07) | `MutationOutcomeNotice` in the panel | title "Status penyimpanan belum pasti", text "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.", buttons "Periksa Data" and "Kirim Ulang". The fields are read only until the user resends or closes. A failed read shows its own message; a 409 or 429 answer shows the server message; a changed session shows "Sesi berubah. Muat ulang halaman." |
| Close while uncertain | `ConfirmDialog` | "Tutup tanpa memastikan status?", description "Periksa daftar stok sebelum mengadjust lagi agar tidak ganda.", buttons "Tutup" and "Batal" |
| Another row holds an unconfirmed adjust | `MutationOutcomeNotice` in the panel | title "Status penyimpanan belum pasti", text "Adjust <sku> belum dipastikan. Buka Adjust item itu untuk memastikan lebih dulu." The fields are read only |
| Saved, but the list could not refresh (DS-M07) | `MutationOutcomeNotice` above the tabs | text "Stok FG item tersimpan. Data terbaru gagal dimuat." with "Muat Ulang"; it stays until a reload is fresh |
| Panel closed with an unconfirmed adjust (DS-M07) | `MutationOutcomeNotice` above the tabs | title "Status penyimpanan belum pasti", text "Adjust <sku> belum dipastikan. Buka Adjust item itu untuk memastikan." |
| 409 `IDEMPOTENCY_CONFLICT` (the same key sent with another payload) | `Alert` in the panel | the server text "Kunci idempotensi sudah dipakai untuk permintaan lain". The key is released: the next "Simpan" sends a new key (`hooks/use-command-key.ts`: the default release code is `IDEMPOTENCY_CONFLICT`, and `adopt` does not take the key over). The form keeps its values |

The panel keeps one key per unchanged payload: a double click sends one request, a retry after a lost answer reuses the key, and a changed payload gets a new key (FS10, FS12).

### Reject side panel (S7b)

Changed for S7b on the live model (2026-12-02): the field names, the date rule, the lookup, and the upload step.

```wireframe
Reject Stok FG @primary
Item: GOR-30, GORGEOUS 30ML
Lokasi | Tanggal Kejadian
Jumlah Reject | Alasan
Catatan | Lampiran (opsional)
Tanggal pada dokumen. Stok berubah saat Simpan. @muted
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item | `item_id`, `sku`, `name` of the chosen row (read only) | – | `warehouse:item-stock:fg:reject` | AC17 |
| "Lokasi" | `locations[]` (`slug`, `name`): live STANDARD Warehouses | pick → `GET /api/app/warehouse/item-stock/fg/locations` (the lookup of the panel; the reject key depends on the read key, `permission-dependencies.ts:128`) | `…:fg:read` | AC17 |
| "Tanggal Kejadian" | `occurred_on`: today by default; maximum today; minimum the first day of the month six months before the current month | enter | `…:fg:reject` | AC98 |
| "Jumlah Reject", "Alasan", "Catatan" | `qty` (whole number, above 0), `reason` (1 to 500), `notes` (optional, 2,000 at most) | enter | `…:fg:reject` | AC17 |
| "Lampiran" | one optional file: PDF, JPEG, PNG, or WebP, 50 MB at most. The web checks the size and the type before "Simpan" (`reject-guards.ts` `validateRejectAttachment`) and shows the file name with a remove action that only clears the choice | choose a file | `…:fg:reject` | AC97 |
| "Simpan" | the fields and `idempotency_key` | save → `POST /api/app/warehouse/item-stock/fg/reject`; then, when a file was chosen, the upload (`file`, `title` = the file name cut to 120 characters, and its own `idempotency_key`) → `POST /api/app/warehouse/item-stock/fg/reject/:slug/attachments`. A failed upload leaves the saved document and shows the toast of Messages; the document page still opens | `…:fg:reject` | AC17, AC57, AC97, AC98 |

### Riwayat Reject `/warehouse/item-stock/fg/reject` (S7b)

Floorplan: list report. Changed for S7b on the live model (2026-12-02): search only, the columns, and the paged mode (A28, A29).

```wireframe
Riwayat Reject @primary | Kembali ke Stok Finish Goods @muted
Cari nomor dokumen, SKU, atau nama
Dokumen reject (n) | Muat Ulang @muted
No. Dokumen | Item | Lokasi | Jumlah | Status | Tanggal Kejadian @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `document_number`, item `sku` and `name`, location `name`, `qty`, `status` (pill "Terposting" or "Dibalik"), `occurred_on` | open → `/warehouse/item-stock/fg/reject/$slug` | `…:fg:read` and `…:fg:reject` | AC56 |
| Search | – | filter → `GET /api/app/warehouse/item-stock/fg/reject?search&page&take` (a part of the number, the SKU, or the name; A28) | same keys | AC56 |
| "Muat Ulang" | – | reload → the same `GET` | same keys | AC56 |
| Link "Kembali ke Stok Finish Goods" | – | → `/warehouse/item-stock/fg` | `…:fg:read` | AC56 |

### Dokumen reject `/warehouse/item-stock/fg/reject/$slug` (S7b)

Floorplan: object page, display mode. Changed for S7b on the live model (2026-12-02): "Waktu Posting" beside "Tanggal Kejadian" (A27), no upload action (Q2), and the refusals of the confirmation (AC96).

```wireframe
IRJ-202612-00001 Terposting | Balik Dokumen @muted
Item | Lokasi | Tanggal Kejadian | Waktu Posting | Jumlah Reject | Dibuat Oleh
Rincian: Alasan, Catatan
Perubahan Saldo Kondisi: GOOD 10 ke 6, REJECT 0 ke 4
Dokumen Terkait
Lampiran (n)
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header and key facts | `document_number`, `status`, item `sku` and `name`, location `name`, `occurred_on` ("Tanggal Kejadian"), `posted_at` ("Waktu Posting"), `qty`, `created_by` | open → `GET /api/app/warehouse/item-stock/fg/reject/:slug` | `…:fg:read` and `…:fg:reject` | AC57, AC98 |
| Rincian | `reason`, `notes` ("—" when empty) | – | same | AC57 |
| Perubahan Saldo Kondisi | `balances.good.before`, `.after`, `balances.reject.before`, `.after` | – | same | AC57, AC58 |
| Dokumen Terkait | `reversal_of`, `reversed_by` (`document_number`, `slug`, as a link) | open → the other document | same | AC58 |
| Lampiran | `attachments[]` (`title`, `original_name`, `size_bytes`); "Tidak ada lampiran." when empty. No upload and no delete action | download → `GET /api/app/warehouse/item-stock/fg/reject/:slug/attachments/:attachment_slug/download` | same | AC57, AC97 |
| "Balik Dokumen" | `status`, `operation`, `reversal_of`, `reversed_by` decide the visibility | opens the confirmation. Hidden when the document is reversed, is a reversal, or the user lacks the reverse key (`reject-guards.ts:90-93`). A user without the reject key never reaches the page (S7b-11) | `…:fg:reverse-reject` | AC58 |
| Confirmation | `reason` (required), `version` (sent as `expected_version`), `idempotency_key` | "Balik Dokumen" → `POST /api/app/warehouse/item-stock/fg/reject/:slug/reverse`; "Batal" closes. After a success the page loads the reversal link and the new status | `…:fg:reverse-reject` | AC58, AC96 |

### Import page `/warehouse/item-stock/fg/import` and `/warehouse/item-stock/rm/import` (S7d)

Floorplan: wizard page (stand-alone), as the item import page. Four steps. Changed for S7d on the live model (2026-12-02): the title, the format help text, the delimiter, the cause of each row error, and the status names. The page holds no date, month, or posting-time field (README BR44, A21).

```wireframe
Import Saldo Awal FG @primary
1. Unggah | 2. Pratinjau | 3. Jalankan | 4. Hasil
Aturan file CSV: pemisah kolom, desimal, tanpa pemisah ribuan, angka ambigu, simpan sebagai CSV bukan .xlsx @info
Gudang | Unduh Template | Pilih File
RM maksimal 2 angka di belakang pemisah. FG bilangan bulat. Contoh: 12, 2,5, 2.5 @muted
Di file berkoma, tulis desimal koma pakai tanda kutip: "2,5". @muted
Baris | SKU | Jumlah | Hasil | Keterangan @table
Kembali @muted | Jalankan Import @primary
```

Rules Alert of step 1 (`CsvRulesAlert`; changed for S7d: ADR 0024 rules (2026-12-02); exact wording of ADR 0024 §7, approved by the user on 2026-12-02; the same text on the FG page and the RM page). Component: `apps/web/src/components/import/csv-rules-alert.tsx`, export `CsvRulesAlert`, no props, static text, the shadcn `Alert` in the info variant. Title and five bullet lines, in this order:

```text
Aturan file CSV
• Pemisah kolom: koma (,) atau titik koma (;).
• Desimal: koma atau titik, contoh 1,5 = 1.5.
• Tanpa pemisah ribuan: tulis 10000.
• 1,500 atau 10.000 ditolak karena ambigu. Tulis 1500 atau 1,5.
• Simpan dari Excel atau Google Sheets sebagai CSV, bukan .xlsx.
```

Format help text of step 1 (exact wording, Indonesian, two lines, muted helper text under the file picker; the same text on the FG page and the RM page). Changed for S7d: ADR 0024 rules (2026-12-02): the old three lines became two. The old line 1 ("Kolom QTY: jumlah tanpa pemisah ribuan. Desimal boleh pakai titik atau koma.") repeats the Alert lines "Desimal" and "Tanpa pemisah ribuan", so it is removed. The old line 3 lost its first sentence ("Pemisah kolom: koma atau titik koma."), which repeats the Alert line "Pemisah kolom". The two lines below say what the Alert does not say: the limits by item type, and the quote tip for a comma file.

1. "RM maksimal 2 angka di belakang pemisah. FG bilangan bulat. Contoh: 12, 2,5, 2.5"
2. "Di file berkoma, tulis desimal koma pakai tanda kutip: "2,5"."

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Gudang | live STANDARD Warehouses (no QC, no "Dalam Perjalanan", no Trash): `locations[]` (`slug`, `name`) | pick (required) → the lookup `GET /api/app/warehouse/item-stock/{fg,rm}/locations` | `…:write` (the write key depends on the read key of the lookup, `permission-dependencies.ts:127`) | AC73 |
| "Unduh Template" | the header `SKU,QTY` (comma-delimited) and one row per live item of the type, at most 10,000 rows; a 400 above the cap | download → `GET /api/app/warehouse/item-stock/{fg,rm}/import/template` | `…:write` | AC64, AC87 |
| "Aturan file CSV" (`CsvRulesAlert`) | the title and the five lines above (fixed text, no data; changed for S7d: ADR 0024 rules (2026-12-02)) | none: no button, no link, no endpoint, no permission key | `…:write` (the page needs it) | AC94 |
| Format help text | the two lines above (fixed text, no data; changed for S7d: ADR 0024 rules (2026-12-02): three lines became two) | none (read only) | `…:write` (the page needs it) | AC67, AC71, AC88, AC94 |
| "Pilih File" (upload) | a CSV file of at most 5 MiB and 10,000 rows, with a comma or a semicolon delimiter (the header line sets it) | upload → `POST /api/app/warehouse/item-stock/{fg,rm}/import/preview` (the Warehouse and the file) | `…:write` | AC65, AC71, AC88 |
| Count line (step 2) | `counts` (`valid`, `skipped`, `error`) of the preview response: "<n> valid, <n> dilewati, <n> error" | the preview response | `…:write` | AC65, AC66 |
| Preview table | `rows[]` (`row_number`, `sku`, `qty` (shown in the column "Jumlah"), `result` ("valid", "dilewati", "error"), `message` = the row error with its cause); after a reload with `import_id` in the URL → `GET /api/app/warehouse/item-stock/{fg,rm}/import/preview/:import_id` | the preview response | `…:write` | AC65, AC66, AC67, AC68, AC88 |
| "Jalankan Import" | – (disabled while `counts.valid` is 0) | `POST /api/app/warehouse/item-stock/{fg,rm}/import/execute` (`import_id`) | `…:write` | AC65, AC69, AC70, AC73, AC76 |
| Progress (step 3) | `state` (`QUEUED`, `RUNNING`, `DONE`, `FAILED`), `total`, `processed`, `posted`, `skipped`, `failed` | `GET /api/app/warehouse/item-stock/{fg,rm}/import/status/:import_id` (polling) | `…:write` | AC76 |
| Result (step 4) | the counts `posted`, `skipped`, `failed`, `failed_reason` (when `state` is `FAILED`), and `rows[]` (the rows that did not post and carry a reason: `row_number`, `sku`, `result` `SKIPPED` or `FAILED`, `message`) of the status response | the same status response | `…:write` | AC65, AC69, AC70, AC76, AC86 |
| "Kembali ke Daftar" | – | → `/warehouse/item-stock/{fg,rm}` (the Daftar tab) | read (the write key depends on it) | AC76 |

Data names follow `api.md` → Response shapes for the import. `period_month` is not shown: the preview response loses it (README BR46, weak point S7d-3, for `ARC`).

### Detail Gudang, tab "Stok" `/warehouse/$slug` (S7a)

Floorplan: object page tab (existing), read only.

```wireframe
Gudang Surabaya FG @primary
Stok | Transfer Stok | Stock Opname | Jaringan Pasokan | Informasi
Item FG | Item RM
Bulan ini | Cari kode atau nama | Tampilkan stok nol
Good 120 | Reject 4
SKU | Nama | Good | Reject | Total @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tabs "Item FG", "Item RM" | – | switch → the same `GET` with `item_type` | `warehouse:stock:read` | AC36 |
| Table row | `sku`, `name`, `good_qty`, `hold_qty` (when held), `reject_qty`, `total_qty` | list → `GET /api/app/warehouse/:slug/item-stock?item_type&search&period_month&include_zero&page&take&sortBy&sortOrder` (new path; the old `GET /:slug/stock` stays unchanged, ARC SOP 15) | `warehouse:stock:read` | AC1, AC25, AC36 |
| Month, search, switch | – | filter → the same `GET` | same | AC36 |

### Daftar Gudang, Sampah: "Kosongkan Sampah" `/warehouse` (S7a, BR48)

Floorplan: list report, Sampah view (existing). Only the text of the confirmation and the toast change. The toolbar, the button, and the permission stay as they are.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Kosongkan Sampah" button | – | opens the confirmation | `warehouse:delete` | AC83 |
| Confirmation (`ConfirmDialog`, destructive) | the text below | "Kosongkan Sampah" → `DELETE /api/app/warehouse/clean`; "Batal" | `warehouse:delete` | AC83 |
| Result toast | `deleted`, `skipped` | shows after the answer | `warehouse:delete` | AC78, AC79, AC83 |

The confirmation (`ConfirmDialog`) has the title "Kosongkan Sampah Gudang?", the button "Kosongkan Sampah", and this text: "Penghapusan permanen mencakup gudang di Sampah, termasuk di luar hasil filter. Gudang yang punya riwayat stok item tetap di Sampah. Proses berhenti jika outlet atau dokumen QC masih merujuk gudang di Sampah. Data yang dihapus tidak bisa dipulihkan."

The toast, by the answer: `skipped` 0: "<n> gudang dihapus permanen". `skipped` above 0: "<n> gudang dihapus permanen. <m> gudang tetap di Sampah karena punya riwayat stok item." With `deleted` 0 and `skipped` above 0: "Tidak ada gudang yang dihapus. <m> gudang tetap di Sampah karena punya riwayat stok item." The toast follows the item module wording: both screens build it with `cleanTrashResultMessage` (`apps/web/src/lib/clean-trash-message.ts`, `use.warehouse.ts`).

### Item screens: Sampah wording (S7a, T24, README BR19, AC21)

Floorplan: list report, Sampah view of the item screens (existing, `/item/fg` and `/item/rm`). Only three texts change, because an item that stays in Trash can now have stock history. The wording keeps the recipe clause of the recipe module (BR26, AC42) and adds the stock history ("option A", plan note T24). The source is `apps/web/src/features/item/item-messages.ts` and `apps/web/src/lib/clean-trash-message.ts`. The item issuance doc, [issuance ui.md](../../item/issuance/ui.md), holds the same three rows.

| Element | Text (FG: noun "produk", RM: noun "bahan baku") | Endpoint | AC |
|---|---|---|---|
| Kosongkan Sampah confirmation (`cleanTrashDescription`) | "Kosongkan Sampah? <n> produk di Sampah dihapus permanen. Produk yang punya data issuance atau riwayat stok tetap di Sampah. Item yang punya resep atau dipakai di resep tetap di Sampah. SKU-nya bisa dipakai lagi." While a filter is active, ", termasuk yang tidak tampil karena filter" follows "dihapus permanen" | `DELETE /api/app/item/{fg,rm}/trash` | AC21 |
| Kosongkan Sampah toast | "<n> produk dihapus permanen." and, when `skipped` is above 0, "<m> produk tetap di Sampah karena <reason>." FG reason: "punya data issuance, riwayat stok, atau resep". RM reason (noun "bahan baku"): "punya data issuance, riwayat stok, atau dipakai di resep" (`use.fg.ts:135`, `use.rm.ts:125`) | same | AC21 |
| Hapus Permanen error, 409 `ITEM_HAS_STOCK` (`itemHasStockMessage`) | "Produk GOR-30 punya riwayat stok, jadi tidak bisa dihapus permanen." The 409 `ITEM_HAS_ISSUANCE` text stays: "Produk GOR-30 punya data issuance, jadi tidak bisa dihapus permanen." | `DELETE /api/app/item/{fg,rm}/:id/permanent` | AC21 |

## Permission matrix

Role × action. Every cell is `allow` or `deny`. Roles come from README → Actors and permissions; each role lists the keys it holds (a write, reject, or reverse key depends on the read key: `permission-dependencies.ts:57-68`; the reject pages need the read key and the reject key together, as the old routes do, `reject.route.ts:39-41`). A system position passes every check and is not listed.

| Action (permission) | Pembaca FG (`fg:read`) | Penyesuai FG (`fg:read`, `fg:write`) | Pencatat reject (`fg:read`, `fg:reject`) | Pembalik reject (`fg:read`, `fg:reject`, `fg:reverse-reject`) | Pembalik tanpa reject (`fg:read`, `fg:reverse-reject`) | Pembaca RM (`rm:read`) | Penyesuai RM (`rm:read`, `rm:write`) | Staf gudang (`warehouse:stock:read`) |
|---|---|---|---|---|---|---|---|---|
| See "Stok FG Item", Daftar and Ringkasan (`fg:read`) | allow | allow | allow | allow | allow | deny | deny | deny |
| "CSV", "Print PDF" on FG, both tabs (`fg:read`) | allow | allow | allow | allow | allow | deny | deny | deny |
| "Adjust Stok" on FG (`fg:write`) | deny | allow | deny | deny | deny | deny | deny | deny |
| "Reject Stok" on FG (`fg:reject`) | deny | deny | allow | allow | deny | deny | deny | deny |
| "Riwayat Reject" button, list, and document page (`fg:read` and `fg:reject`) | deny | deny | allow | allow | deny | deny | deny | deny |
| Download an attachment (`fg:read` and `fg:reject`) | deny | deny | allow | allow | deny | deny | deny | deny |
| "Balik Dokumen" button (`fg:reverse-reject` on top of the page keys) | deny | deny | deny | allow | deny | deny | deny | deny |
| See "Stok RM Item", Daftar and Ringkasan (`rm:read`) | deny | deny | deny | deny | deny | allow | allow | deny |
| "CSV", "Print PDF" on RM, both tabs (`rm:read`) | deny | deny | deny | deny | deny | allow | allow | deny |
| "Adjust" on RM (`rm:write`) | deny | deny | deny | deny | deny | deny | allow | deny |
| "Lainnya" menu, import page, template, preview, execute, and status of FG (`fg:write`) | deny | allow | deny | deny | deny | deny | deny | deny |
| "Lainnya" menu, import page, template, preview, execute, and status of RM (`rm:write`) | deny | deny | deny | deny | deny | deny | allow | deny |
| Tab "Stok" of Detail Gudang (`warehouse:stock:read`, inside the Warehouse scope of ADR 0008) | deny | deny | deny | deny | deny | deny | deny | allow |
| "Kosongkan Sampah" on Daftar Gudang (`warehouse:read`, `warehouse:delete`, all-Warehouse access; keys of the Warehouse master role, outside these columns) | deny | deny | deny | deny | deny | deny | deny | deny |

A user holds the keys of several columns at once; each action checks its own key. The last row is `deny` for every column because none of these roles holds `warehouse:delete`; the holders of that key see the new text and toast.

Changed for S7b on the live model (2026-12-02): the column "Pembalik tanpa reject" is new (README S7b-11). The reverse key depends on the read key only (`permission-dependencies.ts:129`), so this role can exist. The screens give it no way to reverse: the document page needs the reject key, and "Balik Dokumen" lives on that page, so the cell is `deny` for the screen. The reverse route itself answers by its key alone (`api.md` → Endpoints), so a client that calls it directly succeeds. `ARC` keeps this split from the old route (`reject.route.ts:41-42`); it is a UI decision here, not a gap in the cell.

## List loading mode (user decision, FD04)

Decided by the user: paged with the list window of ADR 0013 (README BR33, round 2, Q5). It is not asked again.

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| Daftar | paged | 25 (the old stock list default) | – | none set in the feature: the query client default applies (`stock.queries.ts`) | 2026-11-30, user |
| Ringkasan | paged | 25 | – | none set in the feature: the query client default applies | 2026-11-30, user |
| Riwayat Reject | paged | 25 | – | none set in the feature: the query client default applies | 2026-12-02, user, Ready stop (A29: the old history dialog pages and sends only a search, `reject-history-dialog.tsx:34-41`). Changed for S7b on the live model (2026-12-02) |
| Import preview (S7d) | virtualized: one table with every row of the one preview response (at most 10,000), `DataTable` with `virtualize` (the item import preview does the same, `features/item/import/components/import-preview-section.tsx`), no pagination and no infinite fetch | – (no page size: one response) | – | – (the preview of one `import_id` does not change, so no refetch is needed; the reload reads it again from Redis) | 2026-12-02, user ("Virtualisasi", asked by the orchestrator). Changed for S7d on the live model (2026-12-02) |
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
| `page`, `take` | pager | 1, 25 |
| `sortBy`, `sortOrder` | column headers | `group`, `asc` (S7c1 decision k; the Row order rule) |

An invalid value falls back to its default. The Riwayat Reject list keeps `search`, `page`, and `take`.

## Forms

| Form | Fields (names) | Server errors mapped | Status |
|---|---|---|---|
| Adjust (S7a) | `item_id`, `location_slug`, `period_month`, `mode`, `qty`, `reason`, `idempotency_key` | `STOCK_INSUFFICIENT` → field "Qty" with the text below. Changed by S7c1: see Messages (S7c1), field text "Melebihi stok tersedia (Tersedia: n)". 409 `STOCK_WAREHOUSE_FROZEN` → field "Lokasi" (S7c, planned). 409 `IDEMPOTENCY_CONFLICT` → `Alert` with the server text, and the next save sends a new key (section "Adjust panel texts"). 400 and 422 with details → fields; other refusals → `Alert`. The form has no `idempotency_key` field: the hook owns it | implemented (S7a) |
| Reject (S7b) | `item_id`, `location_slug`, `occurred_on`, `qty`, `reason`, `notes`, attachment, `idempotency_key` | Changed for S7b on the live model (2026-12-02). 400 `STOCK_DATE_INVALID` → field "Tanggal Kejadian" (a date after today, or older than the window). 400 `STOCK_INSUFFICIENT` → field "Jumlah Reject" with the server text. Changed by S7c1: see Messages (S7c1), field text "Melebihi stok tersedia (Tersedia: n)". 400 `STOCK_LOCATION_INVALID` → field "Lokasi". 404 `STOCK_ITEM_NOT_FOUND` and `STOCK_LOCATION_NOT_FOUND` → `Alert` in the panel. 409 `IDEMPOTENCY_CONFLICT` → `Alert` with the server text; the key is released and the next "Simpan" sends a new key (as the Adjust panel, `hooks/use-command-key.ts`). 422 with details → fields. The form has no `idempotency_key` field: the hook owns it, one key per unchanged payload (FS10, FS12). A failed attachment upload after a saved document shows an error toast: "Dokumen reject tersimpan, tetapi lampiran gagal diunggah." | implemented |
| Balik Dokumen (S7b) | `reason`, `expected_version`, `idempotency_key` | Changed for S7b on the live model (2026-12-02). 409 `STALE_VERSION` → `Alert` "Dokumen berubah. Muat ulang." 409 `STOCK_DOCUMENT_REVERSED` → `Alert` "Dokumen ini sudah dibalik. Muat ulang." 400 `STOCK_INSUFFICIENT` → `Alert` with the server text. 400 `STOCK_LOCATION_INVALID` and 404 `STOCK_ITEM_NOT_FOUND` (AC96) → `Alert` with the texts of Messages. 409 `IDEMPOTENCY_CONFLICT` → `Alert` with the server text, and the next click sends a new key. Missing reason → field "Alasan" | implemented |
| Filter dialog (S7a) | `location_slug`, `stock_condition` | – | implemented (S7a) |
| Import "Saldo Awal", step 1 (S7d) | `location_slug` (required), the file | 400 file, header, delimiter, or Warehouse → `Alert` in step 1. 400 "Format CSV tidak valid" (an unquoted comma decimal, or a row with the wrong number of cells for the delimiter) → `Alert` in step 1 with the line of Messages. 413 file or rows over the limit → `Alert`. 400 `XLSX_NOT_SUPPORTED` (an `.xlsx` file renamed to `.csv`) → `Alert` in step 1 with the server text of Messages. 429 → toast with the rate text. Row errors do not go to an `Alert`: they show in the preview table. Changed for S7d on the live model (2026-12-02). Changed for S7d: ADR 0024 rules (2026-12-02): the `.xlsx` case is new | implemented (S7d branch) |
| Import "Saldo Awal", step 2 (S7d) | `import_id` | 404 foreign or expired preview → `Alert` "Pratinjau tidak ditemukan. Unggah file lagi." 409 lock held → `Alert` "Import untuk gudang ini sedang berjalan. Coba lagi nanti." 400 no valid row, 429, and the failed job: the rows of Messages (S7d, changed for S7d on the live model (2026-12-02)) | implemented (S7d branch) |

## States

Loading, empty, error, and no-permission states of each screen. A state that differs from `docs/DESIGN.md` is named.

| Screen | Loading | Empty | Error | No permission |
|---|---|---|---|---|
| Daftar | `TableSkeleton` in the table region | the three texts of "Screen design decisions" | `Alert` with the title "Stok gagal dimuat. Coba lagi." and "Coba Lagi"; the line below the title is "Periksa koneksi, lalu coba lagi.", and for a 429 it is "Terlalu banyak permintaan stok. Tunggu sebentar, lalu coba lagi." | no menu entry and a route guard without the read key |
| Ringkasan | `TableSkeleton` | "Belum ada item FG." or the search text | as Daftar | as Daftar |
| Riwayat Reject | `TableSkeleton` | "Belum ada dokumen reject." with no create action here. Search: "Tidak ada dokumen yang cocok dengan pencarian." | `Alert` "Riwayat reject gagal dimuat. Coba lagi." | no button, and the route guard needs the read key and the reject key |
| Dokumen reject | skeleton of the key facts | – (a missing document shows 404). The section Lampiran shows "Tidak ada lampiran." for a document with no file | `Alert` "Dokumen reject gagal dimuat. Coba lagi." | route guard as above (the read key and the reject key together). "Balik Dokumen" is hidden without the reverse key. Changed for S7b on the live model (2026-12-02) |
| Panel Adjust, Panel Reject | button busy while saving ("Menyimpan..."), also during the upload that follows the save | – | field messages, an `Alert`, or the uncertain outcome (DS-M07) after a lost answer (Adjust: section "Adjust panel texts"; Reject: the same pattern, one key per unchanged payload) | action hidden; the Adjust panel also hides "Simpan" for a user without the write key (FS01); the Reject panel hides "Simpan" for a user without the reject key. Changed for S7b on the live model (2026-12-02): a Warehouse list that is empty shows "Belum ada gudang untuk stok" in "Lokasi" |
| Confirmation "Balik Dokumen" | button busy ("Memproses...") | – | `Alert` in the dialog (Messages), or the uncertain outcome after a lost answer (DS-M07) | the button is hidden without the reverse key. New for S7b on the live model (2026-12-02) |
| Import page (S7d) | skeleton of the step; busy upload button; progress bar in step 3 | Preview with no valid row: the `Alert` "Tidak ada baris yang valid. Perbaiki file lalu unggah lagi." and "Jalankan Import" stays disabled (the server text for the same case is in Messages, `IMPORT_NO_VALID_ROWS`). A file with only empty QTY rows: "Semua baris kosong. Isi kolom QTY lalu unggah lagi." | `Alert` with a retry for a failed preview reload or status poll ("Pratinjau tidak dapat dimuat", "Status impor tidak dapat dimuat"); a failed job shows its reason and the rows already posted (the `Alert` "Import gagal" with the `failed_reason` of Messages, the counts line, and the rows of the status) | route guard without the write key; the import link of the "Lainnya" menu is hidden. Changed for S7d on the live model (2026-12-02): the step 1 states are: busy file picker while the preview loads ("Memproses file..."), the `Alert` of a refused file (Messages), and the empty Warehouse list (no live STANDARD Warehouse): the select shows "Belum ada gudang untuk stok" and "Pilih File" stays disabled until a Warehouse is picked |
| Tab "Stok" of Detail Gudang | as today | "Belum ada stok pada periode ini." and the search text, as today | as today (429 text as today) | tab hidden without `warehouse:stock:read` |

## Messages

| Case | Channel | Text |
|---|---|---|
| OUT above the balance | field "Qty" | The server message "Saldo GOOD di gudang ini <n>. Jumlah <m> melebihi saldo itu.", for example "Saldo GOOD di gudang ini 12. Jumlah 20 melebihi saldo itu." The web shows it as it is (`apps/api/src/lib/item-stock-ledger.ts`, `insufficient`). <n> is the balance that limits the OUT. For a later-month limit, <n> is the smallest balance of the month and the later months. <m> is the requested Qty. FG numbers are whole; RM numbers have up to two decimals. Changed by S7c1: see Messages (S7c1), field text "Melebihi stok tersedia (Tersedia: n)". |
| Ringkasan range over the maximum | field of the range picker | "Rentang bulan maksimal 12 bulan." The URL keeps the last valid range (`rangeLimitMessageOf`, DS-M02) |
| Report over the cap | `errorAtom` toast | "Data terlalu besar. Persempit filter; maksimal 50.000 baris." |
| Report rate limit | `errorAtom` toast | "Terlalu banyak permintaan laporan. Tunggu sebentar, lalu coba lagi." |
| Reject saved, attachment failed (any upload refusal: size, type, limit, storage) | `errorAtom` toast | "Dokumen reject tersimpan, tetapi lampiran gagal diunggah." The stock change stays, and the document page opens (AC97) |
| Reversal confirmation | `ConfirmDialog` | Changed for S7b on the live model (2026-12-02): "Balik dokumen IRJ-202611-00001?" with "Balik Dokumen" and "Batal"; the reason field has the label "Alasan" (the number format of `data.md`) |
| Reject: date after today (400 `STOCK_DATE_INVALID`) | field "Tanggal Kejadian" | "Tanggal tidak boleh melewati hari ini" (the server text, shown as it is). New for S7b on the live model (2026-12-02); AC98 |
| Reject: date older than the window (400 `STOCK_DATE_INVALID`) | field "Tanggal Kejadian" | "Tanggal kejadian maksimal 6 bulan ke belakang" (the server text, shown as it is). New for S7b on the live model (2026-12-02); AC98 |
| Reject: Warehouse not usable (400 `STOCK_LOCATION_INVALID`: QC Warehouse, "Dalam Perjalanan", or Trash) | field "Lokasi" | "Gudang tidak dapat dipakai untuk stok item" (the server text, as the Adjust panel shows it). New for S7b on the live model (2026-12-02); A26, AC17 |
| Reject: quantity above GOOD (400 `STOCK_INSUFFICIENT`) | field "Jumlah Reject" | The server message "Saldo GOOD di gudang ini <n>. Jumlah <m> melebihi saldo itu.", for example "Saldo GOOD di gudang ini 10. Jumlah 11 melebihi saldo itu." (`item-stock-ledger.ts:60-64`). AC17. Changed by S7c1: see Messages (S7c1), field text "Melebihi stok tersedia (Tersedia: n)". |
| Attachment: file above 50 MB (web check before "Simpan") | text under the field "Lampiran" | "File terlalu besar. Maksimal 50 MB." The server answers 413 `DOCUMENT_FILE_TOO_LARGE` for a client that skips the check; the panel then shows the toast "Dokumen reject tersimpan, tetapi lampiran gagal diunggah." AC97 |
| Attachment: type not PDF, JPEG, PNG, or WebP (web check before "Simpan") | text under the field "Lampiran" | "File harus PDF, JPEG, PNG, atau WebP." The server also checks the content (`DOCUMENT_FILE_INVALID`). AC97 |
| Reversal: stale version (409 `STALE_VERSION`) | `Alert` in the dialog | "Dokumen berubah. Muat ulang." |
| Reversal: document already reversed (409 `STOCK_DOCUMENT_REVERSED`) | `Alert` in the dialog | "Dokumen ini sudah dibalik. Muat ulang." AC17 |
| Reversal: REJECT balance below the quantity (400 `STOCK_INSUFFICIENT`) | `Alert` in the dialog | The server message "Saldo REJECT di gudang ini <n>. Jumlah <m> melebihi saldo itu." |
| Reversal: Warehouse in Trash (400 `STOCK_LOCATION_INVALID`) | `Alert` in the dialog | "Gudang pada dokumen ini ada di Sampah. Pulihkan gudang lebih dulu, lalu balik dokumen." The web maps the code for this action. New for S7b on the live model (2026-12-02); AC96 |
| Reversal: item in Trash (404 `STOCK_ITEM_NOT_FOUND`) | `Alert` in the dialog | "Item pada dokumen ini ada di Sampah. Pulihkan item lebih dulu, lalu balik dokumen." The web maps the code for this action. New for S7b on the live model (2026-12-02); AC96 |
| Reject, reversal, or upload rate limit (429) | `errorAtom` toast | "Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi." The web maps the English limiter text. AC41 |
| Reject: answer of "Simpan" lost (uncertain, DS-M07) | `MutationOutcomeNotice` in the Reject panel | Changed for S7b on the live model (2026-12-02), DESIGN r1 D2-F2: title "Status penyimpanan belum pasti", text "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali." (the wording of `docs/DESIGN.md` DS-M07, unchanged), buttons "Periksa Data" and "Kirim Ulang". The panel stays open and its fields are read only. "Kirim Ulang" sends the same payload with the same `idempotency_key`; the server answers 200 with the first document when the first request had committed (`api.md` → Behavior rules). "Periksa Data" opens Riwayat Reject (`/warehouse/item-stock/fg/reject`) in a new browser tab, so the panel and its key stay (README AC17, AB21) |
| Reject: close while uncertain | `ConfirmDialog` | Changed for S7b on the live model (2026-12-02): "Tutup tanpa memastikan status?", description "Periksa Riwayat Reject sebelum mencatat reject lagi agar tidak ganda.", buttons "Tutup" and "Batal" (the question and the verbs of DS-M07; only the description names the reject) |
| Reject: another row holds an unconfirmed reject | `MutationOutcomeNotice` in the Reject panel | Changed for S7b on the live model (2026-12-02): title "Status penyimpanan belum pasti", text "Reject <sku> belum dipastikan. Buka Reject item itu untuk memastikan lebih dulu." The fields are read only |
| Reject: panel closed with an unconfirmed reject (DS-M07) | `MutationOutcomeNotice` above the tabs of the FG screen | Changed for S7b on the live model (2026-12-02): title "Status penyimpanan belum pasti", text "Reject <sku> belum dipastikan. Periksa Riwayat Reject untuk memastikan." The notice stays until the user reopens the panel of that item or reloads the page |
| Balik Dokumen: answer lost (uncertain, DS-M07) | `MutationOutcomeNotice` in the confirmation | Changed for S7b on the live model (2026-12-02): title "Status penyimpanan belum pasti", text "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali." (DS-M07, unchanged), buttons "Periksa Data" and "Kirim Ulang". The field "Alasan" is read only. "Kirim Ulang" sends the same payload with the same `idempotency_key` and the same `expected_version`; a committed first request answers 200 with the first reversal, also after the version changed (`api.md` → Behavior rules, L363). "Periksa Data" reloads the document behind the dialog; when the document shows the status "Dibalik" and the link to its reversal, the dialog closes |
| Balik Dokumen: close while uncertain | `ConfirmDialog` | Changed for S7b on the live model (2026-12-02): "Tutup tanpa memastikan status?", description "Periksa status dokumen sebelum membalik lagi agar tidak ganda.", buttons "Tutup" and "Batal" |
| Balik Dokumen: dialog closed with an unconfirmed reversal (DS-M07) | `MutationOutcomeNotice` above the key facts of the document page | Changed for S7b on the live model (2026-12-02): title "Status penyimpanan belum pasti", text "Pembalikan <No. Dokumen> belum dipastikan. Muat ulang halaman untuk memastikan." with the button "Muat Ulang" |
| Close a changed panel | dialog | "Buang perubahan?" with "Buang" and "Batal" |
| Kosongkan Sampah, some Warehouses kept (BR48) | toast (`notificationAtom`) | "1 gudang dihapus permanen. 1 gudang tetap di Sampah karena punya riwayat stok item." (the numbers come from `deleted` and `skipped`) |
| Kosongkan Sampah, a delete reaches the foreign key (backstop) | `errorAtom` toast | "Gudang punya riwayat stok item" |
| Import file over 5 MiB or 10,000 rows | `Alert` in step 1 | "Berkas terlalu besar. Maksimal 5 MB dan 10.000 baris." |
| Import file is an `.xlsx` file renamed to `.csv` (`XLSX_NOT_SUPPORTED`) | `Alert` in step 1 | "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV." The web shows the server message as it is (`api.md` → Import messages). Changed for S7d: ADR 0024 rules (2026-12-02); AC91 |
| Import header wrong | `Alert` in step 1 | "Header harus SKU dan QTY. Kolom lain tidak boleh ada." (changed for S7d on the live model (2026-12-02): replaced by the delimiter text below) |
| Row: unknown SKU | row error | "SKU tidak dikenal." |
| Row: SKU of the other type | row error | "SKU bukan item FG." or "SKU bukan item RM." |
| Row: item in Trash | row error | "Item ada di Sampah." |
| Row: SKU twice | row error on each row | "SKU muncul lebih dari satu kali di berkas." |
| Row: QTY is not a number (letters, an exponent, a space inside) | row error | "Jumlah bukan angka. Pakai angka saja, contoh 12 atau 2,5." Changed for S7d on the live model (2026-12-02): the old single text is replaced by one text per cause (BR42, A23). Wording rule: the user word is "Jumlah", never "Qty" (`ux-writing.md:16`); the column name `QTY` stays in the file and in the help text |
| Row: QTY with a plus or minus sign | row error | "Jumlah tidak boleh pakai tanda plus atau minus." |
| Row: QTY is 0 | row error | "Jumlah harus lebih dari 0." |
| Row: QTY with two or more separators ("1.000,5", "1.000.000") | row error | "Jumlah punya lebih dari satu pemisah. Jangan pakai pemisah ribuan." |
| Row: FG QTY with a separator ("2,5", "1.000") | row error | "Jumlah FG harus bilangan bulat, tanpa titik atau koma." |
| Row: RM QTY with more than 2 digits after the separator ("2,505", "1.000") | row error | "Jumlah RM paling banyak 2 angka di belakang pemisah." |
| Row: QTY above the range | row error | "Jumlah terlalu besar." |
| Row: the item went to Trash before the execute | failed row in step 4 | "Item ada di Sampah." (the same text as the preview row) |
| Row: the Warehouse went to Trash before the execute | failed row in step 4 | "Gudang tidak dapat dipakai." |
| Import file with the wrong format (`IMPORT_FILE_INVALID`: an unquoted comma decimal, a row with the wrong number of cells for the delimiter) | `Alert` in step 1 | "File CSV tidak valid. Di file berkoma, tulis desimal koma pakai tanda kutip: "2,5". Atau simpan file dengan pemisah titik koma." |
| Import header with another delimiter or a wrong column (`IMPORT_HEADER_INVALID`) | `Alert` in step 1 | "Header harus SKU dan QTY, dipisah koma atau titik koma. Kolom lain tidak boleh ada." (replaces the "Header wrong" text above). When the server names the first offending column, the message ends with " Kolom tidak dikenal: <NAMA>.", for example "Header harus SKU dan QTY, dipisah koma atau titik koma. Kolom lain tidak boleh ada. Kolom tidak dikenal: NOTE." The web shows the server message as it is (`api.md` → Import messages; AC71; ARC interpretation c) |
| Import file empty or with a header and no data row (`IMPORT_FILE_EMPTY`) | `Alert` in step 1 | "File kosong atau hanya berisi header". The web shows the server message as it is. The code is separate from `IMPORT_FILE_INVALID` (the row above), so the web tells the two cases apart by code (`api.md` → Error cases; ARC, design review r1) |
| Import with no valid row (`IMPORT_NO_VALID_ROWS`, the execute of a preview with `counts.valid` 0) | `Alert` in step 2 | "Tidak ada baris yang valid untuk diimpor." The button "Jalankan Import" is disabled in this case, so the user reaches this text only when the preview changed or a client skipped the check. The step 2 text "Tidak ada baris yang valid. Perbaiki file lalu unggah lagi." (States) stays for the disabled button |
| Import preview or status not found (`IMPORT_NOT_FOUND`) | `Alert` in step 2 (preview, reload, execute) or in step 3 (status) | Preview, reload, and execute: "Pratinjau tidak ditemukan. Unggah file lagi." Status: "Status impor tidak ditemukan atau sudah kedaluwarsa." Both come from the server |
| Import already running for the Warehouse (`IMPORT_IN_PROGRESS`) | `Alert` in step 2 | "Import untuk gudang ini sedang berjalan. Coba lagi nanti." |
| Row: empty QTY, skipped | the column "Keterangan" of the preview table | "Jumlah kosong, dilewati." The API sends `message` null for this row (`api.md` → Response shapes); the web shows this fixed text for a row with `result` `SKIPPED` and no message. A skipped row with a message (a BR43 skip in the worker) shows the server message |
| Job failed, final (`state` `FAILED`, step 3 and step 4) | `Alert` (destructive) with the title "Import gagal", the counts line, and the link "Kembali ke Daftar" | `failed_reason` from the server: "Import gagal diproses. Baris yang sudah diposting tetap tersimpan. Hubungi admin jika masalah berlanjut." The counts line reads "<n> diposting, <n> dilewati, <n> gagal." and the rows of `rows[]` stay listed |
| Job failed, the preview expired during the job (`state` `FAILED`) | the same `Alert` | `failed_reason` from the server: "Pratinjau tidak ditemukan atau sudah kedaluwarsa." |
| Import status or preview reload rate limit (429) | `Alert` with a retry (the poll stops, FS08) | "Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi." (the same text as the import rate limit; the web maps the English limiter text) |
| Template above 10,000 live items | `errorAtom` toast | "Template tidak bisa dibuat: item aktif lebih dari 10.000." |
| Template rate limit | `errorAtom` toast | "Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi." (the same text as the import rate limit) |
| Row: the item has stock | row error and skip reason | "Item sudah punya stok di gudang ini. Pakai Adjust." |
| Import rate limit | `errorAtom` toast | "Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi." |
| Import done | step 4 text | "Saldo awal selesai. 2 diposting, 1 dilewati, 0 gagal." with a note when `state` is `DONE` and `failed` is above 0: "Baris yang gagal tampil di bawah dengan keterangannya." The note sits above the table of `rows[]` in step 4. It replaces the first text "Baris yang gagal tetap ada di Pratinjau dengan keterangannya.", which pointed to the Pratinjau although step 4 has no way back to it (user decision at the T21 screen check, 2026-12-02) Changed for S7d on the live model (2026-12-02): the three counts cover every data row, so diposting + dilewati + gagal = total (ARC interpretation a, SOP 30). A row with an error in the preview counts as gagal, and a row with an empty QTY counts as dilewati. A file with 5 error rows never reads "0 gagal". The counts come from the status response (`posted`, `skipped`, `failed`) |

## Known deviations kept

- The old stock screens (`/inventory/{fg,rm}/stock` and the reject dialogs) stay as they are until the last slice (README BR30). They keep inline filters and dialogs, a Known Deviation of `docs/DESIGN.md` → Known Deviations. `docs/DESIGN.md` needs no row for the new screens (plan T28).
- S7a built with these differences from the design sections above. None is a deviation from `docs/DESIGN.md`:
  - Daftar has no HOLD column. HOLD shows only in the tab "Stok" of Detail Gudang, when a row on the page is held (`tab-section.tsx`).
  - The FG row action is one direct button "Adjust Stok", not "Adjust" (AC60 wording).
  - The "Lainnya" menu shows only below `xl` in S7a and holds the reload. "Import Saldo Awal" joins it with the import (S7d). Changed for S7d on the live model (2026-12-02): both tabs pass `manageData`, so the button shows at every width for a user with the write key (Screen design decisions → Table toolbar).
  - The reload button reads "Muat Ulang Daftar" on both tabs.
  - The 429 text of the reports ("Terlalu banyak permintaan laporan. Tunggu sebentar, lalu coba lagi.") is mapped on the web, because the limiter answers in English (AC54).
  - The panel texts of the Adjust panel are in "Adjust panel texts" above.

## S7c1 delta: transfer on items, GOOD only (implemented)

Written by SA on 2026-12-04 (`feature-design` step 6 part A). Requirements: README BR11, BR12, BR30, BR31, BR49–BR56; AC12, AC14, AC33, AC99–AC111, AC122. Design answers: README → Clarifications → Session 2026-12-04 (S7c v2), design Q1 and Q2. Plan: planned. A screen or text that this section does not name keeps its current design: this file, [item stock live ui.md](../item-stock-live/ui.md), and [transfer ui.md](../transfer/ui.md) → UI revision 2026-12-01. ARC fills the cells marked "ARC" (endpoint and field names) in `api.md`.

### Screen design decisions (frontend-design, 2026-12-04)

These decisions come before the Elements tables (L326).

| Screen | Decision | Rules |
|---|---|---|
| Transfer list | Floorplan: list report, unchanged. A document made before S7c1 (old FG or RM stock) shows a muted badge "Stok lama" next to its number. It keeps its existing actions until it ends or is cancelled (A30). The filter "Jenis" (FG, RM) stays | DS-F01; README BR49, A30 |
| Transfer create and edit | Floorplan: wizard, unchanged (Informasi → Barang → Ringkasan). "Jenis barang" (FG or RM item type) is required and starts empty, with the placeholder "Pilih jenis barang". The source, the destination, and the step Barang stay disabled until the user chooses it. No stock domain field exists | DS-F05; README BR12, BR49; weak point 3 |
| Step Barang | The item picker lists active items of the chosen type with "Tersedia" (GOOD) at the source. The condition is Good only: a fixed "Good" label, no condition select. Under each quantity input: "Tersedia: n". The client warns above Tersedia; the server decides | README BR50, BR56 |
| Transfer detail | Floorplan: object page, unchanged. The section Barang adds the column "Dipesan" per line. A secondary action "Kurangi reservasi" shows before Send when the user holds `warehouse:transfer:write` and the source Warehouse scope. It opens the dialog "Kurangi reservasi". The next step stays the only primary action | DS-B01–B05; README BR54; design Q2 |
| Dialog "Kurangi reservasi" | Dialog, not a side panel: one action on one document with a short form. A table of lines with "Barang", "Dipesan", "Disiapkan", and the input "Dipesan baru" (starts at Dipesan). One required textarea "Alasan". Buttons "Batal" and "Simpan" (primary). Field errors show under each input | DS-F04, DS-M03; README BR54 |
| Prepare page | The column "Dipesan" shows next to "Diminta". The input "Disiapkan" accepts at most Dipesan | README BR52 |
| Item stock Daftar | A column group "Good" with "Saldo", "Dipesan", and "Tersedia". When Kurang is above 0, the Tersedia cell shows a small red second line "Kurang n". Reject, Hold (when shown), Total, and the per-Warehouse cells stay. The values follow the filter "Lokasi": one Warehouse, or the sum over the listed Warehouses, where Tersedia and Kurang add the value of each Warehouse (README BR51 is per Warehouse). The CSV and the Print PDF carry the flat columns "Good", "Good Dipesan", "Good Tersedia", "Good Kurang" | DS-G02, DS-G03; README BR55; design Q1 |
| Detail Gudang tab "Stok" | The same column group "Good" as the Daftar, for this Warehouse | README BR55 |
| Adjust side panel, mode "Keluar" | Under "Qty": "Tersedia: n" (GOOD at the chosen location). A quantity above it gets the server error | README BR53 |
| Reject side panel (FG) | Under "Qty": "Tersedia: n" (GOOD at the chosen location) | README BR53 |
| Row order (Daftar, Detail Gudang tab, Ringkasan, Daftar report) | Rule for rows, not columns. FG rows: item name A–Z, case-insensitive. Inside one name, the Forecast category rank: EXT or parfum at normal size 1, EXT or parfum at 2 ml 2, atomizer 3, 15 ml 4, other 5, display or tester 6. Then size descending, then parfum before EXT, then SKU. RM rows: category name A–Z, then item name, then SKU. The default sort key is `group`. The user can still sort by SKU or name. Source: `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts:67-98` | decision k (`docs/plans/2026-12-04-item-stock-s7c1.md`); api.md S7c1 delta; T31, T33 |

### Screen flow (S7c1 delta)

Entry points: Staf Gudang opens "Transfer Stok" or "Stok Finish Goods" / "Stok Raw Material"; Kepala Gudang opens "Transfer Stok" from "Perlu Tindakan Saya".

```mermaid
flowchart LR
  list["Transfer Stok"] -->|"Buat Transfer Stok"| form["Informasi → Barang → Ringkasan"]
  list -->|"Nomor"| detail["Detail transfer"]
  form -->|"Simpan Draf / Ajukan"| detail
  detail -->|"Kurangi reservasi"| reduce["Dialog Kurangi reservasi"]
  reduce -->|"Simpan"| detail
  detail -->|"Batalkan"| cancel["Dialog Batalkan"]
  cancel -->|"Batalkan transfer"| detail
  detail -->|"Siapkan barang"| prepare["Siapkan barang"]
  prepare -->|"Simpan"| detail
  stock["Stok FG / RM, tab Daftar"] -->|"Adjust Stok"| adjust["Panel Adjust"]
```

### Elements: Transfer create and edit, step Informasi

```wireframe
Kembali | Transfer Stok Baru
1 Informasi Transfer → 2 Barang → 3 Ringkasan
Jenis barang (Pilih jenis barang) | Gudang asal @muted | Gudang tujuan @muted | Catatan
Kembali | Simpan Draf | Lanjut @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Jenis barang" | FG, RM; empty at start | form state; sent as the item type of the document (ARC) | `warehouse:transfer:write` | AC33, AC99 |
| "Gudang asal", "Gudang tujuan" | live STANDARD Warehouses in scope, "Dipasok dari" route | `GET /api/app/warehouse/transfer/warehouse-options` | any transfer key, source scope | AC14 |

### Elements: Transfer create and edit, step Barang

```wireframe
2 Barang
Cari SKU atau nama
SKU | Nama | Kondisi (Good) | Tersedia | Qty @table
FO-AAA | Fragrance A | Good | 10 | [6] Tersedia: 10
Kembali | Simpan Draf | Lanjut @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item picker | item id, SKU, name, GOOD Tersedia at the source (ARC field name) | `GET /api/app/warehouse/transfer/item-options` (ARC: item stock source, GOOD only) | `warehouse:transfer:write` | AC99, AC111 |
| Line | item, fixed condition Good, quantity; "Tersedia: n" under the input | form state | – | AC101, AC102 |
| "Simpan Draf", "Ajukan" | the item type, source, destination, notes, lines (item, quantity) | `POST /api/app/warehouse/transfer`, `PUT /api/app/warehouse/transfer/:slug`, `POST …/:slug/submit` | `warehouse:transfer:write` | AC101, AC102, AC103 |

### Elements: Transfer detail

```wireframe
Kembali | TRF-202612-00002 | Draf | Cetak
Gudang asal → Gudang tujuan | Raw Material
Langkah berikutnya | Ajukan draft @primary
Kurangi reservasi | Batalkan @muted
Barang | Penerimaan | Selisih | Riwayat
SKU | Nama | Kondisi | Diminta | Dipesan | Disiapkan | Dikirim @table
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Badge "Stok lama" | old-stock marker of the document (ARC) | `GET /api/app/warehouse/transfer/:slug` | any transfer key | AC100 |
| Section Barang | SKU, name, condition, requested, Dipesan (reserved, ARC field name), prepared, sent, received | `GET /api/app/warehouse/transfer/:slug` | any transfer key | AC105, AC108 |
| "Kurangi reservasi" | – | opens the dialog; hidden without the permission or the scope, and after Send | `warehouse:transfer:write`, source scope | AC108, AC109 |
| "Batalkan" | reason | `POST /api/app/warehouse/transfer/:slug/cancel` | `warehouse:transfer:write`, source scope | AC106 |
| Riwayat | each reservation reduction with actor, reason, old and new values | `GET /api/app/warehouse/transfer/:slug` (ARC) | any transfer key | AC108 |

### Elements: Dialog "Kurangi reservasi"

```wireframe
Kurangi reservasi — TRF-202612-00002
Barang | Dipesan | Disiapkan | Dipesan baru @table
FO-AAA | 8 | 5 | [6]
Alasan * [ ]
Batal | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line table | item, Dipesan, prepared; input new Dipesan (from prepared to Dipesan − 1, or unchanged) | form state | – | AC108, AC109 |
| "Alasan" | reason, required | form state | – | AC108 |
| "Simpan" | each changed line with its new Dipesan, the reason | ARC: a new write on the transfer resource | `warehouse:transfer:write`, source scope | AC108, AC109 |

### Elements: Prepare page (changed)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line | requested, Dipesan, input prepared (at most Dipesan) | `POST /api/app/warehouse/transfer/:slug/prepare` | `warehouse:transfer:prepare`, source scope | AC105 |

### Elements: Item stock Daftar and Detail Gudang tab "Stok" (changed)

```wireframe
Stok Raw Material @primary
Daftar | Ringkasan
Cari SKU atau nama | Filter
Item RM (n) | Muat Ulang @muted | Kolom @muted | CSV | Print PDF
SKU | Nama | Good: Saldo | Good: Dipesan | Good: Tersedia | Reject | Total | Aksi @table
FO-AAA | Fragrance A | 10 | 8 | 2 | 3 | 13 | Adjust Stok
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Group "Good" in the Daftar | GOOD balance, GOOD Dipesan, GOOD Tersedia, GOOD Kurang (ARC field names) | `GET /api/app/warehouse/item-stock/{fg,rm}` | `warehouse:item-stock:{fg,rm}:read` | AC110 |
| "CSV", "Print PDF" | the same four GOOD values as flat columns | `POST /api/app/warehouse/item-stock/{fg,rm}/report/csv`, `…/report/print` | `warehouse:item-stock:{fg,rm}:read` | AC110 |
| Group "Good" in the Detail Gudang tab | the same values for this Warehouse | `GET /api/app/warehouse/:slug/item-stock` | `warehouse:stock:read`, Warehouse scope | AC110 |
| Adjust panel, mode "Keluar": "Tersedia: n" | GOOD Tersedia at the chosen location | `POST /api/app/warehouse/item-stock/{fg,rm}/adjust` | `warehouse:item-stock:{fg,rm}:write` | AC107 |
| Reject panel: "Tersedia: n" | GOOD Tersedia at the chosen location | the existing reject endpoint (Reject side panel above) | `warehouse:item-stock:fg:reject` | AC107 |

### Permission matrix (S7c1 delta)

Role × action. Each role lists the keys it holds; Warehouse scope applies as in ADR 0008. A user holds the keys of several columns at once.

| Action (permission) | Pembaca transfer (`transfer:read`) | Pembuat transfer (`transfer:read`, `transfer:write`) | Penyiap (`transfer:prepare`) | Pembaca stok item (`item-stock:{fg,rm}:read`) | Penyesuai stok item (`…:read`, `…:write`) |
|---|---|---|---|---|---|
| Open the transfer list (`transfer:read`) | allow | allow | deny | deny | deny |
| Open a transfer detail with "Dipesan" (any transfer key) | allow | allow | allow | deny | deny |
| Create and edit an item transfer draft (`transfer:write`, source scope) | deny | allow | deny | deny | deny |
| "Kurangi reservasi" (`transfer:write`, source scope) | deny | allow | deny | deny | deny |
| "Batalkan" (`transfer:write`, source scope) | deny | allow | deny | deny | deny |
| Prepare with the Dipesan cap (`transfer:prepare`, source scope) | deny | deny | allow | deny | deny |
| See the group "Good" on the Daftar, CSV, Print PDF (`item-stock:{fg,rm}:read`) | deny | deny | deny | allow | allow |
| Adjust "Keluar" with "Tersedia: n" (`item-stock:{fg,rm}:write`) | deny | deny | deny | deny | allow |

### Messages (S7c1)

| Situation | Channel | Indonesian text |
|---|---|---|
| A line above Tersedia at save | field error on the quantity | "Melebihi stok tersedia (Tersedia: {n})" |
| A REJECT or HOLD line in a request | form error | "Saat ini transfer hanya untuk kondisi Good" |
| New Dipesan below Disiapkan | field error | "Tidak boleh kurang dari jumlah disiapkan ({n})" |
| New Dipesan not below Dipesan on every line | form error | "Isi minimal satu Dipesan baru yang lebih kecil" |
| Missing reason | field error | "Alasan wajib diisi" |
| Reduction saved | toast | "Reservasi dikurangi" |
| Prepared above Dipesan | field error | "Melebihi jumlah dipesan ({n})" |
| Adjust Keluar or reject above Tersedia | field error | "Melebihi stok tersedia (Tersedia: {n})" |
| Submit with Dipesan 0 on every line | Alert on the detail; the step "Ajukan" is hidden | "Tidak ada barang yang dipesan. Ubah draf atau batalkan." |
| Edit of a document made before S7c1 | Alert on the edit page | "Dokumen stok lama tidak dapat diubah. Batalkan dokumen ini lalu buat transfer baru." |

### States (S7c1)

| Screen | Empty | Loading | Error |
|---|---|---|---|
| Step Barang | Before "Jenis barang" and the source: "Pilih jenis barang dan gudang asal dulu". No item with Tersedia above 0: "Tidak ada stok Good tersedia di gudang ini" | skeleton rows | load error Alert with "Muat ulang" |
| Dialog "Kurangi reservasi" | – | "Simpan" busy, inputs disabled | the server error maps to its field or the form Alert; the dialog stays open |

## S7c2 delta: opname on items, freeze, shortage hold (implemented)

Plan: [2026-12-04-item-stock-s7c2](../../../plans/2026-12-04-item-stock-s7c2.md) (approved 2026-12-04, start bundle, mode 1; implemented on `feature/item-stock-s7c2`, tracks merged at `b11b5be3f`).

Written by SA on 2026-12-04 (`feature-design` step 6 part A). Requirements: README BR8, BR13, BR30, BR31, BR57–BR64; AC9, AC15, AC34, AC112–AC123. Design answers: README → Clarifications → Session 2026-12-04 (S7c2), design Q1–Q5. Plan: [2026-12-04-item-stock-s7c2](../../../plans/2026-12-04-item-stock-s7c2.md). A screen or text that this section does not name keeps its current design: [stock opname ui.md](../stock-opname/ui.md), [transfer ui.md](../transfer/ui.md), and the S7c1 delta of this file. ARC fills the cells marked "ARC" (endpoint and field names) in `api.md`. Every new opname is an item opname. An old opname (before S7c2) shows the muted badge "Stok lama" and keeps its actions (A30).

Two points that the first draft left open are settled from existing rules (SA, 2026-12-04):

1. An item opname has no month key (ADR 0023; ADR 0025 → Domain isolation: `stock_period` is null for ITEM). The Plan dialog and Edit plan drop "Periode stok". The header shows no "Periode stok" or "Bulan hitung". The list shows "–" in the column "Periode stok" for an item opname; the filter stays for old opnames.
2. In a returned round ("Sedang dihitung" after "Kembalikan"), a change to a row that already had a count is a correction (BR59). The save bar of "Simpan hitungan" then shows the required "Alasan koreksi". "Terapkan" in the Upload CSV dialog shows the same required field when the file changes such a row. ARC names the request fields.

### Screen design decisions (frontend-design, 2026-12-04)

These decisions come before the Elements tables (L326).

| Screen | Decision | Rules |
|---|---|---|
| Opname list | Floorplan: list report, unchanged. An old opname shows the muted badge "Stok lama" next to its number. It keeps its actions (A30). The Plan dialog and Edit plan drop "Periode stok" (settled point 1). The column "Periode stok" shows "–" for an item opname | DS-F01; README BR49, A30; ADR 0025 |
| Opname detail, item opname | Floorplan: object page, unchanged. The item table shows SKU first (bold), then name, item type (only when the opname has FG and RM items), and count. After the first "Selesai hitung", it adds system qty, difference, %, tolerance badge, and "Hitungan awal" (only when a row has a correction). Rows use the `group` order | DS-B01–B05; README BR58, BR59, BR64; AC123 |
| Header actions per status | One primary action per status. "Approve" shows to every holder of `warehouse:opname:approve`, the PJ included. "Kembalikan" stays for an approver who is not the PJ. "Koreksi hitungan" is secondary | DS-B01, DS-O; README BR60; design Q5 |
| Blind count | Before the first "Selesai hitung", no system qty, difference, %, or tolerance filter appears anywhere. This includes the dialog "Tambah barang" and its item options | README BR13; L414 |
| Count correction | Mode edit massal with one reason. "Koreksi hitungan" turns the count column into inputs. A sticky bar holds the changed-row count, one required "Alasan koreksi", "Batal", and "Simpan koreksi" (primary) | DS-M03; design Q1; README BR59 |
| Riwayat koreksi | A section below the table, like "Riwayat keputusan". It shows one row per changed row | design Q1; README BR59 |
| Dialog "Tambah barang" | Dialog, not a side panel: one item picker and one required count. It opens from the table toolbar | DS-F04, DS-M03; design Q2; README BR13 |
| Count CSV | The template lists SKU in `group` order. The Upload CSV dialog stays in "Sedang dihitung". In a returned round, "Terapkan" asks "Alasan koreksi" when the file changes a counted row (settled point 2) | README BR62, BR64 |
| Confirm texts | "Mulai hitung" names the frozen stock. "Posting" and "Approve" name the GOOD stock. Neither text names a month | README BR7, BR8, BR58 |
| Transfer list | Yellow badge "Ditahan" next to the status for a held transfer | design Q3; README BR61; AC117 |
| Transfer detail | Two Alerts: the hold (warning) and the freeze (info). Frozen and held steps are hidden (`next_steps` reason `WAREHOUSE_FROZEN` or `BOOKING_SHORTAGE`). "Kurangi reservasi" and "Batalkan" stay | design Q3, Q4; README BR57, BR61 |
| Detail Gudang | Info Alert while an opname of either domain is active (`active_opname`), with a link to `/warehouse/stock-opname/$slug`, the one detail route of both domains | design Q4; README BR8 |
| Adjust, reject, import Saldo Awal | Stay visible. A 409 `STOCK_WAREHOUSE_FROZEN` shows the server message in the panel or the wizard | design Q4; README AB5, AC9 |

### Screen flow (S7c2 delta)

Entry points: the PJ and the planner open an opname from "Stock Opname"; a user opens a transfer from "Transfer Stok" or from the Warehouse detail.

```mermaid
flowchart LR
  list["Stock Opname list"] -->|"Nomor"| detail["Detail opname item"]
  detail -->|"Mulai hitung, Posting, Approve"| confirm{{"Dialog konfirmasi"}}
  confirm -->|"Konfirmasi"| detail
  detail -->|"Koreksi hitungan"| edit["Mode koreksi"]
  edit -->|"Simpan koreksi"| detail
  detail -->|"Tambah barang"| add{{"Dialog Tambah barang"}}
  add -->|"Tambah"| detail
  detail -->|"Upload CSV"| upload{{"Upload CSV dialog"}}
  upload -->|"Terapkan"| detail
  detail -->|"Kembalikan, Batalkan"| note{{"Dialog catatan"}}
  wh["Detail Gudang"] -->|"Link opname aktif"| detail
  transfer["Transfer Stok"] -->|"Nomor"| tdetail["Detail transfer"]
```

### Elements: Opname list (changed)

```wireframe
Stock Opname @primary
Cari nomor | Gudang | Status | Periode stok | Rencanakan Opname @primary
SO-202611-00001 | Stok lama @muted | Selesai dihitung
Table @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Badge "Stok lama" | muted badge next to `document_number` for an opname made before S7c2 (ARC: marker field) | open → `/warehouse/stock-opname/$slug` | `warehouse:opname:read` | – |

### Elements: Opname detail, item opname (changed)

```wireframe
Kembali ke Daftar @muted
SO-202612-00002 | Sedang dihitung @primary | Batalkan @danger
Gudang | Tanggal jadwal | PJ SO | Toleransi
Ringkasan: Item | Sudah dihitung | Di luar toleransi | Akurasi
Cari SKU atau nama | Belum dihitung | Unduh template | Upload CSV | Simpan hitungan | + Tambah barang
Table @table
SKU | Nama | Jenis | Hitungan | Sistem | Selisih | % | Toleransi | Hitungan awal @table
Riwayat koreksi
Riwayat keputusan
```

Header actions per status (item opname). At most one primary action (DS-B01). A hidden action is absent, not disabled (DS-O):

| Status | Primary | Other actions | Shown to |
|---|---|---|---|
| Direncanakan | Mulai hitung (from `scheduled_on`; before it, disabled with "Bisa dimulai mulai <tanggal>") | Edit plan, Batalkan | Mulai hitung: the PJ. Edit plan and Batalkan: a write holder (the PJ or a planner) |
| Sedang dihitung | Selesai hitung | Batalkan | the PJ; Batalkan also an approver |
| Selesai dihitung | Posting | Koreksi hitungan, Batalkan | the PJ with write; Batalkan also an approver |
| Menunggu approval | Approve | Koreksi hitungan, Kembalikan, Batalkan | Approve: every approve holder, the PJ included. Koreksi hitungan: the PJ with write. Kembalikan: an approver who is not the PJ. Batalkan: the PJ or an approver |
| Diposting, Dibatalkan | – | – | – |

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | `document_number`, `status`, `warehouse.name`, `scheduled_on`, `pj.name`, `tolerance_pct`, `started_at`, `posted_at`, `cancel_reason` | load → `GET /api/app/warehouse/stock-opname/:slug` (ARC: item marker) | `warehouse:opname:read` | – |
| "Mulai hitung" | confirm: "Mulai hitung SO-…? Stok Gudang <nama>, untuk item dan stok lama, dibekukan sampai SO diposting atau dibatalkan. Stok Dipesan ikut disimpan." Button "Mulai hitung" | `POST .../:slug/start`; 409 → error toast with the server message | `warehouse:opname:write`, PJ | AC121, AC114 |
| Ringkasan | `item_count`, `counted_count`; after the first "Selesai hitung": `outside_count`, `accuracy_pct` | – | `warehouse:opname:read` | – |
| Item table | `sku` (first, bold), `name`, item type (only when FG and RM; ARC field name), `counted_qty`; after the first "Selesai hitung": `system_qty`, `difference`, `difference_pct`, `within_tolerance` (badge "Dalam toleransi" / "Di luar toleransi"), `initial_counted_qty` ("Hitungan awal", only when a row has a correction) | load → `GET .../:slug/items` (infinite, virtual) | `warehouse:opname:read` | AC123, AC114, AC115 |
| Cari, Hanya di luar toleransi, Belum dihitung | the tolerance filter shows only after the first "Selesai hitung" | `search`, `outside_only`, `uncounted_only` → same endpoint | `warehouse:opname:read` | AC120 |
| Simpan hitungan | count of changed rows; in "Sedang dihitung" only. A changed row shows "Belum disimpan". In a returned round, a change to a counted row adds the required "Alasan koreksi" to the save bar (settled point 2; BR59) | `PUT .../:slug/counts` (ARC: reason field); 422 → the row field | `warehouse:opname:write`, PJ | AC34, AC115 |
| Unduh template | CSV: `sku` in `group` order, empty `counted_qty` | `GET .../:slug/count-template` (ARC: item variant) | `warehouse:opname:write` | AC119, AC123 |
| Upload CSV | unchanged: → Upload CSV dialog (in "Sedang dihitung" only) | `POST .../:slug/counts/preview`, then `PUT .../:slug/counts` (ARC: item variant) | `warehouse:opname:write`, PJ | AC119 |
| "Tambah barang" | → dialog "Tambah barang" (table toolbar) | – | `warehouse:opname:write`, PJ | AC15, AC34 |
| "Koreksi hitungan" | → edit mode (section below) | – | `warehouse:opname:write`, PJ | AC115 |
| "Selesai hitung" | blocked while rows are unsaved: "Simpan hitungan dulu." Confirm: "Selesai hitung SO-…? Saldo sistem dan selisih akan tampil." | `POST .../:slug/finish`; 422 → Alert with the uncounted items | `warehouse:opname:write`, PJ | AC115 |
| "Posting" | confirm: "Posting SO-…? Selisih <n> item masuk ke stok GOOD sekarang." One `idempotency_key` per dialog open, reset after success (FS10) | `POST .../:slug/post` | `warehouse:opname:write`, PJ | AC114 |
| "Approve" | confirm: "Approve dan posting SO-…? Selisih <n> item masuk ke stok GOOD sekarang. <n> item di luar toleransi." One `idempotency_key` per dialog open (FS10) | `POST .../:slug/approve` | `warehouse:opname:approve`; the PJ included (BR60) | AC116 |
| "Kembalikan" | Note dialog, "Catatan" required | `POST .../:slug/return` | `warehouse:opname:approve`, not the PJ | AC116 |
| "Batalkan" | Note dialog, "Alasan" required, destructive button "Batalkan SO"; with unsaved counts: "Hitungan yang belum disimpan akan hilang." (DS-M03) | `POST .../:slug/cancel` | by status (table above) | – |
| Riwayat keputusan | `decisions`: `type` ("Approve" / "Dikembalikan"), `note`, `decided_by.name`, `decided_at` | – | `warehouse:opname:read` | AC116 |

Rules of the page:

1. Before the first "Selesai hitung", the page shows no system quantity, difference, %, accuracy, or tolerance filter (stock-opname BR10). Blind count applies to the dialog "Tambah barang" too.
2. Rows follow the `group` order of BR64. The page and the count template use the same order.
3. The page warns before it loses unsaved counts (DS-O).
4. Numbers align right (DS-T02). A negative difference shows with a minus sign.
5. A 409 `STOCK_OPNAME_STATUS_CONFLICT` reloads the header.

### Elements: Opname detail, correction mode

Mode edit massal. The mode starts with "Koreksi hitungan" in "Selesai dihitung" or "Menunggu approval".

```wireframe
Koreksi hitungan @muted
SKU | Nama | Hitungan awal | Hitungan @table
FO-AAA | Fragrance A | 8 | [10]
1 baris diubah | Alasan koreksi * [ ] | Batal @muted | Simpan koreksi @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Koreksi hitungan" | the count column becomes inputs: FG whole, RM two decimals | enter the mode; no request | `warehouse:opname:write`, PJ | AC115 |
| Sticky bar "{n} baris diubah" | count of changed rows | – | `warehouse:opname:write`, PJ | AC115 |
| "Alasan koreksi" | one reason for every changed row, required | form state | `warehouse:opname:write`, PJ | AC115 |
| "Simpan koreksi" | each changed row: `line_id`, `counted_qty` (the server reads the prior value), the shared `reason`, `idempotency_key`; status recalculated (COUNTED or WAITING_APPROVAL) | `POST .../:slug/corrections` | `warehouse:opname:write`, PJ | AC115 |
| "Batal" and leave | warning before leaving with unsaved changes: "Hitungan yang belum disimpan akan hilang." | – | – | AC115 |

After a save, the header and the table reload.

### Elements: Section "Riwayat koreksi"

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table "Riwayat koreksi" | `sku`, `name`, `before_qty` ("Hitungan sebelum"), `corrected_qty` ("Hitungan baru"), `reason` ("Alasan"), `actor.name` ("oleh"), `created_at` ("waktu"); one row per changed row; paged, 25 | `GET .../:slug/corrections` | `warehouse:opname:read` | AC115 |

### Elements: Dialog "Tambah barang"

```wireframe
Tambah barang @primary
Barang * [Cari SKU atau nama]
Hitungan * [ ]
Sistem: 12 @muted
Batal @muted | Tambah @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item picker | active items not yet listed, both types; shows SKU, name, and type | `GET .../:slug/item-options` (`cutoff_good_qty` is null during blind count) | `warehouse:opname:write`, PJ | AC15 |
| "Hitungan" | counted qty, required; FG whole, RM two decimals | form state | `warehouse:opname:write`, PJ | AC34 |
| "Sistem" | GOOD at cutoff, or 0; hidden during blind count | – | `warehouse:opname:write`, PJ | AC15 |
| "Tambah" | item id, counted qty, `idempotency_key` (one per dialog open, FS10) | `POST .../:slug/items` | `warehouse:opname:write`, PJ | AC15, AC34 |

### Elements: Transfer list (changed)

```wireframe
Transfer Stok
Cari nomor | Status | Jenis | + Buat Transfer Stok @primary
TRF-202612-00003 | Dalam Proses | Ditahan @warning
Table @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Badge "Ditahan" | yellow badge next to the status when the transfer is held (ARC: held field) | `GET /api/app/warehouse/transfer` | `warehouse:transfer:read` | AC117, AC118 |

### Elements: Transfer detail (changed)

```wireframe
Kembali | TRF-202612-00003 | Ditahan @warning | Cetak
Alert: Stok kurang setelah stock opname @warning
Alert: Gudang asal sedang stock opname SO-202612-00002. Langkah transfer ditahan sampai opname selesai. @muted
Langkah berikutnya: tidak tersedia
Kurangi reservasi | Batalkan @muted
Barang | Penerimaan | Selisih | Riwayat
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Alert hold | "Stok kurang setelah stock opname"; Kurang per item (SKU, `shortage_qty`); hint "Kurangi reservasi atau batalkan transfer ini." | `GET /api/app/warehouse/transfer/:slug` (ARC: `shortage_qty` per line) | any transfer key | AC117, AC118 |
| Alert freeze | "<Gudang> sedang stock opname <nomor SO>. Langkah transfer ditahan sampai opname selesai." Link to the opname (ARC: active opname field) | `GET /api/app/warehouse/transfer/:slug` | any transfer key | AC112, AC113 |
| Frozen steps | Hidden: every step when the source is frozen (Send included, BR57); Receive only when the destination is frozen | – | `warehouse:transfer:write`, source scope | AC112, AC113 |
| "Kurangi reservasi" | stays; dialog as in the S7c1 delta | ARC: S7c1 endpoint | `warehouse:transfer:write`, source scope | AC112 |
| "Batalkan" | stays; reason | `POST /api/app/warehouse/transfer/:slug/cancel` | `warehouse:transfer:write`, source scope | AC112 |

### Elements: Detail Gudang `/warehouse/$slug` (changed)

```wireframe
Gudang GFG-SBY
Alert: Gudang ini sedang stock opname SO-202612-00002. Posting stok ditolak sampai opname diposting atau dibatalkan. Lihat opname @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Info Alert | the text above; link → `/warehouse/stock-opname/$slug` (both domains use this route); the text names no domain | `GET /api/app/warehouse/:slug` → `active_opname` (`slug`, `document_number`, `status`, `stock_domain`) | the existing Warehouse detail read key, Warehouse scope | AC9 |

### Elements: Adjust, reject, and import Saldo Awal (409 message)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Panel Adjust | 409 `STOCK_WAREHOUSE_FROZEN` message in the panel; the panel stays open | `POST /api/app/warehouse/item-stock/{fg,rm}/adjust` | `warehouse:item-stock:{fg,rm}:write` | AC9 |
| Panel Reject | 409 message in the panel; the panel stays open | existing reject endpoint | `warehouse:item-stock:fg:reject` | – |
| "Balik" on the reject document | 409 message in the reversal dialog; the dialog stays open | existing reversal endpoint | `warehouse:item-stock:fg:reverse-reject` | – |
| Wizard Saldo Awal | 409 message in the wizard; the wizard stays on the step | existing import execute endpoint | existing import key (S7d) | – |

### Permission matrix (S7c2 delta)

Role × action. Each column lists the keys it holds; Warehouse scope applies as in ADR 0008. The first five columns hold no transfer key. The last column holds `warehouse:transfer:write` and the source scope, and no opname key. A user with both key sets gets the union of the two columns.

| Action (permission, status) | PJ (`opname:write`) | Planner (`opname:write`, not PJ) | Approver (`opname:approve`, not PJ) | PJ who also holds approve | Reader (`opname:read` only) | Transfer writer (`transfer:write`, source scope) |
|---|---|---|---|---|---|---|
| "Mulai hitung" (`opname:write`, PJ; Direncanakan) | allow | deny | deny | allow | deny | deny |
| "Simpan hitungan" (`opname:write`, PJ; Sedang dihitung) | allow | deny | deny | allow | deny | deny |
| "Koreksi hitungan" (`opname:write`, PJ; Selesai dihitung, Menunggu approval) | allow | deny | deny | allow | deny | deny |
| "Tambah barang" (`opname:write`, PJ; count statuses) | allow | deny | deny | allow | deny | deny |
| "Selesai hitung" (`opname:write`, PJ; Sedang dihitung) | allow | deny | deny | allow | deny | deny |
| "Posting" (`opname:write`, PJ; Selesai dihitung) | allow | deny | deny | allow | deny | deny |
| "Approve" (`opname:approve`; Menunggu approval) | deny | deny | allow | allow | deny | deny |
| "Kembalikan" (`opname:approve`, not PJ; Menunggu approval) | deny | deny | allow | deny (own opname) | deny | deny |
| "Batalkan" (`opname:write` or `approve`, by status) | allow | allow (Direncanakan only) | allow (not Direncanakan) | allow | deny | deny |
| "Kurangi reservasi" (frozen; `transfer:write`, source scope) | deny (no transfer key) | deny (no transfer key) | deny (no transfer key) | deny (no transfer key) | deny (no transfer key) | allow |
| "Batalkan" transfer (frozen; `transfer:write`, source scope) | deny (no transfer key) | deny (no transfer key) | deny (no transfer key) | deny (no transfer key) | deny (no transfer key) | allow |

Row "Batalkan": the approver cell applies to "Sedang dihitung", "Selesai dihitung", and "Menunggu approval", as in the header table.

### Messages (S7c2)

| Situation | Channel | Indonesian text |
|---|---|---|
| Confirm "Mulai hitung" | confirm dialog | "Mulai hitung SO-…? Stok Gudang <nama>, untuk item dan stok lama, dibekukan sampai SO diposting atau dibatalkan. Stok Dipesan ikut disimpan." |
| Confirm "Posting" | confirm dialog | "Posting SO-…? Selisih <n> item masuk ke stok GOOD sekarang." |
| Confirm "Approve" | confirm dialog | "Approve dan posting SO-…? Selisih <n> item masuk ke stok GOOD sekarang. <n> item di luar toleransi." |
| Start refused by another active opname (AC121) | error toast | Server message |
| Correction without reason | field error on "Alasan koreksi" | "Alasan koreksi wajib diisi" |
| Correction saved | toast | "Koreksi hitungan disimpan" |
| Unsaved counts when leaving | confirm dialog | "Hitungan yang belum disimpan akan hilang." |
| Add item without count | field error on "Hitungan" | "Hitungan wajib diisi" |
| Item added | toast | "Barang ditambahkan ke opname" |
| Adjust, reject, or import while frozen (AC9) | Alert in the panel or the wizard | Server message (`STOCK_WAREHOUSE_FROZEN`) |
| Held transfer (AC117) | warning Alert on the detail | "Stok kurang setelah stock opname" with "Kurangi reservasi atau batalkan transfer ini." |
| Frozen transfer (AC112, AC113) | info Alert on the detail | "<Gudang> sedang stock opname <nomor SO>. Langkah transfer ditahan sampai opname selesai." |
| Frozen Warehouse (AC9) | info Alert on Detail Gudang | "Gudang ini sedang stock opname <nomor SO>. Posting stok ditolak sampai opname diposting atau dibatalkan." |

### States (S7c2)

| Screen | Empty | Loading | Error |
|---|---|---|---|
| Item table | "Belum ada barang di opname ini." | skeleton rows | load error Alert with "Muat ulang" |
| Mode "Koreksi hitungan" | sticky bar shows "0 baris diubah"; "Simpan koreksi" is disabled | "Simpan koreksi" busy, inputs disabled | 422 maps to the row field or the Alert; the mode stays open |
| Section "Riwayat koreksi" | hidden until the first correction | skeleton rows | load error Alert with "Muat ulang" |
| Dialog "Tambah barang" | combobox empty text: "Semua barang aktif sudah ada di opname" | combobox text: "Memuat barang..." | 409 message in the dialog Alert; the dialog stays open |
| Transfer detail, frozen | – | – | the freeze Alert stays visible; frozen steps stay hidden |

### As built and known deviations (records, 2026-12-04)

- Loading: "Riwayat koreksi" is paged, 25 per page, `staleTime` 30 s. The "Tambah barang" item options use `staleTime` 10 s and a debounced search. The item table keeps infinite + virtual, 100 per page.
- Known deviation 1 (CODE review fe r1, S2-F5, rejected): the type column "Jenis" shows when the Warehouse holds more than one type, or when the loaded rows hold FG and RM. A mixed Warehouse whose opname has FG lines only still shows the column. The contract has no opname-wide type field (orchestrator answer of T18).
- Known deviation 2 (S3-F6, rejected): in a returned round, "Terapkan" and the "Simpan hitungan" bar always ask "Alasan koreksi". A returned round follows "Selesai hitung", which needs every line counted, so every change there is a correction (BR59; orchestrator answer of T19).
- The add item combobox shows its own Indonesian empty and error texts ("Semua barang aktif sudah ada di opname", "Barang tidak ditemukan", "Gagal memuat daftar barang. Coba lagi."), because `SelectForm` has a fixed English empty text.
- "Tutup" on an uncertain correction leaves the correction mode and keeps the drafts, the reason, and the attempt; re-entry offers "Kirim Ulang" with the same key. A status change out of COUNTED or WAITING_APPROVAL clears them.
- Steps with reason `WAREHOUSE_FROZEN` or `BOOKING_SHORTAGE` are hidden, and so are the section buttons that post at a frozen side ("Ubah", "Ubah Persiapan", "Setujui" of a receipt, "Konfirmasi Kembali").


## S7e delta: reject and return in every Warehouse (implemented, [plan](../../../plans/2026-12-05-item-stock-s7e.md))

Written by SA on 2026-12-05 (`feature-design` step 6 part A). Requirements: README BR2, BR10, BR50, BR53, BR56, BR65–BR75; AC102, AC124–AC143; AB29–AB34; A31–A33. Design answers: README → Clarifications → Session 2026-12-05 (S7e), design Q1–Q3. The plan path is written by `feature-plan`.

Field terms (user, 2026-12-05): REJECT shows as "Reject" in a cell and as "Gudang Reject" in a column group or a title; RETURN shows as "Return" and "Gudang Return". GOOD keeps "Good". A cell marked "ARC" names a field, an endpoint, or a key that ARC decides.

### Screen design decisions (frontend-design, 2026-12-05)

| Screen | Decision | Rules |
|---|---|---|
| Stok FG Item, header | The outline button "Riwayat Reject" becomes one `DropdownMenu` button "Dokumen" (`outline`) with three items: "Riwayat Kondisi", "Retur Outlet", "Pemusnahan". Each item shows only for a user with the keys of its list. With no item allowed, the button is hidden. Still no primary action in the header | DS-F01, B01; design Q3 |
| Stok FG Item, row action | "Pilih aksi" keeps two actions: "Adjust Stok" and "Ubah Kondisi" ("Reject Stok" becomes "Ubah Kondisi"). With one key only, that action is a direct `outline` button, as today | DS-G04; design Q1 |
| Panel "Ubah Kondisi" | The Reject side panel grows one field "Perpindahan" (select) at the top: "Good → Reject", "Good → Return", "Return → Reject". The list shows only the moves of the user's keys. The default is the first allowed move. "Jumlah" shows "Sisa: n" of the source condition under the input (GOOD: "Tersedia: n"). Field order: Item (read only), Perpindahan, Lokasi, Tanggal Kejadian, Jumlah, Alasan, Catatan, Lampiran. Eight fields, one group: DS-F04 passes. No "Return → Good" (BR67) | DS-F04, M01; README BR67, BR72; design Q1 |
| Riwayat Kondisi | The page "Riwayat Reject" becomes "Riwayat Kondisi" for every condition document: reject, return moves, and their reversals. List report, paged (A33). Search plus one select "Perpindahan" (Semua, Good → Reject, Good → Return, Return → Reject) in the filter row. The old route redirects to the new one | DS-F01, G01; README BR68; design Q2 |
| Dokumen kondisi | The reject document page serves every condition document. The title row names the move ("Good → Return"). "Perubahan Saldo Kondisi" shows the two conditions of the move. "Balik Dokumen" and its confirmation are unchanged; a refusal for low Sisa shows in the dialog (AC131) | DS-F03, M01; README BR68 |
| Retur Outlet (list, new, document) | A list report, a create page, and an object page. Create is a page because it has line items (DS-F04). The create page has a header group (Gudang, Outlet, Tanggal Kejadian, Alasan, Catatan, Lampiran) and an item table (SKU, Nama, Jumlah) with "Tambah barang". "Outlet" lists the live outlets that the chosen Gudang supplies, so it is disabled until "Gudang" is set. One primary "Simpan" posts at once (A31); a `ConfirmDialog` shows the total before posting, because a receipt changes stock. The document page is display only, with "Balik Dokumen" as for a condition document | DS-F04, F03, B01, M03; README BR69; design Q3 |
| Pemusnahan (list, new and edit, document) | Same three screens. Lines take FG items with Reject Sisa above 0 at the chosen Gudang; "Sisa: n" under each quantity. "Simpan" saves the document and reserves Reject (status "Menunggu Persetujuan"). The document page header has "Setujui" (`success`, the one primary, approve key), "Ubah" and "Batalkan" (`outline`, dispose key), shown only while the status is "Menunggu Persetujuan". "Setujui" needs at least one attachment: without one, the button stays visible and the dialog shows the refusal text. "Batalkan" is destructive and uses a `ConfirmDialog` with a required reason. The attachment section has an upload action while the document waits | DS-B01, B03, M03; README BR70; design Q3 |
| Transfer, step Barang | The line gets a select "Kondisi" (Good, Reject, Return) for an FG document; an RM document keeps the fixed "Good". The picker reads the chosen condition: Good shows "Tersedia", Reject and Return show "Sisa". A Reject or Return line of an item may sit next to its Good line. The route of the destination follows BR71 (ARC states how the options show a Gudang that only Reject and Return may reach) | DS-G02; README BR50, BR56, BR71, AC143 |
| Daftar, Detail Gudang tab, CSV, Print PDF | Two column groups after "Good": "Gudang Reject" (Saldo, Dipesan) and "Gudang Return" (Saldo, Dipesan). Hold stays as in S7a. The filter "Kondisi" gets "Return". The Kartu Stok shows "Return" as a condition option | DS-G02; README BR75 |

### Screen flow (S7e delta)

Entry per role: inventory users and warehouse staff enter from "Stok FG Item"; the approver enters from "Dokumen → Pemusnahan".

```mermaid
flowchart LR
  fg["/warehouse/item-stock/fg Daftar"] -->|"Pilih aksi, Ubah Kondisi"| cond{{"Panel Ubah Kondisi"}}
  cond -->|"Simpan"| cdoc["Dokumen kondisi"]
  fg -->|"Dokumen, Riwayat Kondisi"| chist["Riwayat Kondisi"]
  chist -->|"baris"| cdoc
  cdoc -->|"Balik Dokumen"| rev{{"Konfirmasi balik"}}
  fg -->|"Dokumen, Retur Outlet"| olist["Retur Outlet"]
  olist -->|"Terima Retur"| onew["Retur Outlet baru"]
  onew -->|"Simpan, konfirmasi"| odoc["Dokumen retur outlet"]
  olist -->|"baris"| odoc
  fg -->|"Dokumen, Pemusnahan"| dlist["Pemusnahan"]
  dlist -->|"Buat Pemusnahan"| dnew["Pemusnahan baru atau ubah"]
  dnew -->|"Simpan"| ddoc["Dokumen pemusnahan"]
  dlist -->|"baris"| ddoc
  ddoc -->|"Setujui, Batalkan"| dconf{{"Konfirmasi"}}
```

Transfer keeps its flow (S7c1). Only the step Barang and the detail change.

### Screens (S7e delta)

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/warehouse/item-stock/fg/condition` | Riwayat Kondisi: every condition document | `…:fg:read` with the reject key or the return key (ARC) | open a document | implemented |
| `/warehouse/item-stock/fg/condition/$slug` | One condition document | same keys | download attachment; "Balik Dokumen" (reversal key, A32) | implemented |
| `/warehouse/item-stock/fg/reject`, `/warehouse/item-stock/fg/reject/$slug` | Old routes | – | redirect to the two routes above | implemented |
| `/warehouse/item-stock/fg/outlet-return` | List of outlet return receipts | `…:fg:read` and the outlet return key (ARC) | "Terima Retur" (same keys) | implemented |
| `/warehouse/item-stock/fg/outlet-return/new` | Create and post a receipt | same keys | "Simpan" | implemented |
| `/warehouse/item-stock/fg/outlet-return/$slug` | One receipt | same keys | download attachment; "Balik Dokumen" (reversal key) | implemented |
| `/warehouse/item-stock/fg/disposal` | List of disposals | `…:fg:read` with the dispose key or the approve key (ARC) | "Buat Pemusnahan" (dispose key) | implemented |
| `/warehouse/item-stock/fg/disposal/new`, `/warehouse/item-stock/fg/disposal/$slug/edit` | Create or edit a waiting disposal | `…:fg:read` and the dispose key | "Simpan" | implemented |
| `/warehouse/item-stock/fg/disposal/$slug` | One disposal | read with the dispose key or the approve key | "Setujui" (approve key); "Ubah", "Batalkan", upload (dispose key) | implemented |

### Elements: Stok FG Item, header and Daftar (changed)

```wireframe
Stok FG Item @primary | Dokumen @muted
Daftar | Ringkasan
Cari SKU atau nama | Filter
Item FG (n) | Muat Ulang @muted | Kolom @muted | CSV | Print PDF
SKU | Nama | Good: Saldo | Good: Dipesan | Good: Tersedia | Gudang Reject: Saldo | Gudang Reject: Dipesan | Gudang Return: Saldo | Gudang Return: Dipesan | Total | Aksi @table
GOR-30 | GORGEOUS 30ML | 7 | 4 | 3 | 4 | 3 | 1 | 0 | 12 | Pilih aksi
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Groups "Gudang Reject", "Gudang Return" | REJECT and RETURN balance and Dipesan per row (ARC field names; today `reject_qty` only) | `GET /api/app/warehouse/item-stock/fg` | `…:fg:read` | AC124, AC142 |
| "CSV", "Print PDF" | the same values as flat columns | the existing report endpoints | `…:fg:read` | AC142 |
| Filter "Kondisi" | Good, Reject, Return | the same `GET` | `…:fg:read` | AC142 |
| "Dokumen" menu | – | "Riwayat Kondisi" → `/warehouse/item-stock/fg/condition`; "Retur Outlet" → `/…/outlet-return`; "Pemusnahan" → `/…/disposal` | per item: the keys of its list (Screens) | AC132, AC134 |
| "Pilih aksi" | – | "Adjust Stok" → Adjust panel; "Ubah Kondisi" → panel | `…:fg:write`; the reject key or the return key | AC124, AC127 |
| Detail Gudang tab "Stok", item FG | the same groups for one Gudang | `GET /api/app/warehouse/:slug/item-stock` | `warehouse:stock:read`, Warehouse scope | AC142 |

### Elements: Panel "Ubah Kondisi"

```wireframe
Ubah Kondisi FG @primary
Item: GOR-30, GORGEOUS 30ML
Perpindahan (Good → Return)
Lokasi | Tanggal Kejadian
Jumlah (Sisa: 3) | Alasan
Catatan | Lampiran (opsional)
Tanggal pada dokumen. Stok berubah saat Simpan. @muted
Batal @muted | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Perpindahan" | the moves allowed by the user's keys: GOOD→REJECT (reject key), GOOD→RETURN and RETURN→REJECT (return key, ARC) | sent as the from and to condition (ARC) | reject key or return key | AC124, AC127, AC129 |
| "Lokasi", "Tanggal Kejadian", "Alasan", "Catatan", "Lampiran" | as the Reject side panel (S7b) | as S7b | as the move | AC124 |
| "Jumlah" with "Tersedia: n" or "Sisa: n" | GOOD Tersedia, or Sisa of RETURN, at the chosen Lokasi (ARC field name) | enter; whole number above 0 | as the move | AC128 |
| "Simpan" | the fields and `idempotency_key` | GOOD→REJECT: the existing reject endpoint; the other moves: ARC | as the move | AC124, AC127, AC128, AC140 |

### Elements: Riwayat Kondisi `/warehouse/item-stock/fg/condition`

```wireframe
Riwayat Kondisi @primary | Kembali ke Stok Finish Goods @muted
Cari nomor dokumen, SKU, atau nama | Perpindahan: Semua
Dokumen kondisi (n) | Muat Ulang @muted
No. Dokumen | Item | Lokasi | Perpindahan | Jumlah | Status | Tanggal Kejadian @table
< 1 2 3 > @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `document_number`, item `sku` and `name`, location `name`, from and to condition, `operation` (a reversal shows "Balik: Return → Good"), `qty`, `status`, `occurred_on` | open → `/…/condition/$slug` | read with the reject key or the return key | AC130 |
| Search, "Perpindahan" | – | `GET` list (ARC: the reject list grows, or a new list) | same | AC130 |

### Elements: Dokumen kondisi `/warehouse/item-stock/fg/condition/$slug`

Same elements as "Dokumen reject" (S7b), with these changes:

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Title row | `document_number`, `status`, the move ("Good → Return") | `GET` detail (ARC) | read with the reject key or the return key | AC130 |
| Perubahan Saldo Kondisi | before and after of the two conditions of the move | – | same | AC130 |
| "Balik Dokumen" and confirmation | `reason`, `version`, `idempotency_key` | reverse (ARC); a low Sisa refusal shows in the dialog | reversal key (A32) | AC130, AC131 |

### Elements: Retur Outlet list and new page

```wireframe
Retur Outlet @primary | Terima Retur @primary
Cari nomor dokumen, outlet, atau SKU
Retur outlet (n) | Muat Ulang @muted
No. Dokumen | Gudang | Outlet | Jumlah barang | Total qty | Status | Tanggal Kejadian @table
```

```wireframe
Kembali | Terima Retur Outlet
Gudang | Outlet (dipasok gudang ini) | Tanggal Kejadian
Alasan | Catatan | Lampiran (opsional)
Semua barang masuk ke Gudang Return. @muted
Tambah barang @muted
SKU | Nama | Jumlah | Hapus @table
Batal @muted | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| List row | `document_number`, Gudang `name`, outlet `code` and `name`, line count, total quantity, `status`, `occurred_on` | open → `/…/outlet-return/$slug`; list `GET` (ARC) | read and the outlet return key | AC132 |
| "Gudang" | live STANDARD Warehouses (ARC lookup) | pick | outlet return key | AC132 |
| "Outlet" | live outlets supplied by the chosen Gudang (`outlet_warehouses`, ARC lookup); disabled until "Gudang" is set | pick | outlet return key | AC132, AC133 |
| "Tambah barang", lines | live FG items (SKU, name); per line a whole quantity above 0 | form state | outlet return key | AC132, AC133 |
| "Simpan" | header fields, lines, `idempotency_key` | `ConfirmDialog` "Terima {n} barang ({qty} total) ke Gudang Return {gudang}?" → post (ARC) | outlet return key | AC132, AC133, AC140 |

### Elements: Dokumen retur outlet `/warehouse/item-stock/fg/outlet-return/$slug`

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header and key facts | `document_number`, `status`, Gudang, outlet, `occurred_on`, posting time, `created_by` | `GET` detail (ARC) | read and the outlet return key | AC132 |
| Rincian, Lampiran | `reason`, `notes`, attachments (download) | download (ARC) | same | AC132 |
| Barang | per line: SKU, name, quantity, RETURN before and after | – | same | AC132 |
| "Balik Dokumen" | `reason`, `version`, `idempotency_key` | reverse (ARC); hidden when reversed | reversal key (A32) | AC130, AC131 |

### Elements: Pemusnahan list, new and edit, document

```wireframe
Kembali | PMS-202612-00001 | Menunggu Persetujuan | Ubah @muted | Batalkan @muted | Setujui @primary
Gudang | Tanggal Kejadian | Dibuat Oleh | Disetujui Oleh
Rincian: Alasan, Catatan
Barang
SKU | Nama | Jumlah | Gudang Reject: Saldo | Dipesan @table
Lampiran (n) | Unggah Lampiran @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| List row | `document_number`, Gudang, line count, total quantity, status ("Menunggu Persetujuan", "Disetujui", "Dibatalkan"), `occurred_on`, creator | open; list `GET` (ARC) | read with the dispose key or the approve key | AC134 |
| New and edit page | Gudang, Tanggal Kejadian, Alasan, Catatan; lines of FG items with REJECT Sisa above 0, "Sisa: n" under each quantity | "Simpan" → create or edit (ARC) | dispose key | AC134, AC135, AC139 |
| Header and lines | status, creator, approver, approval time; per line the quantity and REJECT balance and Dipesan | `GET` detail (ARC) | read with the dispose key or the approve key | AC134 |
| "Setujui" | `version`, `idempotency_key` | `ConfirmDialog` "Setujui pemusnahan {no}? Stok Gudang Reject berkurang {qty}." → approve (ARC); refused without an attachment | approve key | AC134, AC135, AC136 |
| "Ubah", "Batalkan" | cancel: `reason` (required), `version` | edit page; cancel (ARC) in a destructive `ConfirmDialog` | dispose key | AC135 |
| Lampiran, "Unggah Lampiran" | attachments; upload while the status waits | upload, download (ARC) | dispose key (upload); read keys (download) | AC134, AC135 |

### Elements: Transfer step Barang and detail (changed)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line "Kondisi" (FG document) | Good, Reject, Return; RM shows fixed "Good" | form state; sent per line (ARC) | `warehouse:transfer:write` | AC137, AC138 |
| Item picker | per condition: Tersedia (Good) or Sisa (Reject, Return) at the source | `GET …/transfer/item-options` with a condition (ARC) | `warehouse:transfer:write` | AC137 |
| "Gudang tujuan" | destinations reachable by BR71 | `GET …/transfer/warehouse-options` (ARC: how a Reject or Return only destination shows) | any transfer key, source scope | AC143 |
| Detail, section Barang | the condition column shows Reject and Return; Dipesan per line | `GET …/transfer/:slug` | any transfer key | AC137 |

### Permission matrix (S7e delta)

Key names are ARC (A32). Role columns: Pembaca (`fg:read`), Pengubah kondisi (read, reject key, return key), Penerima retur (read, outlet return key), Pembuat pemusnahan (read, dispose key), Penyetuju (read, approve key), Pembalik (read, reversal key, and the key of the list it opens: reject or return key for condition documents, outlet return key for receipts). Changed in the records task (2026-12-05, T23 screen check): a Pembalik holds a move key, so it may also run that move; a receipt reversal needs the outlet return key to open the receipt page (as S7b-11).

| Action | Pembaca | Pengubah kondisi | Penerima retur | Pembuat pemusnahan | Penyetuju | Pembalik |
|---|---|---|---|---|---|---|
| See "Gudang Reject", "Gudang Return" on the Daftar | allow | allow | allow | allow | allow | allow |
| "Ubah Kondisi" Good → Reject | deny | allow | deny | deny | deny | allow (with the reject key) |
| "Ubah Kondisi" Good → Return, Return → Reject | deny | allow | deny | deny | deny | allow (with the return key) |
| Riwayat Kondisi and Dokumen kondisi | deny | allow | deny | deny | deny | allow |
| "Balik Dokumen" on a condition document or a receipt | deny | deny | deny | deny | deny | allow |
| Retur Outlet list, "Terima Retur", document | deny | deny | allow | deny | deny | allow (with the outlet return key) |
| Pemusnahan list and document | deny | deny | deny | allow | allow | deny |
| "Buat Pemusnahan", "Ubah", "Batalkan", upload | deny | deny | deny | allow | deny | deny |
| "Setujui" (also an own document) | deny | deny | deny | deny | allow | deny |

### Messages (S7e)

| Situation | Channel | Indonesian text |
|---|---|---|
| A condition move saved | toast | "Kondisi stok diubah" |
| A quantity above Sisa | field error on the quantity | "Melebihi sisa {kondisi} (Sisa: {n})" |
| A receipt posted | toast | "Retur outlet diterima ke Gudang Return" |
| An outlet that the Gudang does not supply | field error on "Outlet" | "Outlet ini tidak dipasok gudang terpilih" |
| A disposal saved | toast | "Pemusnahan disimpan, menunggu persetujuan" |
| Approval with no attachment | dialog error | "Unggah minimal satu lampiran bukti sebelum menyetujui" |
| A disposal approved | toast | "Pemusnahan disetujui" |
| A disposal cancelled | toast | "Pemusnahan dibatalkan" |
| A reversal refused for low Sisa | dialog error | "Tidak dapat dibalik: sisa {kondisi} tidak cukup (Sisa: {n})" |
| A frozen Gudang | Alert or dialog error, as S7c2 | the S7c2 409 text |
| A HOLD line or an RM Reject or Return line | form error | "Kondisi ini tidak bisa ditransfer" |
| A destination outside the route of BR71 | field error on "Gudang tujuan" | GOOD line present: "Gudang tujuan tidak dipasok dari gudang asal" (existing); REJECT and RETURN only: "Gudang tujuan tidak memiliki rute pasokan dengan gudang asal" |

### States (S7e)

| Screen | Empty | Loading | Error |
|---|---|---|---|
| Riwayat Kondisi, Retur Outlet, Pemusnahan lists | "Belum ada dokumen." With a search or filter: "Tidak ada dokumen yang cocok. Ubah pencarian atau filter." | skeleton rows | load error Alert with "Muat ulang" |
| Retur Outlet new, "Outlet" | No supplied outlet: "Gudang ini belum memasok outlet." | spinner in the select | inline error |
| Pemusnahan new, item lines | No Reject at the Gudang: "Tidak ada stok Gudang Reject di gudang ini." | skeleton rows | load error Alert |
| Panel "Ubah Kondisi" | No allowed move: the action is hidden | "Simpan" busy | the server error maps to its field |

## S7f delta: item stock in outlets (implemented, [plan](../../../plans/2026-12-05-item-stock-s7f-outlet.md))

Written by SA on 2026-12-05 (`feature-design` step 6 part A). Requirements: README BR1, BR69, BR76–BR87; AC144–AC163; AB29, AB35–AB38; A34–A37. Design answers: README → Clarifications → Session 2026-12-05 (S7f), design Q1–Q3. The plan path is written by `feature-plan`.

Field terms: at an outlet, RETURN shows as "Return" in a cell and as "Penyimpanan Return" in a column group or a title (user, round 2, Q2). GOOD keeps "Good". A Warehouse keeps "Gudang Return". API bases: `/api/app/warehouse/item-stock/outlet` (outlet item stock) and `/api/app/warehouse/transfer` (transfers). Web routes: `/outlet/item-stock` (design Q1). Field names: `api.md` → S7f.

### Screen design decisions (frontend-design, 2026-12-05)

| Screen | Decision | Rules |
|---|---|---|
| Stok Item Outlet `/outlet/item-stock` | A new list report in the sidebar group "Outlet and Sales", after "Stok Outlet" (design Q1). Two tabs: "Daftar" and "Transfer" (design Q3). FG items only; the title says "Stok Item Outlet" so that it differs from the old "Stok Outlet". Header has no primary action; the tab "Transfer" has the one primary "Buat Retur" | DS-F01, B01; README BR84; design Q1, Q3 |
| Tab Daftar | One row per outlet and FG item with a balance row. Filter row: search (SKU or name) and a select "Outlet" (Semua, then each live outlet). Columns: Outlet, SKU, Nama, Good, "Penyimpanan Return": Saldo, Dipesan, Total, Aksi. "Pilih aksi" has "Adjust Stok", "Ubah Kondisi", "Kartu Stok"; with one allowed action it is a direct `outline` button. CSV and Print PDF in the table toolbar, as the Stok FG Item Daftar. Paged list (ADR 0026, A36) | DS-G01, G02, G04; README BR84, AC159 |
| Panel "Adjust Stok" at an outlet | The S7a adjust side panel with "Lokasi" replaced by "Outlet" (read only when opened from a row). Good only. "Jumlah" is signed as in S7a; "Saldo: n" under the input | DS-F04; README BR81, BR82 |
| Panel "Ubah Kondisi" at an outlet | The S7e panel with "Perpindahan" fixed to "Good → Return" (read only) and "Lokasi" replaced by "Outlet". "Jumlah" shows "Saldo Good: n" | DS-F04; README BR80 |
| Kartu Stok of an outlet `/outlet/item-stock/$itemId` | The Kartu Stok of `item-stock-live/ui.md` with the location select listing outlets instead of Gudang; conditions Good and Return | README BR84 |
| Tab Transfer | A list of the item transfers with an outlet end: incoming transfers (Gudang → Outlet) and returns (Outlet → Gudang). Columns: No. Dokumen, Arah ("Kiriman" or "Retur"), Gudang, Outlet, Status, Tanggal. Filter row: search (document number), "Outlet", "Arah", "Status". Primary "Buat Retur" in the table toolbar. A row opens the outlet transfer page | DS-G01, B01; design Q3; README BR77, BR78 |
| Retur baru and ubah `/outlet/item-stock/transfer/new`, `…/$slug/edit` | The S7c1 transfer form with the source "Outlet" and the destination "Gudang tujuan" (only Gudang that supply the outlet). Lines are FG items with the condition fixed to "Return"; the picker shows "Sisa: n" of Penyimpanan Return at the outlet. "Simpan" saves a draft and reserves | DS-F04; README BR78, BR79 |
| Transfer outlet `/outlet/item-stock/transfer/$slug` | The S7c1 transfer detail component. Actions follow the outlet key: on a Retur draft "Ubah", "Kurangi reservasi", "Batalkan", "Kirim" (no prepare step, no send approval; design Q4); on a Kiriman in transit "Terima" in one step with the received quantity per line (no receipt approval); on a Retur difference that the Gudang sends back, "Konfirmasi retur". The Gudang records differences and approvals on `/warehouse/transfer/$slug` | DS-F03, B01; README BR77, BR78 |
| Transfer form of a Gudang, field "Tujuan" | The destination select groups its options: "Gudang" (as S7e, BR71) and "Outlet" (live outlets that the source Gudang supplies, BR77). With an outlet as destination, every line is fixed to "Good"; the condition select is hidden (design Q2) | DS-G02; README BR77, AC148 |
| Transfer list and detail of a Gudang | A transfer with an outlet end shows the outlet name in "Asal" or "Tujuan" with the label "(Outlet)". A Retur in transit shows the S7c1 step "Catat Penerimaan" for a user with the Gudang transfer key and the scope of the destination Gudang | README BR78, AC161 |
| Retur Outlet list (S7e) `/warehouse/item-stock/fg/outlet-return` | "Terima Retur" is removed. An Alert (info) above the table: "Retur dari outlet sekarang memakai transfer retur dari Stok Item Outlet." The list, the document page, and "Balik Dokumen" stay | DS-M02; README BR83, AC158 |

### Screen flow (S7f delta)

Entry per role: outlet users enter from "Stok Item Outlet"; Gudang staff enter from the transfer list of a Gudang.

```mermaid
flowchart LR
  osl["/outlet/item-stock Daftar"] -->|"Pilih aksi"| pnl{{"Panel Adjust Stok atau Ubah Kondisi"}}
  osl -->|"Kartu Stok"| card["Kartu Stok outlet"]
  osl -->|"tab Transfer"| otr["Tab Transfer"]
  otr -->|"Buat Retur"| rnew["Retur baru atau ubah"]
  rnew -->|"Simpan"| odet["Transfer outlet"]
  otr -->|"baris"| odet
  odet -->|"Kirim, Terima, Batalkan"| conf{{"Konfirmasi"}}
  wnew["/warehouse/transfer/new"] -->|"Tujuan: Outlet, Simpan"| wdet["/warehouse/transfer/$slug"]
  wdet -->|"Kirim; Terima retur"| conf
```

### Screens (S7f delta)

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/outlet/item-stock` | Stok Item Outlet, tabs Daftar and Transfer | `outlet:item-stock:read` | "Adjust Stok" (`outlet:item-stock:write`); "Ubah Kondisi" (`outlet:item-stock:return`); "Buat Retur" (`outlet:item-stock:transfer`); CSV, Print PDF (read) | implemented |
| `/outlet/item-stock/$itemId` | Kartu Stok of one FG item at outlets | `outlet:item-stock:read` | – | implemented |
| `/outlet/item-stock/transfer/new`, `/outlet/item-stock/transfer/$slug/edit` | Create or edit a return draft | read and `outlet:item-stock:transfer` | "Simpan" | implemented |
| `/outlet/item-stock/transfer/$slug` | One transfer with an outlet end | `outlet:item-stock:read` | "Ubah", "Kurangi reservasi", "Batalkan", "Kirim" (return draft), "Terima" (incoming) (`outlet:item-stock:transfer`) | implemented |
| `/outlet/item-stock/condition/$slug` | One outlet condition document | `outlet:item-stock:read` | "Balik Dokumen" (`outlet:item-stock:return`) | implemented |
| `/warehouse/transfer/new`, `/warehouse/transfer/$slug` | Gudang transfer (changed) | as S7c1 | outlet destination; "Terima" on a return | implemented |
| `/warehouse/item-stock/fg/outlet-return` | S7e receipts (changed) | as S7e | "Terima Retur" removed | implemented |

Key names (A35, ARC): `outlet:item-stock:read`, `outlet:item-stock:write` (adjust), `outlet:item-stock:return` (Good → Return and its reversal), `outlet:item-stock:transfer` (return draft, send, cancel, and receipt at an outlet). Each write key depends on the read key.

### Elements: Stok Item Outlet, tab Daftar

```wireframe
Stok Item Outlet @primary
Daftar | Transfer
Cari SKU atau nama | Outlet (Semua)
Item FG di outlet (n) | Muat Ulang @muted | Kolom @muted | CSV | Print PDF
Outlet | SKU | Nama | Good | Penyimpanan Return: Saldo | Penyimpanan Return: Dipesan | Total | Aksi @table
OTL-TP Tunjungan Plaza | GOR-30 | GORGEOUS 30ML | 3 | 2 | 1 | 5 | Pilih aksi
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table rows | outlet code and name, item SKU and name, GOOD on hand, RETURN on hand and reserved, total (`api.md` → S7f fields) | `GET /api/app/warehouse/item-stock/outlet` | `outlet:item-stock:read` | AC144, AC159 |
| Search, "Outlet" | `search`, `outlet` (slug) | the same `GET` | read | AC159 |
| "CSV", "Print PDF" | the same values as flat columns | `GET /api/app/warehouse/item-stock/outlet/report` | read | AC159 |
| "Adjust Stok" | – | opens the panel | `outlet:item-stock:write` | AC156 |
| "Ubah Kondisi" | – | opens the panel | `outlet:item-stock:return` | AC153 |
| "Kartu Stok" | – | `/outlet/item-stock/$itemId?outlet=<slug>`; `GET /api/app/warehouse/item-stock/outlet/:itemId/card` | read | AC147, AC156 |

### Elements: Panels at an outlet

```wireframe
Adjust Stok Outlet @primary
Item: GOR-30, GORGEOUS 30ML
Outlet: OTL-TP Tunjungan Plaza
Jumlah (Saldo: 9) | Alasan
Batal @muted | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Adjust: "Jumlah", "Alasan" | signed whole quantity, reason, `idempotency_key` (no "Catatan": the Gudang adjust has none and movements store no notes; ARC fix 1, 2026-12-06) | `POST /api/app/warehouse/item-stock/outlet/adjust` | `outlet:item-stock:write` | AC156, AC157 |
| Ubah Kondisi: "Perpindahan" (fixed "Good → Return"), "Tanggal Kejadian", "Jumlah", "Alasan", "Catatan" | as the S7e panel; outlet instead of Gudang; no "Lampiran" at an outlet (ARC, 2026-12-05: no attachment route for outlet documents in S7f) | `POST /api/app/warehouse/item-stock/outlet/condition` | `outlet:item-stock:return` | AC153, AC154 |
| "Balik Dokumen" on `/outlet/item-stock/condition/$slug` | reason, expected version | `POST /api/app/warehouse/item-stock/outlet/condition/:slug/reverse` | `outlet:item-stock:return` | AC155 |

### Elements: Tab Transfer and the outlet transfer pages

```wireframe
Stok Item Outlet @primary
Daftar | Transfer
Cari nomor dokumen | Outlet | Arah | Status
Transfer outlet (n) | Muat Ulang @muted | Buat Retur @primary
No. Dokumen | Arah | Gudang | Outlet | Status | Tanggal @table
TRF-2612-0007 | Kiriman | gfg-sby | OTL-TP | Dalam Perjalanan | 05 Des 2026
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table rows | document number, direction, Warehouse, outlet, status, date | `GET /api/app/warehouse/transfer` (`outlet`, `direction`) | `outlet:item-stock:read` | AC147, AC150 |
| "Buat Retur" | – | `/outlet/item-stock/transfer/new` | `outlet:item-stock:transfer` | AC149 |
| Retur form: "Outlet", "Gudang tujuan", lines (SKU, Jumlah with "Sisa: n") | outlet, supplying Warehouse, FG items with RETURN Sisa at the outlet | `GET /api/app/warehouse/transfer/outlet-warehouse-options`, `GET /api/app/warehouse/transfer/outlet-item-options`, `POST /api/app/warehouse/transfer`, `PUT /api/app/warehouse/transfer/:slug` | `outlet:item-stock:transfer` | AC149, AC151, AC152 |
| Detail actions on a return | "Ubah", "Kurangi reservasi", "Batalkan", "Kirim" | `POST /api/app/warehouse/transfer/:slug/reservation-reductions`, `/:slug/cancel`, `/:slug/send` | `outlet:item-stock:transfer` | AC149, AC150 |
| Detail action on an incoming transfer | "Terima" with received quantities, one step | `POST /api/app/warehouse/transfer/:slug/outlet-receipt` | `outlet:item-stock:transfer` | AC147 |
| Detail action "Konfirmasi retur" | a difference of a Retur that the Gudang sends back to the outlet | `POST /api/app/warehouse/transfer/:slug/resolutions/:id/confirm` | `outlet:item-stock:transfer` | AC150 |
| Gudang form "Tujuan" group "Outlet" | outlets that the source Gudang supplies | `GET /api/app/warehouse/transfer/warehouse-options?purpose=destination` (`route: OUTLET` rows) | `warehouse:transfer:write`, source scope | AC146, AC148 |

### Permission matrix (S7f delta)

Role columns: Pembaca outlet (`outlet:item-stock:read`), Pengubah stok outlet (read, write), Pengubah kondisi outlet (read, return), Petugas transfer outlet (read, transfer), Staf Gudang (`warehouse:transfer:*` with the Gudang scope, no outlet key).

| Action | Pembaca outlet | Pengubah stok outlet | Pengubah kondisi outlet | Petugas transfer outlet | Staf Gudang |
|---|---|---|---|---|---|
| Open Stok Item Outlet, Kartu Stok, CSV, Print PDF | allow | allow | allow | allow | deny |
| "Adjust Stok" at an outlet | deny | allow | deny | deny | deny |
| "Ubah Kondisi" and "Balik Dokumen" at an outlet | deny | deny | allow | deny | deny |
| Tab Transfer and the outlet transfer page | allow | allow | allow | allow | deny |
| "Buat Retur", "Ubah", "Kurangi reservasi", "Batalkan", "Kirim" a return | deny | deny | deny | allow | deny |
| "Terima" a transfer at an outlet | deny | deny | deny | allow | deny |
| Create and send a transfer Gudang → Outlet | deny | deny | deny | deny | allow |
| "Catat Penerimaan" of a Retur at a Gudang (S7c1 receipt step) | deny | deny | deny | deny | allow |
| "Terima Retur" (S7e receipt) | deny | deny | deny | deny | deny |

### Messages (S7f)

| Situation | Channel | Indonesian text |
|---|---|---|
| Adjust saved | toast | "Stok outlet disesuaikan" |
| Result below 0 | field error on "Jumlah" | "Stok outlet tidak boleh minus (Saldo: {n})" |
| Good → Return saved | toast | "Barang dipindah ke Penyimpanan Return" |
| Return draft saved | toast | "Draft retur disimpan" |
| A quantity above Sisa | field error on the quantity | "Melebihi sisa Return (Sisa: {n})" |
| A Gudang that does not supply the outlet | field error on "Gudang tujuan" or "Tujuan" | "Gudang ini tidak memasok outlet terpilih" |
| A non-Good line to an outlet, or a non-Return line from an outlet | form error | "Kondisi ini tidak bisa ditransfer ke atau dari outlet" |
| Receipt at an outlet saved | toast | "Transfer diterima di outlet" |
| S7e "Terima Retur" called | Alert or toast | "Retur dari outlet sekarang memakai transfer retur dari Stok Item Outlet." |

### States (S7f)

| Screen | Empty | Loading | Error |
|---|---|---|---|
| Tab Daftar | "Belum ada stok item di outlet." With a search or filter: "Tidak ada item yang cocok. Ubah pencarian atau filter." | skeleton rows | load error Alert with "Muat ulang" |
| Tab Transfer | "Belum ada transfer outlet." With a filter: "Tidak ada transfer yang cocok. Ubah pencarian atau filter." | skeleton rows | load error Alert |
| Retur form, lines | No RETURN at the outlet: "Tidak ada stok Penyimpanan Return di outlet ini." | skeleton rows | load error Alert |
| Retur form, "Gudang tujuan" | No supplying Gudang: "Outlet ini belum memiliki gudang pemasok." | spinner | inline error |

## S7g delta: daily sales import per outlet (implemented, [plan](../../../plans/2026-12-06-item-stock-s7g-outlet-sales.md))

Written by SA on 2026-12-06 (`feature-design` step 6 part A). Requirements: README BR88–BR96; AC164–AC176; AB39–AB43; A38–A42. Design answers: README → Clarifications → Session 2026-12-06 (S7g), design Q1–Q2. The plan path is written by `feature-plan`.

Field terms: "Impor Penjualan Outlet" (the wizard), "Riwayat Impor Penjualan" (the list), "Tanggal Penjualan" (the sales date, a document date), "Penjualan" (positive QTY, GOOD out), "Retur Pelanggan" (negative QTY, RETURN in). API base: `/api/app/warehouse/item-stock/outlet/sales-import`. Web routes: `/outlet/item-stock?tab=sales-import`, `/outlet/item-stock/sales-import/new`, `/outlet/item-stock/sales-import/$slug`. Field names: `api.md` → S7g.

### Screen design decisions (frontend-design, 2026-12-06)

| Screen | Decision | Rules |
|---|---|---|
| Stok Item Outlet, tab "Impor Penjualan" | A third tab after "Daftar" and "Transfer" (design Q1). A list report of the imports, newest sales date first. Filter row: "Tanggal Penjualan" range, "Outlet", "Status" (Semua, Diposting, Dibatalkan). Columns: No. Impor, Tanggal Penjualan, Outlet (count), Baris, Total Penjualan, Total Retur Pelanggan, Status, Diimpor oleh, Waktu Posting. One primary "Impor Penjualan" in the table toolbar. A row opens the import page. Paged list (ADR 0026, A40). The tab shows for a user with the read key; the primary shows only with the import key | DS-F01, G01, B01; README BR96; design Q1 |
| Wizard "Impor Penjualan Outlet" `/outlet/item-stock/sales-import/new` | The S7d wizard (DS-F05, four steps: "1. Unggah", "2. Pratinjau", "3. Jalankan", "4. Hasil"), a stand-alone page. Step 1: the date picker "Tanggal Penjualan" (required, not after today, no default), `CsvRulesAlert`, "Unduh Template", "Pilih File", and the format help text. Step 2: the summary line "<n> baris valid, <n> dilewati (QTY 0), <n> error" and a count per outlet; the preview table (Baris, Outlet, SKU, QTY, Jenis "Penjualan" or "Retur Pelanggan", Stok Good, Hasil, Pesan) with a toggle "Hanya error". "Jalankan Import" is the one primary, disabled while any row is an error or a shortage (BR89, BR91), or while no row is valid (A43): the Alert above the table says why. Step 3: progress. Step 4: the result and the link to the import page, or the failure with the row named | DS-F05, B01, M01, M05; README BR88–BR91 |
| Import page `/outlet/item-stock/sales-import/$slug` | An object page (design Q2). Header: No. Impor, Status pill, Tanggal Penjualan, Diimpor oleh, Waktu Posting, the totals. When cancelled: Dibatalkan oleh, Waktu Batal, Alasan. Section "Baris": a paged table (Outlet, SKU, Nama, QTY, Jenis) with a search and an "Outlet" filter. One action "Batalkan Impor" (`destructive` outline) in the header, only on a posted import and only with the import key | DS-F03, B01; README BR93, BR96; design Q2 |
| Dialog "Batalkan Impor" | ConfirmDialog with a required "Alasan" (textarea) and the text "Semua stok dari impor ini dikembalikan: Good outlet bertambah sebesar penjualan, Penyimpanan Return berkurang sebesar retur pelanggan." Confirm "Batalkan Impor" (destructive) | DS-M04, N03; README BR93, A39 |
| Kartu Stok of an outlet (changed) | An import movement shows the reason ("Penjualan outlet", "Retur pelanggan outlet", or "Batal impor penjualan"), the "Tanggal Penjualan" in the reference column, and a link to the import page | README BR90, BR96 |

### Screen flow (S7g delta)

Entry: outlet or sales admin staff enter from the tab "Impor Penjualan" of "Stok Item Outlet".

```mermaid
flowchart LR
  tab["/outlet/item-stock tab Impor Penjualan"] -->|"Impor Penjualan"| s1["1. Unggah: Tanggal Penjualan, Pilih File"]
  s1 -->|"Pilih File"| s2["2. Pratinjau"]
  s2 -->|"Jalankan Import"| s3["3. Jalankan"]
  s3 --> s4["4. Hasil"]
  s4 -->|"Lihat Impor"| page["/outlet/item-stock/sales-import/$slug"]
  tab -->|"baris"| page
  page -->|"Batalkan Impor"| dlg{{"Dialog Batalkan Impor"}}
  card["Kartu Stok outlet"] -->|"No. Impor"| page
```

### Screens (S7g delta)

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/outlet/item-stock?tab=sales-import` | Tab "Impor Penjualan": the list of imports | `outlet:item-stock:read` | "Impor Penjualan" (`outlet:item-stock:sales-import`) | implemented |
| `/outlet/item-stock/sales-import/new` | The wizard (the route guard needs both keys; as built, T17) | read and `outlet:item-stock:sales-import` | "Unduh Template", "Pilih File", "Jalankan Import" | implemented |
| `/outlet/item-stock/sales-import/$slug` | One import with its lines | `outlet:item-stock:read` | "Batalkan Impor" (`outlet:item-stock:sales-import`) | implemented |

### Elements: Tab "Impor Penjualan"

```wireframe
Stok Item Outlet @primary
Daftar | Transfer | Impor Penjualan
Tanggal Penjualan (dari - sampai) | Outlet | Status
Impor penjualan (n) | Muat Ulang @muted | Impor Penjualan @primary
No. Impor | Tanggal Penjualan | Outlet | Baris | Total Penjualan | Total Retur Pelanggan | Status | Diimpor oleh | Waktu Posting @table
IPO-202612-00001 | 05 Des 2026 | 2 | 2 | 5 | 0 | Diposting | admin@… | 07 Des 2026 10:00
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table rows | `document_number`, `sales_date`, `outlet_count`, `line_count`, `sales_qty`, `customer_return_qty`, `status`, `created_by`, `posted_at` | `GET /api/app/warehouse/item-stock/outlet/sales-import` | `outlet:item-stock:read` | AC176 |
| Filters | `sales_date_from`, `sales_date_to`, `outlet` (slug), `status`, `page`, `take` | the same `GET` | read | AC176 |
| "Impor Penjualan" | – | `/outlet/item-stock/sales-import/new` | `outlet:item-stock:sales-import` | AC164 |
| Row | `slug` | `/outlet/item-stock/sales-import/$slug` | read | AC172 |

### Elements: Wizard "Impor Penjualan Outlet"

```wireframe
Impor Penjualan Outlet @primary
1. Unggah | 2. Pratinjau | 3. Jalankan | 4. Hasil
Aturan file CSV (Alert info)
Tanggal Penjualan | Unduh Template @muted | Pilih File
Kolom: OUTLET, SKU, QTY. QTY bilangan bulat; negatif = retur pelanggan; 0 dilewati.
2 baris valid, 0 dilewati, 0 error | Hanya error
Baris | Outlet | SKU | QTY | Jenis | Stok Good | Hasil | Pesan @table
2 | OTL-TP | GOR-30 | 3 | Penjualan | 10 | Valid | -
Kembali ke Daftar @muted | Jalankan Import @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Tanggal Penjualan" | `sales_date` (YYYY-MM-DD, not after today in Asia/Jakarta) | sent with the file | `outlet:item-stock:sales-import` | AC165 |
| "Unduh Template" | the header `OUTLET,SKU,QTY`, no rows (A38) | `GET /api/app/warehouse/item-stock/outlet/sales-import/template` | import key | AC165 |
| "Pilih File" | the CSV (5 MiB, 10,000 rows, comma or semicolon) and `sales_date` | `POST /api/app/warehouse/item-stock/outlet/sales-import/preview` (multipart) | import key | AC165, AC166, AC168, AC170 |
| Preview table and summary | `import_id`, `sales_date`, `counts` (`valid`, `skipped`, `error`), `outlets[]` (`slug`, `code`, `sales_qty`, `customer_return_qty`), `rows[]` (`row_number`, `outlet_code`, `sku`, `qty`, `kind`, `good_qty`, `result`, `message`) | reload: `GET /…/sales-import/preview/:import_id` | import key | AC166, AC168, AC170 |
| "Jalankan Import" | `import_id` | `POST /…/sales-import/execute` → 202 | import key | AC164, AC169, AC171 |
| Step 3 and 4 | `state`, `counts`, `failed_reason`, `failed_rows[]`, `slug` of the posted import | `GET /…/sales-import/status/:import_id` (poll 1 s) | import key | AC164, AC169 |

### Elements: Import page

```wireframe
IPO-202612-00001 | Diposting @primary
Tanggal Penjualan: 05 Des 2026 | Diimpor oleh: admin@… | Waktu Posting: 07 Des 2026 10:00 | Batalkan Impor @destructive
Outlet: 2 | Baris: 2 | Total Penjualan: 5 | Total Retur Pelanggan: 0
Cari SKU atau nama | Outlet
Outlet | SKU | Nama | QTY | Jenis @table
OTL-TP | GOR-30 | GORGEOUS 30ML | 3 | Penjualan
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | `document_number`, `status`, `sales_date`, `created_by`, `posted_at`, `outlet_count`, `line_count`, `sales_qty`, `customer_return_qty`, `version`; when cancelled `cancelled_by`, `cancelled_at`, `cancel_reason` | `GET /…/sales-import/:slug` | read | AC172, AC176 |
| Section "Baris" | `outlet {slug, code, name}`, `item {id, sku, name}`, `qty`, `kind` | `GET /…/sales-import/:slug/lines` (`search`, `outlet`, `page`, `take`) | read | AC176 |
| "Batalkan Impor" | `reason`, `expected_version`, `idempotency_key` | `POST /…/sales-import/:slug/cancel` | `outlet:item-stock:sales-import` | AC172, AC173 |

### Permission matrix (S7g delta)

Role columns: Pembaca outlet (`outlet:item-stock:read`), Admin penjualan outlet (read, `outlet:item-stock:sales-import`), Pengubah stok outlet (read, write).

| Action | Pembaca outlet | Admin penjualan outlet | Pengubah stok outlet |
|---|---|---|---|
| Open the tab "Impor Penjualan" and an import page | allow | allow | allow |
| "Impor Penjualan" (template, preview, execute, status) | deny | allow | deny |
| "Batalkan Impor" | deny | allow | deny |

### Messages (S7g)

| Situation | Channel | Indonesian text |
|---|---|---|
| Sales date after today | field error on "Tanggal Penjualan" | "Tanggal penjualan tidak boleh setelah hari ini" |
| Any error row in the preview | Alert (error) above the table | "File tidak bisa diimpor: perbaiki {n} baris error lalu unggah lagi." |
| Unknown outlet / outlet in Trash | row message | "Outlet '{code}' tidak ditemukan" / "Outlet '{code}' ada di Trash" |
| Unknown SKU / not FG / item in Trash | row message | "SKU '{sku}' tidak ditemukan" / "SKU '{sku}' bukan item FG" / "Item '{sku}' ada di Trash" |
| Duplicate outlet and SKU | row message | "Outlet dan SKU ini muncul lebih dari sekali" |
| QTY not a whole number | row message | "Jumlah harus bilangan bulat" (the S7d number messages for other causes) |
| Shortage | row message | "Melebihi stok Good outlet (Stok: {n})" |
| Outlet already imported for the date | row message | "Outlet ini sudah diimpor untuk tanggal {date} ({document_number})" |
| QTY 0 | row message (skipped) | "Dilewati: jumlah 0" |
| No row to post (A43) | Alert (warning) above the table | "Tidak ada baris untuk diposting: semua jumlah 0." |
| Execute failed whole | Alert (error), step 4 | "Impor gagal, tidak ada stok yang berubah. {failed_reason}" |
| Import posted | step 4 text | "Impor {document_number} diposting: {n} baris, {outlet_count} outlet." |
| Cancel saved | toast | "Impor dibatalkan" |
| Cancel refused by RETURN Sisa | Alert in the dialog | "Tidak bisa dibatalkan: Penyimpanan Return di outlet sudah dipakai (Sisa: {n})." (as built, `f605c181e`: the STOCK_INSUFFICIENT details carry the outlet id only, and the import detail lists outlets without an id, so the text names no outlet) |
| Rate limit | toast | the S7d text (AC75) |

### States (S7g)

| Screen | Empty | Loading | Error |
|---|---|---|---|
| Tab "Impor Penjualan" | "Belum ada impor penjualan." With a filter: "Tidak ada impor yang cocok. Ubah filter." | skeleton rows | load error Alert with "Muat ulang" |
| Wizard step 2 | – | spinner on "Pilih File" | the S7d preview error Alerts |
| Import page, section "Baris" | "Tidak ada baris yang cocok." | skeleton rows | load error Alert |
