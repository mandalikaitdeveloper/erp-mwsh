# QC final decision (S4) — UI

Status: implemented; change 2026-12-19 (supplier batch, "Ubah Terima Fisik"): implemented (docs/plans/2026-12-19-qc-supplier-batch.md); change 2026-12-19 (BA number and defect photos): implemented (docs/plans/2026-12-19-qc-ba-number-photos.md); change 2026-12-21 (batch per box line, goods without a batch): implemented (docs/plans/2026-12-21-qc-receipt-batch-per-row.md); change 2026-12-22 (automatic SJ number): implemented (docs/plans/2026-12-22-qc-auto-sj.md). Frame, accessibility, and uncertain saves: as [lot-inspection ui](../lot-inspection/ui.md). This file replaces its
"Keputusan Kualitas dialog", its decisions D5 and D13, and the parts of "Hitung Kuantitas dialog" named below.

## Screen flow

```mermaid
flowchart LR
  detail["/qc/incoming/$slug (entry: QC staff, warehouse for Terima Fisik and Ubah Terima Fisik)"] -->|"Terima Fisik"| receive{{"Terima Fisik"}}
  receive -->|"Terima ke Gudang QC"| detail
  detail -->|"Ubah Terima Fisik"| edit{{"Ubah Terima Fisik"}}
  edit -->|"Simpan"| detail
  detail -->|"Cek Kuantitas"| count{{"Cek Kuantitas"}}
  count -->|"Cek Ulang"| count
  count -->|"Hold"| detail
  detail -->|"Tindak Lanjut Hold"| followup{{"Tindak Lanjut Hold"}}
  followup -->|"Mulai Cek N"| count
  followup -->|"Mulai Cek N"| quality
  followup -->|"Release, other check done"| final
  followup -->|"Tolak seluruh lot"| detail
  count -->|"Release, quality check done"| final{{"Keputusan Akhir"}}
  detail -->|"Cek Kualitas"| quality{{"Cek Kualitas"}}
  quality -->|"Cek Ulang"| quality
  quality -->|"Hold"| detail
  quality -->|"Release, count done"| final
  detail -->|"Keputusan Akhir"| final
  final -->|"Simpan"| detail
  final -.->|"waits for the warehouse"| waiting["Penyerahan, tab Menunggu Diterima (entry: warehouse)"]
  waiting -->|"open the number"| handover["/qc/penyerahan/$slug"]
  handover -->|"Terima"| receive{{"Terima QCH-..."}}
  receive -->|"Terima / Tolak Semua"| handover
```

Under the quantities of each lot, a second row has one box per step of the lot: "Cek Kuantitas", "Cek Kualitas", and "Keputusan Akhir" (BR28). Each box has its
status ("Belum dicek", "Menunggu cek ke-N", "Hold", "Selesai", "Menunggu kedua cek", "Siap diputuskan") and an outline button while the step
is open. The button opens the dialog on that lot. A decided lot shows only its result. The header of the page has no button of a check.
After a Hold the dialog closes. The step of the lot then has "Tindak Lanjut Hold" and "Unduh BA" in place of the button of the check (BR34). A check that releases the
last lot opens "Keputusan Akhir" only when both checks of a lot are done. Cek Kuantitas and Cek Kualitas have only "Simpan" and "Batal" (user 2026-12-19, lot-inspection D3); their entries still stay on the device. Keputusan Akhir has only "Simpan" and "Tutup" (user 2026-12-19): "Simpan" closes the dialog, and the saved lot shows in Penyerahan. No save moves to the next lot.

Change 2026-12-19 (BR41–BR47), implemented:

- After the receipt, the receipt panel of the page shows the outline button "Ubah Terima Fisik" in place of "Terima Fisik". It shows
  while one lot is open (`isLotBatchOpen`: an undecided quantity is left; a final decision, "Tolak seluruh lot", and a receipt
  correction leave none). It needs the keys of `Terima Fisik`. Without them, or without an open lot, it is hidden (DS-O03).
- The cell "Lot / Batch" shows the batch under the lot code. An open lot without a batch shows "Batch belum diisi" as muted text.
- The step box "Keputusan Akhir" of a lot without a batch says "Batch supplier belum diisi" in place of "Menunggu keputusan rilis". Its
  button stays, so Kepala QC can see the numbers (BR43).
- The "Riwayat" of a lot has one row per batch change: "Batch supplier B-2411 → B-2412", the account, and the time. A first
  batch shows "Batch supplier - → B-2412" (BR45). It shows the 20 newest changes of the lot (`api.md`).

Change 2026-12-21 (BR54–BR62), implemented:

- The floorplans stay: `Terima Fisik` and "Ubah Terima Fisik" stay dialogs of the Incoming detail (DS-F03). No new screen and no new list.
- The cell "Lot / Batch" shows an internal number with the muted badge "Tanpa batch supplier" beside it (BR60). A supplier batch shows as
  before.
- The "Riwayat" row adds "(Tanpa batch supplier)" after a value that was an internal number: "Batch supplier - → SJ-2612-IMP-001 (Tanpa
  batch supplier)", "Batch supplier SJ-2612-IMP-001 (Tanpa batch supplier) → B-2413" (BR60, BR62).
- The step box "Keputusan Akhir" treats an internal number as a batch: it never says "Batch supplier belum diisi" for that lot (BR60).
- The `Penyerahan` detail shows the same badge beside an internal number (`supplier_batch_internal` of its lot lines, BR60).

Change 2026-12-22 (BR63–BR71), implemented (docs/plans/2026-12-22-qc-auto-sj.md):

- The floorplans stay: no new screen, dialog, or list (DS-F03).
- "Ubah Terima Fisik" shows with the keys of `Terima Fisik` while the status is `QUANTITY_CHECK`, `QUALITY_CHECK`, or `INSPECTION_COMPLETED`,
  and a lot is open or `delivery_note_number_internal` is true (BR68). `AWAITING_RECEIPT` and `CANCELLED` hide it, as the API refuses them.
- An internal SJ number shows with the muted badge "Nomor internal" beside it (BR67), in every place of the table "Mark of an internal SJ
  number".
- The "Riwayat" of the Incoming has one row for the replacement: "Nomor SJ SJ-2612-IMP-005 (22/12/2026) → SJ/XII/778 (21/12/2026)", the
  account, and the time (BR71).

## Elements

### Incoming detail (change 2026-12-19, implemented)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Ubah Terima Fisik" (receipt panel) | outline button; shown when `isLotBatchOpen` is true for a lot of `GET /qc/incoming/:slug` → `items[].lots[]` | opens the dialog | `qc:incoming:receive` + PO category `read` and `receive`; hidden without them | AC51, AC56 |
| "Lot / Batch" cell | `lots[].lot_code`, `lots[].supplier_batch`, or "Batch belum diisi" for an open lot without a batch | – | `qc:incoming:read` + PO category `read` | AC51 |
| Step box "Keputusan Akhir" | "Batch supplier belum diisi" while `supplier_batch` is null and the step is ready | the button of the step opens the dialog | `qc:incoming:release` + PO category `read` for the button | AC53 |
| "Riwayat" row of a batch change | `lots[].batch_changes[]`: `slug` (row key), `from` ("-" when null), `to`, `changed_by`, `changed_at` | – | `qc:incoming:read` + PO category `read` | AC55 |

### Terima Fisik dialog

The dialog omits the general Catatan field and sends no `notes` property.
The separate Alasan kelebihan terima field follows [BR26](../lot-inspection/README.md#business-rules).

```wireframe
Packing List @primary
Packing List tersimpan: packing-list.pdf | Lihat
+ Tambah file Packing List @muted
Surat Jalan @primary
Nomor SJ * | Tanggal SJ * | Tambah File Surat Jalan
BOTOL KACA 30 ML: Jumlah dikirim supplier 3.100 Pcs | [ ] Item ini tidak datang @primary
Masuk ke Gudang QC
Isi box sesuai Packing List @muted
Jumlah Box 10 | Isi per Box 200 | = 2.000 Pcs
Jumlah Box 11 | Isi per Box 100 | = 1.100 Pcs
Tambah Isi Lain
Batch supplier | Tambah batch
21 box · Jumlah diterima 3.100 Pcs dari 3.100 Pcs @card
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Packing List | the stored files with "Lihat"; a new file is required when none is stored ("File Packing List wajib diunggah"). With a stored file, the upload area opens only from "Tambah file Packing List"; the Surat Jalan does the same | Pilih file, sent as `packing_list_files` | `qc:incoming:receive` + PO category `receive` | AC32, AC33 |
| Surat Jalan | Nomor SJ, Tanggal SJ, and a file, all required: "Nomor SJ wajib diisi", "Tanggal SJ wajib diisi", "File Surat Jalan wajib diunggah". A stored file counts. A stored number or date cannot be emptied | Pilih file, sent as `sj_files` | same | AC32 |
| Gudang | text "Masuk ke Gudang QC". The select "Gudang sesudah QC" shows only for an item whose destination is missing or refused | – | same | arrival-document AC32 |
| Baris box | Isi per Box from the Packing List fills Jumlah Box and a line for the rest (BR29), and QC can change them; the total of the line is read-only | Tambah Isi Lain, remove | `qc:incoming:receive` + PO category `receive` | AC26, AC39 |
| Jumlah diterima | boxes and quantity of the item; "Kurang 1.100 Pcs dari jumlah dikirim" or "Lebih …" when it differs | – | same | AC26 |
| Item ini tidak datang | hides the fields of the item; the item stays in the PO remainder | – | same | AC27 |
| Batch | each supplier batch has its own boxes and becomes its own lot | Tambah batch, remove | same | AC26 |
| Terima ke Gudang QC | – | `POST /qc/incoming/:slug/receive` | same | AC26, AC27 |

### Terima Fisik dialog (change 2026-12-21)

The item part changes: the batch moves onto each box line, and "Tambah batch" goes (BR54). The documents, the warehouse, and
"Item ini tidak datang" stay. The field "Nomor tanpa batch" shows once, below the Surat Jalan, while a line has "Tidak ada batch" (BR57).

```wireframe
Surat Jalan @primary
Nomor SJ * | Tanggal SJ * | Tambah File Surat Jalan
Tanggal terima * 21/12/2026
Nomor tanpa batch * [SJ-2612-IMP-001] @primary
Saran dari sistem; boleh diubah. Nomor tidak boleh sama dengan Incoming lain. @muted
BOX PARFUM: Jumlah dikirim supplier 1.000 Pcs | [ ] Item ini tidak datang @primary
Masuk ke Gudang QC
Jumlah Box 20 | Isi per Box 25 | Batch supplier [B-2411] | [ ] Tidak ada batch | = 500 Pcs
Jumlah Box 10 | Isi per Box 25 | Batch: SJ-2612-IMP-001 · Tanpa batch supplier | [x] Tidak ada batch | = 250 Pcs
Jumlah Box 10 | Isi per Box 25 | Batch supplier [B-2411] | [ ] Tidak ada batch | = 250 Pcs
Tambah Isi Lain
40 box · 2 lot · Jumlah diterima 1.000 Pcs dari 1.000 Pcs @card
Terima ke Gudang QC @success | Batal @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Baris box | Jumlah Box, Isi per Box, "Batch supplier" or the internal number, "Tidak ada batch", and the read-only total. An item has at most 20 lines (`QC_COUNT_MAX_BOX_LINES`). Isi per Box still fills Jumlah Box and a line for the rest (BR29); the line of the rest copies the batch and "Tidak ada batch" of the line that made it | Tambah Isi Lain, remove | `qc:incoming:receive` + PO category `read` and `receive` | AC75, AC76 |
| Batch supplier (per line) | input, optional, at most 100 characters (BR55). The refusals at the field: "Batch supplier maksimal 100 karakter", "Teks tidak boleh berisi karakter NUL", and "Batch sama dengan nomor tanpa batch" when it equals the field "Nomor tanpa batch" (ASSUMPTION 3) | – | same | AC75, AC77, AC82 |
| Tidak ada batch (per line) | checkbox. Checked: the batch input goes, and the line shows the value of "Nomor tanpa batch" with the muted badge "Tanpa batch supplier", or "Nomor tanpa batch belum diisi" while the field is empty. Unchecked: the batch input comes back empty | – | same | AC78 |
| Nomor tanpa batch | one input per dialog, required while a line has "Tidak ada batch": "Nomor tanpa batch wajib diisi". It starts with `number` of the suggestion read for the Tanggal terima of the form. A changed Tanggal terima reads a new suggestion and replaces the value, unless the warehouse changed the value. While the read runs, the empty field shows "Memuat saran nomor..."; a cached answer never fills it. A failed read shows "Saran nomor gagal dimuat." with "Coba Lagi" below the empty field; the warehouse may still type. A suggestion `null` (the next number would pass 100 characters) leaves the field empty with "Ketik nomor tanpa batch." The text rules of a batch apply | `GET /qc/incoming/:slug/internal-batch-suggestion?received_on=` | same | AC78, AC79, AC82 |
| Lot summary (per item) | boxes, the number of lots (one per batch, one for the lines without a batch, one for the internal number), and Jumlah diterima; "Kurang …" or "Lebih …" as before. Over all items, more than 100 lots refuse the send with "Maksimal 100 lot per Terima Fisik" (an `Alert` above the buttons) | – | same | AC75, AC76, AC77, AC88 |
| Alasan kelebihan terima | one field per item while the item total is above its reference; the request sends it on each lot row of the item | – | same | AC26 |
| Terima ke Gudang QC | sends one row per item and batch (BR54): the lines with one batch, the lines without a batch, and the lines with "Tidak ada batch", each in the order of its first line, plus `internal_batch_number`. The form keeps a map from (request row, packing index) to the visible line, so a server error at `items.<r>.packing_lines.<p>.<field>` or `items.<r>.supplier_batch` shows at the line that the warehouse typed. An uncertain save keeps the grouped request as sent (key, versions, files, rows) for an identical resend, and stores beside it, for display only, the visible lines, the absent items, the marks, the number, and that map, so a reopen shows the lines as typed and a resend sends the same body. 400 `QC_INTERNAL_BATCH_TAKEN` is a sure refusal, given after the replay check: the field shows "Nomor SJ-2612-IMP-001 sudah dipakai", the form reads the suggestion again and puts it in the field, and focuses it (BR59). A failed read keeps the error and shows "Coba Lagi". A sure 409 `STALE_VERSION` (another receive of the same PO changed its version) reads the Incoming again and keeps the entries and files; the next send uses the fresh `po.version` (AB28). The dialog stays open until that read succeeds or the warehouse closes it: a failed read shows "Data terbaru gagal dimuat. Coba lagi." with "Muat Ulang", and "Terima ke Gudang QC" stays off until a read succeeds. A 403 or 404 read closes the dialog as today. | `POST /qc/incoming/:slug/receive` | same | AC80, AC81, AC87 |

### Ubah Terima Fisik dialog

Change 2026-12-19, implemented (docs/plans/2026-12-19-qc-supplier-batch.md). The layout of `Terima Fisik`, as text. Only the batch of an open lot is a field (BR41).
The dialog keeps the lots of all items, as the `Terima Fisik` dialog does (DS-F03: one layout for create and edit). This is a DS-F04
deviation; see Known deviations below. The body scrolls; a refused save focuses the first field with an error.

```wireframe
Ubah Terima Fisik @primary
Hanya batch supplier yang dapat diubah. @muted
Packing List: packing-list.pdf | Lihat
Surat Jalan: SJ-0912 · 18/12/2026 · surat-jalan.pdf | Lihat
HARDBOX 120ML NO1 PARFUM: Jumlah dikirim supplier 5.470 Pcs @card
LOT-202612-00019: 54 box @ 100 · 1 box @ 70 = 5.470 Pcs · Stok di Gudang QC
Batch supplier [B-2412]
LOT-202612-00020: 10 box @ 100 = 1.000 Pcs · RELEASE
Batch supplier: B-2411 @muted
Simpan @success | Batal @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Hint | "Hanya batch supplier yang dapat diubah." | – | `qc:incoming:receive` + PO category `read` and `receive` | AC51 |
| Packing List, Surat Jalan | the stored files with "Lihat", `delivery_note_number`, `delivery_note_date`; text only, no upload area | Lihat: the file preview of the page | same | AC51 |
| Item | the RM name, "Jumlah dikirim supplier"; text only, no "Item ini tidak datang". An item that did not come shows only its name and "Tidak datang", without a warehouse | – | same | AC51 |
| Lot | `lot_code`, `packing_lines` as "54 box @ 100", `received_qty`, and the place of the lot from `stock_place` with the labels of the detail (`incoming-lot-quantities.tsx:17-31`: "Stok di" the QC warehouse, or "Stok di" or "Tujuan" the destination); text only | – | same | AC51 |
| Batch supplier, open lot | input with the stored `supplier_batch`, at most 100 characters. A lot without a batch may stay empty. A lot with a batch cannot be emptied: "Batch supplier wajib diisi" (BR42). A refusal shows at the field: "Batch supplier maksimal 100 karakter", "Teks tidak boleh berisi karakter NUL", "Item PO dan batch supplier tidak boleh duplikat" | – | same | AC52, AC57 |
| Batch supplier, closed lot | text, "-" when empty, beside the status badge of the lot as the page shows it (`IncomingLotStatus`: "RELEASE", "ISSUE", "Selesai diperiksa"; or "Penerimaan dikoreksi") | – | same | AC56 |
| Simpan | sends only the changed lots; off while nothing changed. A changed batch of another account answers 409: an `Alert` "Batch sudah diubah. Muat ulang untuk melihat batch terbaru." `STALE_VERSION`, `QC_STATE_INVALID`, `QC_SUPPLIER_BATCH_DUPLICATE`, and `QC_SUPPLIER_BATCH_UNCHANGED` are sure refusals. A `QC_STATE_INVALID` reads the Incoming again: a lot that closed becomes text, and the other rows keep their entries; a failed read shows "Data terbaru gagal dimuat. Coba lagi." with "Muat Ulang". A server message at a field is checked again at each change of that field; another lost answer follows the uncertain-save rule | `PATCH /qc/incoming/:slug/supplier-batches` | same | AC52, AC55, AC57 |
| Batal | closes the dialog. With a changed field it asks "Buang perubahan?" first, with "Buang" and "Batal" (DS-M03, DS-W01). An unknown save result follows the uncertain-save rule of lot-inspection | – | – | – |

### Ubah Terima Fisik dialog (change 2026-12-21)

An open lot without a batch, or with the internal number, gets the checkbox "Tidak ada batch" beside its batch field (BR61, BR62).

```wireframe
Ubah Terima Fisik @primary
Hanya batch supplier yang dapat diubah. @muted
Nomor tanpa batch * [SJ-2612-IMP-002] @primary
HARDBOX 120ML NO1 PARFUM: Jumlah dikirim supplier 5.470 Pcs @card
LOT-202612-00019: 44 box @ 100 · 1 box @ 70 = 4.470 Pcs · Stok di Gudang QC
Batch: SJ-2612-IMP-002 · Tanpa batch supplier | [x] Tidak ada batch
LOT-202612-00020: 10 box @ 100 = 1.000 Pcs · RELEASE
Batch supplier: B-2411 @muted
Simpan @success | Batal @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tidak ada batch (open lot) | checkbox on an open lot whose batch is empty or internal (`lots[].supplier_batch_internal`). Checked on load for an internal number. Checked: the batch input goes, and the lot shows the internal number with "Tanpa batch supplier". Unchecked on a lot with an internal number: the batch input comes back empty and is required, "Batch supplier wajib diisi" (BR42, BR62). A lot with a supplier batch has no checkbox | – | `qc:incoming:receive` + PO category `read` and `receive` | AC84, AC85, AC86 |
| Nomor tanpa batch | When the Incoming has `internal_batch_number`, the lots show it as text and no field shows (AC85). Otherwise one input shows while a lot is checked, with the suggestion of the server for the receipt date and the rules of the `Terima Fisik` field | `GET /qc/incoming/:slug/internal-batch-suggestion` | same | AC84 |
| Batch supplier, closed lot | text as before, plus the badge "Tanpa batch supplier" for an internal number | – | same | AC56 |
| Simpan | sends the changed lots: a supplier batch, or `supplier_batch_absent` for a checked lot, plus `internal_batch_number` when the Incoming has none. 400 `QC_INTERNAL_BATCH_TAKEN` acts as in `Terima Fisik`. 400 `QC_INTERNAL_BATCH_FIXED` means another session gave the Incoming a number: the dialog reads the Incoming again, shows the stored number as text on the checked lots, hides the field, keeps the other entries, and the warehouse saves again. A suggestion read that answers `stored: true` while the dialog had no number does the same. 400 `QC_SUPPLIER_BATCH_DUPLICATE` shows at the field that the API names, found by lot slug: `lots[i].supplier_batch` at that lot's "Batch supplier" field ("Batch sama dengan nomor tanpa batch"), `lots[i].supplier_batch_absent` at that lot's "Tidak ada batch" checkbox ("Item PO ini sudah punya lot dengan nomor tanpa batch"), `internal_batch_number` at "Nomor tanpa batch" ("Nomor sama dengan batch supplier LOT-…"). Both new codes are sure refusals, given after the locked replay check; the uncertain-save rule stays for a lost answer. The other answers stay as in the 2026-12-19 table | `PATCH /qc/incoming/:slug/supplier-batches` | same | AC84, AC86 |

### Terima Fisik dialog (change 2026-12-22)

implemented (docs/plans/2026-12-22-qc-auto-sj.md). "Tidak ada nomor SJ" stands in the Surat Jalan part. The other parts stay.

```wireframe
Surat Jalan @primary
[x] Tidak ada nomor SJ
Nomor SJ: SJ-2612-IMP-005 · Nomor internal | Tanggal SJ: 22/12/2026
Tambah File Surat Jalan · Wajib: PDF atau foto Surat Jalan @muted
Tanggal terima * 22/12/2026
Nomor internal * [SJ-2612-IMP-005] @primary
Saran dari sistem; boleh diubah. Nomor tidak boleh sama dengan Incoming lain. @muted
Terima ke Gudang QC @success | Batal @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tidak ada nomor SJ | checkbox, shown only while `delivery_note_number` of the Incoming is null. Checked: the inputs Nomor SJ and Tanggal SJ go. Unchecked: they come back empty, or with the stored date. A stored number that arrives while the dialog is open removes the checkbox and its value | sent as `delivery_note_number_absent` | `qc:incoming:receive` + PO category `read` and `receive` | AC89, AC92 |
| Nomor SJ, Tanggal SJ (checked) | text: the value of "Nomor internal" with the badge "Nomor internal", or "Nomor internal belum diisi" while it is empty; the stored `delivery_note_date`, else Tanggal terima. A changed Tanggal terima changes the text | – | same | AC89, AC94 |
| File Surat Jalan (checked) | the upload area stays required while no Surat Jalan file is stored: "File Surat Jalan wajib diunggah". The Packing List stays required too: "File Packing List wajib diunggah" | Pilih file, sent as `sj_files` | same | AC89, AC91, AC102 |
| Nomor internal | the one field "Nomor tanpa batch" of the change 2026-12-21, with its suggestion, its read states, and its refusals. It shows while "Tidak ada nomor SJ" or a "Tidak ada batch" is checked. Its label becomes "Nomor internal" in both dialogs, so the messages say "Nomor internal wajib diisi", "Ketik nomor internal.", "Nomor internal belum diisi", and "Batch sama dengan nomor internal". The badge of a batch stays "Tanpa batch supplier" | `GET /qc/incoming/:slug/internal-batch-suggestion` | same | AC90, AC93 |
| Terima ke Gudang QC | adds `delivery_note_number_absent` and `internal_batch_number`, and sends no `delivery_note_number` and no `delivery_note_date` with the mark. A refusal at `delivery_note_number_absent` reads the Incoming again and shows the stored number. An uncertain save keeps the mark, so a reopen shows it and a resend sends the same body. Only "Tutup" in "Tutup tanpa memastikan status?" ends the attempt (DS-M07). | `POST /qc/incoming/:slug/receive` | same | AC89, AC93 |

### Ubah Terima Fisik dialog (change 2026-12-22)

implemented (docs/plans/2026-12-22-qc-auto-sj.md). The two inputs show only while `delivery_note_number_internal` is true. Else the Surat Jalan stays text.

```wireframe
Ubah Terima Fisik @primary
Hanya nomor SJ internal dan batch supplier yang dapat diubah. @muted
Surat Jalan: SJ-2612-IMP-005 · Nomor internal · 22/12/2026 @card
Nomor SJ asli [SJ/XII/778]
Tanggal SJ asli [21/12/2026]
Setelah disimpan, nomor SJ asli tidak dapat diubah lagi. @muted
Tambah file lewat Tambah Lampiran. @muted
LOT-202612-00020: 10 box @ 100 = 1.000 Pcs · RELEASE
Batch supplier: B-2411 @muted
Simpan @success | Batal @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Hint | the text above while the SJ number is internal; else the text of 2026-12-19 | – | `qc:incoming:receive` + PO category `read` and `receive` | AC98 |
| Nomor SJ asli, Tanggal SJ asli | two empty inputs, one below the other (DS-O01). Both empty: no replacement. One filled: the other is required, "Nomor SJ wajib diisi" or "Tanggal SJ wajib diisi". Refusals at the field: "Nomor SJ maksimal 100 karakter", "Nomor sama dengan nomor internal", "Tanggal SJ tidak boleh setelah tanggal terima" | – | same | AC96, AC97 |
| Lots | as before: an open lot has its batch field, a decided lot is text. With no open lot, only the two inputs are fields | – | same | AC99 |
| Simpan | sends `sj` when both inputs are filled, and `lots` when a lot changed; off while neither changed. 409 `STALE_VERSION` shows "Data sudah diubah. Muat ulang untuk melihat data terbaru." After a 409 or a `QC_STATE_INVALID`, the dialog reads the Incoming again and derives each part from the fresh data: the SJ inputs from the status and `delivery_note_number_internal`, each batch field from its lot. An unaffected entry stays, also the SJ entry. A lot whose stored batch changed takes the stored batch as its field value and its expected value, with "Batch diubah pengguna lain menjadi <batch>. Isi lagi bila perlu." at the field, so nobody overwrites a batch unseen. A closed part becomes text. A `CANCELLED` Incoming closes the dialog with "Incoming sudah dibatalkan"; an attempt with an unknown result keeps its notice. So a lot that closed does not stop the replacement: the next save sends only `sj` | `PATCH /qc/incoming/:slug/supplier-batches` | same | AC96, AC99, AC100, AC101 |
| Unknown result | the attempt keeps its key and its body: `sj` with the expected number, the lots, or both. It survives a close and a refresh, also when the fresh read shows the real number and no open lot. The notice says "Kirim ulang data yang sama untuk memastikan statusnya." The saved title is "Nomor SJ tersimpan", "Batch supplier tersimpan", or "Nomor SJ dan batch supplier tersimpan". The sure refusals of this command add `QC_SJ_NUMBER_INTERNAL` and `STOCK_DATE_INVALID`; a 422 stays unknown for a resend | the same request with the same key | same | AC96, AC101 |
| Upload hint | "Tambah file lewat Tambah Lampiran.", only for a user who sees that button on the page | – | `qc:incoming:create` + PO category `read` | AC96 |

### Mark of an internal SJ number (change 2026-12-22)

implemented (docs/plans/2026-12-22-qc-auto-sj.md). A confirmed replacement refreshes the Incoming, Goods Issue, and PO Tracking queries (FD05). The badge is "Nomor internal". A print has the text "SJ-2612-IMP-005 (Nomor internal)".

| Place | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Incoming list, Incoming detail, PO coverage | `delivery_note_number`, `delivery_note_number_internal` | – | `qc:incoming:read` + PO category `read` | AC95 |
| Goods Issue dialog and detail | `delivery_note_number_internal` of the Incoming and of `items[].lot` | – | as the screen today | AC95 |
| Shipment form of PO Tracking, after the receipt | `delivery_note_number`, `delivery_note_date`, and `delivery_note_number_internal`, all three from one shipment snapshot. The text "Nomor internal" stands below the locked field | – | as the screen today | AC95 |
| Arrival print, lot documents | `delivery_note_number_internal` of the Incoming | – | as the print today | AC95 |
| File titles of the Incoming | a file of a receive with the mark has the Incoming number in its title, so it needs no mark | – | as the file list today | AC95 |
| "Riwayat" of the Incoming | `timeline[].sj_change`: `from`, `from_date`, `to`, `to_date` | – | `qc:incoming:read` + PO category `read` | AC96 |

### Cek Kuantitas dialog

```wireframe
Cek Kuantitas @primary | Cek ke-1 @muted
Jumlah diterima 1.000 Pcs @muted
Total Pcs: 1.000 Pcs @card
40 box @ 25 Pcs
Dari Packing List saat Terima Fisik. @muted
Jumlah box berbeda @muted
Jumlah box dibuka: 8 box (√40 + 1 = 8 box, dibulatkan ke atas) @card
Good: 7 box | Total good lot 998 Pcs | Jumlah Box | Isi per Box 25 Pcs | Box isi lebih @card
Issue: 1 box | Jumlah isi 23 Pcs | Selisih lot −2 Pcs | Jumlah Box | Isi Aktual per Box | Selisih −2 Pcs | Tambah Issue @card
Good 998 · Issue 2
Ulangi Pengecekan | Hold | Release @success | Tutup @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tab per cek | from the second check: "Cek 1 · Cek ulang", "Cek 2 · Sekarang". The last tab of a follow-up is "Tindak Lanjut". An earlier tab is read-only, and its only button is "Kembali ke Cek 2". Cek Kualitas has the same tabs | – | same as the dialog | AC37 |
| Total Pcs | the total of the boxes, and the boxes of Terima Fisik as text. A lot without box lines shows empty fields | "Jumlah box berbeda" opens the fields, with the boxes of the Packing List above them; then Tambah Isi Lain, remove | `qc:incoming:count` + PO category keys | AC28, AC29, AC31 |
| Jumlah box dibuka | text: the number and its formula, or "Naik dari 6 box karena 8 box tidak sesuai" | – | `qc:incoming:count` + PO category keys | AC1, AC30 |
| Good | Jumlah box of the opened boxes, Total good lot, and how that total is made. Jumlah Box is a field: it shows the opened boxes without an issue, and another number moves the difference to Issue (BR31). Rows "Box isi lebih": Jumlah Box, Isi Aktual per Box, and the Selisih of the row (BR72). Contents of Isi per Box or less: "Isi harus lebih dari 25" | Box isi lebih, remove | same | AC2, AC40 |
| Issue | Jumlah box, Jumlah isi (what these boxes hold), Selisih lot. Rows: Jumlah Box, Isi Aktual per Box, and the Selisih of the row (BR72). Contents of Isi per Box or more: "Isi harus kurang dari 25. Isi lebih dicatat di Box isi lebih." An empty row is ignored. A lot in KG has no rows | Tambah Issue, remove | same | AC2 |
| Ulangi Pengecekan, Hold, Release | replace "Simpan" from the first entry in Issue, and with every difference. "Ulangi Pengecekan" shows no count, and it is off when no recheck is left | `POST /qc/incoming/:slug/counts` with the outcome | same | AC3–AC6 |
| Simpan | a count without a difference | `POST /qc/incoming/:slug/counts` | same | AC3, AC5 |

### Cek Kualitas dialog

```wireframe
Cek Kualitas @primary | Cek ke-1 @muted
Rumus pengecekan: Jumlah lot 1.000 | Diperiksa 80 Pcs dari 8 box, 10 per box | Diterima 0–7 | Ditahan 8 atau lebih | Standar, Ubah Standar @card
Hasil pemeriksaan: Diperiksa 80 − Total Issue 3 = Good 77 @card
Jumlah | Keterangan | Tambah Foto | Tambah Keterangan
Jumlah baris 3 dari 3 @card
(x) Cek ulang | ( ) Hold | ( ) Release
Simpan @success | Batal @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Rumus pengecekan | Jumlah lot with its range and level, Diperiksa with the units per box, Diterima (Ac), Ditahan (Re), Standar | Ubah Standar | same as the dialog | AC42 |
| Hasil pemeriksaan | Diperiksa − Total Issue = Good. Only Total Issue is typed. In the follow-up of a HOLD the title is "Hasil sortir", and Total Issue starts at 0 | – | `qc:incoming:decide` + PO category `read` | AC7 |
| Baris issue | quantity, reason, photos; the first line opens by itself above 0 | Tambah Keterangan, remove | same | AC8 |
| Jumlah baris | the sum against Total Issue; "Simpan" is off while they differ | – | same | AC9 |
| Hasil pilihan, Alasan | as above; a red notice at or above Re; the reason of BR12 | – | same | AC10, AC11 |
| Tindak Lanjut Hold | without `qc:incoming:release` only "Mulai Cek N" and "Menunggu keputusan rilis" (BR36); with it: the result of the Hold; BA download and optional upload, with "BA bertanda tangan belum ada"; "Mulai Cek N"; "Release" with a reason and optional sorted defects, or "Tolak seluruh lot". Cek Kuantitas has the same dialog with "Mulai Cek N" and "Release" with a reason. A held rest of a partly GOOD lot shows only "Release", with a hint | `POST /qc/incoming/:slug/decisions` | same | AC12, AC13, AC43, AC44 |

Change 2026-12-19 (BA number and defect photos), implemented (docs/plans/2026-12-19-qc-ba-number-photos.md):

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Photo of a baris issue | the photos of the line, as today. No "opsional" text anywhere in the photo part (BR51). With Hold chosen, "Simpan" checks each line: a line without a photo shows "Foto wajib untuk Hold" below its photo buttons, and nothing is sent. Cek ulang and Release send lines without a photo (BR50) | Simpan → `POST /qc/incoming/:slug/decisions` | `qc:incoming:decide` + PO category `read` | AC65, AC66, AC67, AC68 |
| Tambah Foto | at 5 photos in one test (special-test BR10: the visual test, and each special test, has its own 5), "Tambah Foto" of every line of that test is off; another test still takes photos and the hint "Paling banyak 5 foto per uji" (special-test BR10) shows below the lines. A file picked past the cap is not added; the count is checked again when a copied file is ready, so two lines that copy at once stay at 5. An older draft with more than 5 photos shows the hint and cannot be saved until photos are removed (BR53) | – | same | AC71, AC72 |

### Keputusan Akhir dialog

```wireframe
Keputusan Akhir @primary
Good 995 | Issue Kuantitas 2 | Issue Kualitas 3 @card
Sampel QC: Jumlah | Penerima | Keterangan | Tambah Pengambilan @card
Total Good 978 · Total Issue 22 @primary
Gudang tujuan: Gudang RM
978 Pcs dikirim ke Gudang RM
Simpan @success | Tutup @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Card 1 | Good, Issue kuantitas, Issue kualitas; read-only | – | `qc:incoming:release` + PO category `read` | AC15 |
| Card 2 | the line "Sampel QC" stands ready with its Penerima filled in; an added line is for Lainnya or QC; an empty quantity is no sample | Tambah Pengambilan, remove | also `qc:issue:write`; hidden without it | AC16, AC17 |
| Gudang tujuan | the destination of Tandai Tiba, filled in; RM warehouses, and FG warehouses for an item with a paired FG. Hidden when the goods are not in Gudang QC; off when nothing is left | select; `GET /qc/incoming/destination-warehouses` | same | AC35 |
| Totals | Total Good, Total Issue, the quantity and its warehouse | – | same | AC16 |
| Simpan | – | `POST /qc/incoming/:slug/final-decisions` | same | AC18–AC20 |

### Batch gate (change 2026-12-19, implemented)

Keputusan Akhir and "Tolak seluruh lot" of a lot without a batch (BR43). The dialog opens; its save stays off. The close button
stays "Tutup", because the entries stay on the device (BR21).

```wireframe
Keputusan Akhir @primary
Batch supplier belum diisi: isi batch supplier LOT-202612-00019 lewat Ubah Terima Fisik sebelum keputusan akhir. @card
Good 995 | Issue Kuantitas 2 | Issue Kualitas 3 @card
Simpan (off) @success | Tutup @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Alert, Keputusan Akhir | warning `Alert` at the top: title "Batch supplier belum diisi", body with `lot_code` and "Ubah Terima Fisik". With the keys of BR46, the button "Ubah Terima Fisik" closes the dialog and opens the "Ubah Terima Fisik" dialog; entries that the device does not keep ask "Buang perubahan?" first (BR21). Without the keys, or while another write has an unknown result, the button is "Muat Ulang": a batch saved in another session opens the save after this read; the entries stay, also through a failed read. A failed read adds the line "Data terbaru gagal dimuat. Coba lagi." in the `Alert` until a read succeeds, and "Muat Ulang" then shows for every user (user 2026-12-24) | "Ubah Terima Fisik" → its dialog; "Muat Ulang" → `GET /qc/incoming/:slug` | `qc:incoming:release` + PO category `read`; "Ubah Terima Fisik": also the keys of BR46 | AC53, AC54 |
| Simpan | off while the lot of the view has no batch, also on Enter in the form. The "Lot 1 dari 3" select still moves to a lot with a batch, whose save is on. The API refuses a direct request with 422 `QC_SUPPLIER_BATCH_REQUIRED` | `POST /qc/incoming/:slug/final-decisions` | same | AC53, AC54 |
| Tindak Lanjut Hold, "Tolak seluruh lot" | the same `Alert` with the same buttons; the choice is off while the lot has no batch. "Muat Ulang" runs the plan read of the dialog: a failed read shows "Rencana sampling terbaru gagal dimuat." with "Coba Lagi", and a successful read opens "Simpan" again. "Mulai Cek N" and "Release" stay | `POST /qc/incoming/:slug/decisions` (`REJECT_LOT`) | `qc:incoming:decide` + `qc:incoming:release` + PO category `read` (BR36); a missing key answers 403 | AC59 |
| 422 `QC_SUPPLIER_BATCH_REQUIRED` from the server | a refusal after the replay check, not an unknown result: the dialog keeps the entries, shows the `Alert`, and reloads the lot. Other writes of the page stay possible (FS12) | both endpoints above | the key of each endpoint above | AC54 |

### Terima dialog (Penyerahan detail)

```wireframe
Terima QCH-202612-00005 @primary
LOT-0012 BOX PARFUM: Dikirim QC 997 Pcs | Jumlah diterima 970
Alasan selisih: Kurang satu box
Selisih 27 Pcs kembali ke Gudang QC @primary
Terima @success | Batal @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tab Menunggu Diterima | the documents with status `SENT`; paged; search by number, item, or PO. Empty: "Tidak ada barang yang menunggu diterima." | open the number; `GET /qc/penyerahan?status=SENT` | `qc:penyerahan:read` | AC46 |
| Terima (header of the detail) | only when the server answers `can_receive`. Without it a note says who can receive | opens the dialog | `qc:penyerahan:receive` + the warehouse | AC46, AB13 |
| Jumlah diterima | one per lot, filled in with the sent quantity | – | same | AC46, AC47 |
| Alasan selisih | shows while a line is short; required | – | same | AC47 |
| Terima, Tolak Semua | "Tolak Semua" when every line is 0 | `POST /qc/penyerahan/:slug/receive` | same | AC46–AC48 |
| Detail after the receipt | the column "Diterima", who and when, and the reason of a difference | – | `qc:penyerahan:read` | AC46, AC47 |

Status labels: "Menunggu diterima gudang", "Diterima gudang", "Ditolak gudang", "Dibatalkan".

### Prints

| Print | When | Content |
|---|---|---|
| Laporan Kuantitas | a Release of the quantity check | lot data, boxes, opened boxes, Good, Issue, the missing boxes, and the reasons. An older count also shows why fewer boxes were opened |
| BA Kuantitas | a quantity Hold | the Berita Acara layout below, with II = the boxes not as expected, the count fields in the identity block, and two empty photo boxes (a count has no photos) |
| BA (quality Hold) | a quality Hold | the Berita Acara layout below, with II = the baris cacat and III = their photos. Before the print, one request `GET /qc/incoming/:slug/decisions/:decisionSlug/defect-photos` gives a new short-lived link for every photo that the BA prints: of the Hold, or of the first decision for a held rest (implemented, BR52, AC69, AC73). A failed request, a missing or an extra link, or a link that is not an absolute `http(s)://` address stops the print. A BA without photos sends no request. The print tab starts with "Cetak / Simpan PDF" off. Until every photo has loaded, a print from the browser shows only "Foto belum termuat. Tunggu sebentar, lalu cetak lagi." When every photo has loaded, the tab prints. A photo that does not load, or that has no image, stops the print. The tab then shows "Foto tidak termuat. Tutup halaman ini, lalu cetak lagi." without the print button. A print from the browser shows only that note (BR52, implemented) |
| Laporan Kualitas | after the final decision | as today, plus the reason of BR12, the samples, Total Good, and Total Issue |
| Every print with a batch (change 2026-12-21) | as above, and the arrival print, the lot documents, and the `Penyerahan` print | an internal number prints as "SJ-2612-IMP-001 (Tanpa batch supplier)" (BR60). A supplier batch prints as before |

Berita Acara layout (form FRM-QC-11, user decision 2026-12-19; implemented by [2026-12-19-qc-print-form-templates](../../../plans/2026-12-19-qc-print-form-templates.md)): A4 portrait, title "Berita Acara
Pemeriksaan Barang", the BA number of the server, the sentence "Pada hari …, tanggal …", I Data Barang (name, code, held quantity),
II Hasil Temuan, III Dokumentasi, IV Tindakan Koreksi dan Pencegahan and V Kesimpulan with the typed texts of the Hold
([form-templates](../form-templates/ui.md), implemented), the form statement, and the boxes "Dibuat Oleh" Quality Control, "Diperiksa Oleh"
Kepala Unit QC, and "Diketahui Oleh" without a role. The ERP fields (PO, Supplier, SJ, Lot, Batch, n and Ac/Re) stay in the identity
block. No company name, logo, or form number prints (AGENTS.md → Project). The BA number is the stored `ba_number`: a new BA has
`BA-QC-KUA-YY-MM-DD-NNN` (quality) or `BA-QC-KTS-YY-MM-DD-NNN` (quantity), an older BA keeps `BAH-` or `BAK-YYYYMM-NNNNN`
(implemented, BR48, BR49). The print does not build or change the number.

## Permission matrix (change 2026-12-19)

| Action (permission) | RM warehouse staff | QC staff | Kepala QC | QC reader |
|---|---|---|---|---|
| Ubah Terima Fisik: open it and change a batch (`qc:incoming:receive` + PO category `read` and `receive`) | allow | deny | deny | deny |
| See the batch and its rows in "Riwayat" (`qc:incoming:read` + PO category `read`) | allow | allow | allow | allow |
| Keputusan Akhir of a lot with a batch (`qc:incoming:release` + PO category `read`) | deny | deny | allow | deny |
| "Tolak seluruh lot" of a lot with a batch (`qc:incoming:decide` + `qc:incoming:release` + PO category `read`; a missing key answers 403) | deny | deny | allow | deny |
| Hold in Cek Kualitas with a photo on each baris issue (`qc:incoming:decide` + PO category `read`), implemented | deny | allow | allow | deny |
| Print the BA of a quality Hold with its photos (`qc:incoming:read` + PO category `read`), implemented | allow | allow | allow | allow |
| Terima Fisik and Ubah Terima Fisik: batch per box line, "Tidak ada batch", "Nomor tanpa batch", and its suggestion (`qc:incoming:receive` + PO category `read` and `receive`), implemented 2026-12-21 | allow | deny | deny | deny |
| See "Tanpa batch supplier" on the detail, in "Riwayat", in `Penyerahan`, and on the prints (`qc:incoming:read` + PO category `read`, or the `Penyerahan` keys), implemented 2026-12-21 | allow | allow | allow | allow |
| Terima Fisik "Tidak ada nomor SJ", and Ubah Terima Fisik "Nomor SJ asli" (`qc:incoming:receive` + PO category `read` and `receive`), implemented (docs/plans/2026-12-22-qc-auto-sj.md) | allow | deny | deny | deny |
| See "Nomor internal" and the replacement in "Riwayat" (`qc:incoming:read` + PO category `read`), implemented (docs/plans/2026-12-22-qc-auto-sj.md) | allow | allow | allow | allow |

Roles are table-driven. The columns name the usual grants; an account with both keys can do both actions.

## Known deviations (change 2026-12-19)

- DS-F04: the dialog "Ubah Terima Fisik" holds one batch field per open lot, as the `Terima Fisik` dialog that it mirrors
  (DS-F03). An object page would give a second layout of the same receipt. The records task adds it to `docs/DESIGN.md` → Known
  Deviations, beside the QC dialogs that keep line items.
- DS-L07, DS-O01 (change 2026-12-22): a box line of the `Terima Fisik` dialog does not use one column. It has two columns below
  768px and one row from `md`, as the wireframe of "Terima Fisik dialog (change 2026-12-21)" shows. Below 640px "Tidak ada batch"
  and the total take their own rows. "Ubah Terima Fisik" keeps one column. One column gave five full-width
  rows per box line. The user approved it in the [layout plan](../../../plans/2026-12-22-qc-receive-form-layout.md). Labels stay
  above the fields, and the DOM order stays the keyboard order.

## Entries that stay (BR21)

- A form stores its entries 300 ms after each change. Closing keeps them and asks nothing.
- The next open shows the entries and "Isian terakhir dipulihkan" with "Mulai dari awal".
- Entries for another version of the lot stay, and the form checks them against the fresh lot.
- Entries older than 7 days are removed. A browser that refuses storage keeps today's behavior, without an error.
