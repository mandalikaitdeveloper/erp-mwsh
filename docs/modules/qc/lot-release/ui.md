# Gudang QC, Penyerahan, and QC documents (S3) — UI

Design rules: `docs/DESIGN.md`. Pattern source: SAP Fiori for Web v1.154 through the `sap-fiori` skill and
`frontend-design`. Feature code: `apps/web/src/features/qc/penyerahan/` (new), `apps/web/src/features/qc/incoming/`.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-qc-lot-release.md`.

Status of every item in this file: implemented ([plan](../../../plans/2026-12-16-qc-lot-quality-release.md)). The decision dialog, the HOLD state, and the dialog "Unggah BA" are
in [lot-inspection](../lot-inspection/ui.md).

New menu item in the group "QC Incoming", after "Goods Issue & Pinjaman": "Penyerahan" → `/qc/penyerahan`, with `qc:penyerahan:read`.

## Screen flow

QC and the warehouse:

```mermaid
flowchart LR
  incoming["/qc/incoming/$slug (entry: QC staff)"] -->|"Dokumen: Laporan Kualitas"| print(["Print window"])
  incoming -->|"Dokumen: Label QC"| label{{"Cetak Label QC"}}
  label -->|"Cetak"| print
  list["/qc/penyerahan, tab Siap Diserahkan (entry: QC staff)"] -->|"Serahkan"| form{{"Serahkan ke gudang"}}
  form -->|"Serahkan"| detail["/qc/penyerahan/$slug"]
  list -->|"HOLD: Unduh BA"| print
  list -->|"HOLD: Unggah BA"| ba{{"Unggah BA"}}
  list -->|"tab Riwayat"| history["/qc/penyerahan, tab Riwayat (entry: warehouse)"]
  history -->|"number"| detail
  detail -->|"Cetak"| print
  detail -->|"Batalkan Penyerahan"| reverse{{"Batalkan Penyerahan QCH-...?"}}
```

## Screens

| Screen | Route | File route | Feature folder | Permission | Status |
|---|---|---|---|---|---|
| Penyerahan (three tabs) | `/qc/penyerahan` | `apps/web/src/app/(application)/qc/penyerahan/index.tsx` | `qc/penyerahan` | `qc:penyerahan:read` | implemented (new) |
| Penyerahan detail | `/qc/penyerahan/$slug` | `apps/web/src/app/(application)/qc/penyerahan/$slug/index.tsx` | `qc/penyerahan` | `qc:penyerahan:read` | implemented (new) |
| Incoming detail | `/qc/incoming/$slug` | existing | `qc/incoming` | `qc:incoming:read` | implemented (delta) |
| RM Recommendation, with its planning view | `/forecast/rm` | existing | `forecast/rm` | `forecast:rm:read` | implemented (one hint) |

## Design decisions

| ID | Decision | Not chosen, and why | Rules |
|---|---|---|---|
| D1 | `Penyerahan` is a list report with three tabs: "Siap Diserahkan" (lots), "Menunggu Diterima" (sent documents, final-decision BR37), and "Riwayat" (all documents). Paged (user 2026-12-16) | Two menu items: the same task and the same users | BR13, BR18, DS-F02 |
| D2 | QC selects lots in the list, then enters the quantities in a dialog (user 2026-12-16). Each quantity starts with Dapat diserahkan | A page (DS-F04): more room, but one more page for a short task. Known deviation, as the count and the decision | BR15 |
| D3 | The lots that wait for the release decision and the RELEASE lots are in one list, newest decision first. A waiting row has its own actions, and no quantity to hand over | A tab per status: the user asked for one list with both | BR13, BR14 |
| D4 | The user never picks the warehouse. The list shows it, and the dialog repeats it in its title | A select in the dialog: it can send goods to the wrong warehouse | BR16, AB5 |
| D5 | After the save, the detail opens with "Cetak" | A print that opens by itself: the browser blocks it without a click | BR18 |
| D6 | One label is one print page of 2,5 × 2,5 cm (user 2026-12-16) | An A4 sheet: the user has a label printer | BR10 |

## Elements

### Incoming detail `/qc/incoming/$slug` — delta

The menu "Dokumen" of a lot (lot-inspection D14) holds these items. An item shows only when it is possible.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Laporan Kualitas | status RELEASE | report print; data: `GET /api/app/qc/incoming/:slug` | same | AC9 |
| Label QC | status RELEASE | → Cetak Label QC dialog | same | AC10 |
| Cetak Penerimaan Barang (Pemeriksaan bar, outline) | form FRM-QC-01 on A4 portrait: No. Surat Jalan, Tanggal Terbit, Department (empty), Total Carton (Packing List boxes, else physical boxes), per item Jenis (empty), code, name, SJ quantity, batches, actual quantity; signature boxes Quality Control, Inventory Control Staff, FAT. Shown once a lot exists. implemented ([2026-12-19-qc-print-form-templates](../../../plans/2026-12-19-qc-print-form-templates.md)) | document print; data: `GET /api/app/qc/incoming/:slug` | `qc:incoming:read` + PO category `read` | – |
| Gudang QC field (existing) | the QC warehouse and "Tujuan" per lot | – | `qc:incoming:read` | AC1 |
| Lot quantities | Dapat diserahkan and Sudah diserahkan next to GOOD and REJECT; "Gudang Reject QC" names the REJECT part | – | same | AC3, AC11 |
| Koreksi with a `Penyerahan` | the server message names the document: "Lot sudah diserahkan dengan QCH-202612-00001. Batalkan penyerahan itu dulu." | – | as today | AC21 |

The dialogs have no "Unduh SPK" since 2026-12-17 (final-decision BR25).

### Penyerahan `/qc/penyerahan` — tab Siap Diserahkan

Task: QC staff hand checked goods over to the warehouse, several times per day. Floorplan: list report.

```wireframe
Penyerahan @primary
[Siap Diserahkan] | Riwayat
Cari item, lot, atau PO | Status: Semua
12 lot · 2 dipilih | Serahkan @primary | Muat Ulang | Kolom
[ ] | Lot / Item | PO / Supplier | Status | Gudang tujuan | Hasil hitung | Reject | Sampel & pengeluaran | Sudah diserahkan | Dapat diserahkan | Aksi @table
[x] | LOT-0012 BOX PARFUM | PO-0012 | RELEASE | Kandangan | 1.000 | 3 | 15 | 0 | 982 | ...
[ ] | LOT-0013 TUTUP BOTOL | PO-0012 | Menunggu keputusan rilis | Kandangan | 500 | – | – | – | – | Putuskan, Laporan, Unduh BA, Unggah BA
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| List | lot code, item, PO, supplier, status, warehouse, the quantities, BA number of a HOLD, and whether its BA is uploaded | `GET /api/app/qc/penyerahan/lots` | `qc:penyerahan:read` | AC12 |
| Search, filter Status | item, lot, or PO number; Menunggu keputusan rilis or RELEASE | same, page 1 | same | AC12 |
| Serahkan (primary, toolbar) | active when one or more selected lots are RELEASE | → Serahkan dialog. With a waiting lot in the selection: "1 lot yang menunggu keputusan rilis tidak ikut." With two warehouses: "Pilih lot dengan gudang tujuan yang sama." and no dialog | `qc:penyerahan:submit` | AC13, AC15 |
| Row, RELEASE | "Serahkan" | → Serahkan dialog with this lot | `qc:penyerahan:submit` | AC14 |
| Row, waiting | "Putuskan" → the open step in `/qc/incoming/$slug?lot=&step=` (`qc:incoming:release`), else "Menunggu Kepala QC"; a HOLD of both checks has one button and one BA per check; "Laporan" (also on a RELEASE row); "Unduh BA"; "Unggah BA", or "Lihat BA" after the upload | BA print; → Unggah BA dialog | `qc:incoming:read`; upload: `qc:incoming:decide` | AC13 |
| Lot code | – | → `/qc/incoming/$slug` of the lot | `qc:incoming:read`; else plain text | – |

At 1440 px the table scrolls sideways. "Lot / Item", "Dapat diserahkan", and "Aksi" start pinned.

After a BA upload the row keeps its status. QC staff without the release key gets the link "Cek lagi di Incoming" on a held lot.

### Serahkan dialog

```wireframe
Serahkan ke Kandangan @primary | x @muted
Lot / Item | Dapat diserahkan | Jumlah diserahkan @table
LOT-0012 BOX PARFUM | 982 Pcs | [982]
LOT-0015 TUTUP BOTOL | 500 Pcs | [300]
2 lot | Serahkan @success | Batal @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line | lot code, item, unit, Dapat diserahkan; for an FG warehouse also the paired FG: "Menjadi FG: KT SAKURA" | remove a line when two or more exist | `qc:penyerahan:submit` | AC16, AC17 |
| Jumlah diserahkan | starts with Dapat diserahkan. Errors: "Isi lebih dari 0." and "Paling banyak 582 Pcs." A whole number for an FG warehouse | – | same | AC14, AC17 |
| Serahkan (primary) | lots, versions, quantities, `idempotency_key` | `POST /api/app/qc/penyerahan` → detail | same | AC14–AC17, AB1–AB3 |

### Penyerahan — tab Riwayat, and detail `/qc/penyerahan/$slug`

Detail floorplan: object page. The header shows the number and the status "Diserahkan" or "Dibatalkan".

```wireframe
< Penyerahan @muted
QCH-202612-00001 @primary | Diterima gudang | Cetak | Batalkan Penyerahan @destructive
Tanggal 16 Des 2026 | Gudang tujuan Kandangan | Diserahkan oleh Sari
Lot / Item | PO | Batch | Jumlah @table
LOT-0012 BOX PARFUM | PO-0012 | B-77 | 982 Pcs
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Riwayat list | number, date, warehouse, number of lots, who, status; search by number, item, or PO; filter by status | `GET /api/app/qc/penyerahan` | `qc:penyerahan:read` | AC18 |
| Detail | the lines, the date, who; after a reversal: who, when, and the reason | `GET /api/app/qc/penyerahan/:slug` | same | AC18, AC19 |
| Cetak | form FRM-QC-10 "Serah Terima Barang QC" on A4 portrait: number, Hari / Tanggal, Dari "QC Incoming", Kepada (destination warehouse), Perihal "Release (lolos QC)", source warehouse, who; columns Kode Barang, Nama Produk, Ukuran (empty), Jumlah, Satuan, Keterangan (Lot, Batch, PO), and Diterima after the receipt; the form statement; boxes "Yang Menyerahkan," QC and "Yang Menerima," Divisi. A reversed document has the watermark "DIBATALKAN". Layout implemented ([2026-12-19-qc-print-form-templates](../../../plans/2026-12-19-qc-print-form-templates.md)) | document print | same | AC18 |
| Batalkan Penyerahan | dialog "Batalkan Penyerahan QCH-202612-00001?" with a required reason: "982 Pcs kembali ke Gudang QC.", or before the receipt "982 Pcs tetap di Gudang QC dan dapat diserahkan lagi." | `POST /api/app/qc/penyerahan/:slug/reverse` | `qc:penyerahan:reverse` | AC19, AC20 |

### Cetak Label QC dialog

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Preview | one label at a larger scale | – | `qc:incoming:read` + PO category `read` key | AC10 |
| Jumlah label | starts by BR11; whole number, 1–1.000. Hint: "40 box dari hitungan terakhir" | – | same | AC10 |
| Cetak (primary) | – | label print | same | AC10 |

### RM Recommendation `/forecast/rm` — delta

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column "Di QC" (existing) | HOLD and GOOD in Gudang QC, from the last balance up to the month. Its hint says "Di QC = HOLD + GOOD di gudang QC (saldo terakhir sampai bulan ini)". Today it says "(bulan ini)" | – | `forecast:rm:read` | AC4, AC25, AC27 |

### Prints

| Print | Page | Content beyond the rule |
|---|---|---|
| Laporan Kualitas | A4, one lot | One row per baris cacat. A later decision adds its own block. Signatures: QC, Kepala QC |
| Label QC | 2,5 × 2,5 cm, margin 1,5 mm | Four parts from top to bottom: RELEASE (bold), date `16/12/2026`, item name in at most 5 lines (then "…"), lot code. A test print (2026-12-16) shows the longest item name of the seed in full |
| Penyerahan | A4 | as its detail |

The print window must use the paper size of the label printer, scale 100%, and no browser header. The dialog says so in one hint.

## Permission matrix

| Action (permission) | RM or FG warehouse staff | QC staff | Kepala QC | QC reader |
|---|---|---|---|---|
| Print Laporan Kualitas, Label QC (`qc:incoming:read` + PO category `read`) | allow | allow | allow | allow |
| See the tabs and the detail, print a `Penyerahan` (`qc:penyerahan:read` + PO category `read`) | allow | allow | allow | allow |
| Serahkan (`qc:penyerahan:submit` + PO category `read`) | deny | allow | allow | deny |
| Batalkan Penyerahan (`qc:penyerahan:reverse` + PO category `read`) | deny | deny | allow | deny |
| Unggah BA (`qc:incoming:decide` + PO category `read`) | deny | allow | allow | deny |

Roles are table-driven. The columns name the usual grants. The release gives the three new keys to no role: an administrator grants them.

## List loading mode

Both tabs: paged (user 2026-12-16), page and take in the URL, as the Incoming and Goods Issue lists.

## States

| Region | Empty | Loading | Error |
|---|---|---|---|
| Siap Diserahkan | "Belum ada lot untuk diserahkan. Lot muncul di sini setelah Keputusan Kualitas disimpan." With a filter: "Tidak ada lot yang cocok. Ubah filter." | table skeleton | "Gagal memuat daftar lot." with "Muat Ulang" |
| Riwayat | "Belum ada penyerahan." With a filter: "Tidak ada penyerahan yang cocok. Ubah filter." | table skeleton | "Gagal memuat riwayat penyerahan." with "Muat Ulang" |
| Serahkan dialog, changed data | – | – | 409: "Data lot berubah. Periksa lagi jumlahnya." The lines load again, typed quantities stay |
| Serahkan, Batalkan Penyerahan, and Unggah BA, lost answer | – | – | DS-M07, with the rules of lot-inspection → Uncertain save. The page shows the `Alert` after the dialog closes. Unggah BA opens again with "Lihat Unggahan BA" |
| Warehouse under stock opname | – | – | the existing message of the ledger, in the form |
| Print window blocked | – | – | the existing message of `print-host.ts` |

## Accessibility

Target: WCAG 2.2 AA. The status pill has text. Each row action names its lot: "Serahkan LOT-0012". The selection count and the messages of "Serahkan" are in a
polite live region. Below `sm` each table row becomes a block with labels. Targets are 44 px on touch.

## Differences from Fiori

| Difference | Fiori source | Decided by | Risk |
|---|---|---|---|
| Quantities per line in a dialog | Dialog → Usage; Object page | user 2026-12-16 (D2) | Many lots scroll inside the dialog. The title and the footer stay in view |

## Known deviations

- DS-F04: the dialog "Serahkan" has line items. The implementation adds it to `docs/DESIGN.md` → Known Deviations.
