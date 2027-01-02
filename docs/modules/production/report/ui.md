# Production — reports of output, materials, and oil — UI

Design rules: `docs/DESIGN.md`. Rules and criteria: [README.md](README.md).
Feature code (proposed): `apps/web/src/features/production/report/` and `apps/web/src/features/production/damage-kind/`.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-production-report.md`.

Status of every item in this file: planned. This file holds the requirements of `SA`. `ARC` adds the endpoints; "(ARC)" marks each one.
The terms have the meaning of the README. "The example week" stands there too, and the wireframes use it.

## Screen flow

```mermaid
flowchart LR
  menu["Sidebar: Produksi, Laporan"] --> hasil["Tab Hasil"]
  hasil -->|"Per Tanggal"| grid["Tab Hasil, view Per Tanggal"]
  hasil --> kemasan["Tab Kemasan"]
  hasil --> bibit["Tab Bibit"]
  hasil -->|"open a row"| request["Production request (P1)"]
  kemasan -->|"open a row"| request
  bibit -->|"open a row"| request
  kemasan -->|"Per Bagian"| kpi["Tab Kemasan, view Per Bagian"]
  menu2["Sidebar: Produksi, Jenis Kerusakan"] --> kinds["Lists of kinds and Bagian"]
  kinds -->|"Tambah, Ubah"| panel{{"Side panel"}}
```

Entry per role:

- Each reader enters at "Laporan" in the group "Produksi". Purchasing and the manager see only this entry there.
- Admin Produksi also sees "Jenis Kerusakan". A recorder without its key does not see it.

## Screens

| Route (ARC) | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/production/report` | Three tabs: Hasil, Kemasan, Bibit | `production:report:read` | CSV, Print PDF (read) | planned |
| `/production/damage-kind` | Two tabs: Jenis, Bagian | `production:damage-kind:write` | Add, rename, activate, deactivate | planned |

## Screen design decisions (frontend-design, 2026-12-29)

| Screen | Decision | Rules |
|---|---|---|
| Laporan | One list report with three tabs. The title is "Laporan Produksi". There is no primary action, because nobody creates anything here | DS-F01, F02; README BR2, BR12, BR16 |
| Range | One range control at the left of the filter row: "Hari Ini", "Minggu Ini", "Bulan Ini", "Pilih Tanggal". "Bibit" has the month range picker of Ringkasan in its place | README BR11, BR16; item-stock-live ui |
| Views of Hasil | A segmented switch "Total per Produk" and "Per Tanggal", in the table toolbar. The second view adds the switch "Jadi" and "Rework" | user Q5; README BR10 |
| Views of Kemasan | A segmented switch "Per Bahan" and "Per Bagian", at the same place as in "Hasil" | user Q16; README BR27 |
| Opened row | The detail opens under the row, in the same table. It holds a small table. The number of a request is a link only with the read key of P1, else plain text | user Q5; README BR9, BR14, BR20 |
| Colors | A mark of "Bibit" is a warning badge with a word, not only a color. No other number has a color | DS badge rules; README BR19 |
| Total | The total stands in the last line of the table, on each page, with the label "Total semua baris" | README BR21 |
| Jenis Kerusakan | A list report with the tabs "Jenis" and "Bagian". The add button of the tab is its one primary action. Add and rename use a side panel, because each form has at most three fields | DS-F01, F02; README BR25, BR26, BR29 |
| Phone | Each tab shows cards: the product or material, then its numbers. "Per Tanggal" scrolls to the side with a fixed first column | DS responsive rules |

## Elements

### Tab Hasil, view Total per Produk

```wireframe
Laporan Produksi @primary
Hasil | Kemasan | Bibit
Pilih Tanggal: 1 Mar 2027 - 5 Mar 2027 | Cari SKU atau nama
1 permintaan di rentang ini belum dimulai (200 pcs). @muted
Jadi memuat 400 pcs yang dilanjutkan dari barang setengah jadi. @muted
Produk (2) | [Total per Produk | Per Tanggal] | Kolom @muted | CSV | Print PDF
SKU | Nama | Rencana | Jadi | Belum Selesai | Setengah Jadi | Kurang | Rework @table
PP120E-NO1 | NO1 EXT | 1.400 | 1.393 | 0 | 400 | 7 | 50
A10M-HOL | HOLY SWEET ATOMIZER | 800 | 0 | 780 | 0 | 20 | 0
Total semua baris | | 2.200 | 1.393 | 780 | 400 | 27 | 50
< 1 > @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tabs | Hasil, Kemasan, Bibit | switch → the same page | read | AC29 |
| Range | from, to; the four choices | filter → list (ARC) | read | AC1, AC7, AC12, AC13 |
| Search | text on SKU and name | filter → list (ARC) | read | AC27 |
| Line "belum dimulai" | number and pieces of the requests that have not started. With the read key of P1, it links to the request list | – | read | AC8 |
| Line "dilanjutkan" | pieces in Jadi from half-made goods | – | read | AC8 |
| Table row | SKU, name, Rencana, Jadi, Belum Selesai, Setengah Jadi, Kurang, Rework | list (ARC) | read | AC2 to AC7, AC28 |
| Opened row | per request: production date, number, Jenis with its origin, status, and the six numbers. A Rework also shows its failed pieces | detail (ARC) | read | AC9 |
| Total | the six sums over all rows | with the list | read | AC26 |
| "CSV", "Print PDF" | all rows of the filter, with the total | report (ARC) | read | AC27 |

### Tab Hasil, view Per Tanggal

```wireframe
Laporan Produksi @primary
Hasil | Kemasan | Bibit
Pilih Tanggal: 1 Mar 2027 - 5 Mar 2027 | Cari SKU atau nama
Produk (1) | [Total per Produk | Per Tanggal] | [Jadi | Rework] | CSV | Print PDF
SKU | Nama | Sel 2 | Rab 3 | Jum 5 | Total @table
PP120E-NO1 | NO1 EXT | 393 | 600 | 400 | 1.393
Total semua baris | | 393 | 600 | 400 | 1.393
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Switch "Jadi", "Rework" | the chosen number | filter → grid (ARC) | read | AC10, AC11 |
| Column per date | the short day and the day of the month. A date without a value has no column | – | read | AC10 |
| Table row | SKU, name, pieces per date, total. An empty cell shows "–" | grid (ARC) | read | AC10, AC11 |
| Range above 31 days | the message at the range field. The table waits for a shorter range | – | read | AC12 |

### Tab Kemasan

```wireframe
Laporan Produksi @primary
Hasil | Kemasan | Bibit
Pilih Tanggal: 1 Mar 2027 - 5 Mar 2027 | Cari: SPRY-G120 | Kategori
Bahan (1) | [Per Bahan | Per Bagian] | Kolom @muted | CSV | Print PDF
SKU | Nama | Satuan | Terpakai | Rusak Vendor | Rusak Produksi | Persen Rusak @table
SPRY-G120 | SPRAY GOLD V1 120ML | Pcs | 1.420 | 2 | 25 | 1,9%
  Press 17: Patah leher 7 · Ganti botol 4 · Spray miring 1 · Tidak dirinci 5
  Botol 8: Isi kurang 8
  Vendor 2: Tidak dirinci 2
Total semua baris | | Pcs | 1.420 | 2 | 25 | 1,9%
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Kategori" | the categories of raw materials, and "Tipe FG" | filter → list (ARC) | read | AC18 |
| Table row | SKU, name, unit, Terpakai, Rusak Vendor, Rusak Produksi, Persen Rusak. The first order is Persen Rusak, the highest first | list (ARC) | read | AC14 to AC16, AC28 |
| Switch "Per Bahan", "Per Bagian" | the chosen view | switch → the same page | read | AC34 |
| Opened row, kinds | the pieces per Bagian and kind, then of the vendor, and "Tidak dirinci" | detail (ARC) | read | AC17, AC31, AC32, AC36 |
| Opened row, requests | per request: production date, number, product, Terpakai, Rusak Vendor, Rusak Produksi | detail (ARC) | read | AC17 |
| Total | one line per unit | with the list | read | AC18, AC19 |
| "CSV", "Print PDF" | all rows of the filter, with the total per unit. The print also shows the opened kinds of each row | report (ARC) | read | AC27, AC33 |

### Tab Kemasan, view Per Bagian

```wireframe
Laporan Produksi @primary
Hasil | Kemasan | Bibit
Pilih Tanggal: 1 Mar 2027 - 5 Mar 2027
Dikerjakan: 2.326 pcs. Rusak dari vendor tidak dihitung di sini. @muted
Bagian (3) | [Per Bahan | Per Bagian] | CSV | Print PDF
Bagian | Rusak Produksi | Persen @table
Press | 17 | 0,7%
  Patah leher: SPRY-G120 7 · Ganti botol: SPRY-G120 4 · Spray miring: SPRY-G120 1 · Tidak dirinci: SPRY-G120 5
Botol | 8 | 0,3%
Box | 0 | 0,0%
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line "Dikerjakan" | the pieces of BR28 | with the list (ARC) | read | AC34 |
| Table row | Bagian, Rusak Produksi, Persen. The first order is Rusak Produksi, the highest first | list (ARC) | read | AC34, AC35 |
| Opened row | the pieces per kind and material | detail (ARC) | read | AC34 |
| "CSV", "Print PDF" | one line per cause, Bagian, kind, and material, with the vendor lines. The print shows the kinds below each Bagian, and the vendor lines at the end | report (ARC) | read | AC33 |

### Tab Bibit

```wireframe
Laporan Produksi @primary
Hasil | Kemasan | Bibit
Mar 2027 - Mar 2027 | Cari SKU atau nama
Bibit (2) | Tanda di atas 5,0% @muted | CSV | Print PDF
SKU | Nama | Terpakai (ml) | Kebutuhan Resep (ml) | Selisih (ml) | Persen @table
FO-HOL | FRAGRANCE OIL HOLY SWEET | 2.100 | 1.764 | +336 | +19,0% Di luar batas
FO-NO1 | FRAGRANCE OIL NO1 | 68.600 | 67.978,4 | +621,6 | +0,9%
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Month range | from month, to month | filter → list (ARC) | read | AC20 |
| Text "Tanda di atas …" | the limit of BR19 | – | read | AC22 |
| Table row | SKU, name, Terpakai, Kebutuhan Resep, Selisih, Persen, badge "Di luar batas". The first order is the largest Persen, too much or too little | list (ARC) | read | AC20 to AC23, AC28 |
| Opened row | per request: production date, number, product, pieces, need, used oil, leftover, spill, thrown mix | detail (ARC) | read | AC25 |
| Total | none. Different oils are not added | – | – | – |
| Limit | one number field, in the settings of the administrator | save → setting (ARC) | administrator | AC22, AC24 |

### Jenis Kerusakan

```wireframe
Jenis Kerusakan @primary | Tambah Jenis @primary
Jenis | Bagian
Cari nama | Status: Aktif
Jenis (3) | Muat Ulang @muted
Nama | Penyebab | Bagian | Status | Aksi @table
Isi kurang | Produksi | Botol | Aktif | Ubah, Nonaktifkan
Muser | Produksi | Press | Aktif | Ubah, Nonaktifkan
Tulisan hilang | Vendor | – | Aktif | Ubah, Nonaktifkan
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Tambah Jenis", "Ubah" | name, causes, and the proposed Bagian when Produksi is a cause | side panel, save → kind (ARC) | write | AC30, AC32, AC36 |
| "Nonaktifkan", "Aktifkan" | the name in a confirmation | save → kind (ARC) | write | AC31 |
| Table row | name, causes, Bagian, state | list (ARC) | write | AC30 to AC32 |
| Tab "Bagian" | name, state, and the same actions with "Tambah Bagian" | side panel, save → Bagian (ARC) | write | AC35 |

## Permission matrix

| Action | Reader | Admin Produksi | Recorder at GP | Administrator | No key |
|---|---|---|---|---|---|
| Open the three tabs, CSV, print | allow | allow, with the read key | allow, with the read key | allow | deny |
| Open and change the lists of kinds and Bagian | deny | allow | deny | allow | deny |
| Choose a Bagian and a kind in a result (P3) | deny | allow, with the key of P3 | allow | allow | deny |
| Change the limit of "Bibit" | deny | deny | deny | allow | deny |

## List loading mode (FD04)

| Screen | Mode | Page size | maxPages | staleTime | Decided |
|---|---|---|---|---|---|
| Hasil, both views | paged | 25 | – | as the stock lists | user 2026-12-29 (Q12) |
| Kemasan, Bibit | paged | 25 | – | as the stock lists | user 2026-12-29 (Q12) |
| Jenis Kerusakan | paged | 25 | – | as the stock lists | **SA choice, user can change it** |

## List state in the URL (FD04)

| Screen | Key | Values | Default |
|---|---|---|---|
| Laporan | tab | hasil, kemasan, bibit | hasil |
| Hasil, Kemasan | from, to | dates | the current month |
| Kemasan | view | material or section | material |
| Hasil | view, measure | total or date; jadi or rework | total; jadi |
| Kemasan | category | a category of materials | all |
| Bibit | from month, to month | months | the current month |
| all | search, sort, page | – | the order of each table; page 1 |

## Messages

| Case | Where | Text |
|---|---|---|
| Range above 12 months | range field | "Rentang paling lama 12 bulan." |
| "Per Tanggal" above 31 days | range field | "Tampilan Per Tanggal paling banyak 31 hari. Pilih rentang yang lebih pendek, atau pakai Total per Produk." |
| Name in use | name field | "Jenis ini sudah ada: Patah leher." |
| No cause | cause field | "Pilih minimal satu penyebab." |
| Cause Produksi without a Bagian | Bagian field | "Pilih bagian untuk kerusakan produksi." |
| Deactivate a Bagian that a kind proposes | dialog | "Box masih diusulkan oleh jenis: Salah tekuk. Ubah bagian jenis itu dulu." |
| Deactivate a kind | confirmation | "Nonaktifkan Muser? Jenis ini tidak bisa dipilih lagi di hasil baru. Laporan lama tidak berubah." |
| Limit out of range | limit field | "Batas harus antara 0,1% dan 100,0%." |

## States

| Screen | Empty | Loading | Error |
|---|---|---|---|
| Hasil | "Tidak ada produksi yang dimulai di rentang ini." The line about requests that have not started still shows | skeleton rows | the message with "Coba Lagi" |
| Kemasan | "Tidak ada bahan terpakai di rentang ini." | skeleton rows | the message with "Coba Lagi" |
| Bibit | "Tidak ada bibit terpakai di bulan ini." | skeleton rows | the message with "Coba Lagi" |
| Kemasan, Per Bagian | each active Bagian with 0. Without finished requests, Persen is "–" | skeleton rows | the message with "Coba Lagi" |
| Jenis Kerusakan | "Belum ada jenis kerusakan." with "Tambah Jenis" | skeleton rows | the message with "Coba Lagi" |

## Print

- One shared print builder, neutral grayscale (DS-P01). No signature box, because a report is not a document of a handover.
- The head shows "Laporan Produksi", the tab, the view, the range, the filters, the time of the print, and the user (README BR22).
- "Total per Produk", both views of "Kemasan", and "Bibit" are A4 portrait. "Kemasan" prints the Bagian and the kinds below each row. "Per Tanggal" is A4 landscape, and each number stays on one line.
- The mark of "Bibit" prints as the words "Di luar batas".
