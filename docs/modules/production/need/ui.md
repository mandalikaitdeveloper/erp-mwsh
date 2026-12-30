# Production — what to make, from the sales — UI

Design rules: `docs/DESIGN.md`. Rules and criteria: [README.md](README.md).
Feature code (proposed): `apps/web/src/features/production/need/`.
Routes (proposed): `apps/web/src/app/(application)/production/need/`.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-production-need.md`.

Status of every item in this file: planned. This file holds the requirements of `SA`. `ARC` adds the endpoints; "(ARC)" marks each one.
In this file, "request" is a Permintaan Produksi (P1). The examples use the fixture of the README.

## Screen flow

```mermaid
flowchart LR
  menu["Sidebar: Kebutuhan Produksi"] --> list["List: Perlu Dibuat, Produk Baru, Semua"]
  list -->|"Atur Target"| target{{"Side panel: target and busy months"}}
  target --> list
  list -->|"product"| panel{{"Side panel: calculation and own number"}}
  panel --> list
  list -->|"tick, then Buat n Permintaan"| saved["One request per product (P1)"]
  saved --> list
  saved -->|"Lihat Jadwal"| week["Permintaan Produksi, tab Jadwal (P1)"]
```

Entry: the sidebar item stands in the group "Produksi", before "Permintaan Produksi". It has no badge.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/production/need` | The products to make, the shortest stock first | `production:need:read` | Atur Target, Angka Khusus (`production:need:write`); Buat Permintaan (`production:request:write`) | planned |
| `/production/request/$slug` (P1, changed) | The history has one more line for a request from this page | `production:request:read` | none new | planned |

## Screen design decisions (frontend-design, 2026-12-30)

| Screen | Decision | Rules |
|---|---|---|
| List | One page, not a list with a second form. The user ticks, types, and saves in one place, as in "Buat Rework" | DS-F01, F02; README BR16; Rework `ui.md` |
| Primary action | "Buat {n} Permintaan" in the footer. It shows after the first tick. "Atur Target" is an outline button beside the title | DS-B01, B02 |
| Choices | Three tabs with their count. The first one is the work list, so a planner sees only what is missing | README BR14 |
| Sales of the months | One line above the table with the total of each month. A person can then see an odd month | README BR2, W3 |
| Settings | Two side panels: one for all products, one for a single product. Neither has a page | DS-F04; README BR4, BR5, BR10 |
| Forecast beside the month | Both numbers are pieces, not percentages. The Growth of the forecast compares with the month before, so two percentages side by side would mislead | README BR21, Q10 |
| Calculation | The panel of a product shows each step of its number. DRP has the same kind of detail, and its users know it | **SA choice, user can change it** |
| Date | One field above the table sets the date of all ticked rows. A row can still have its own date | README Q7; **SA choice, user can change it** |
| Low stock | No color and no icon. The order of the list shows it already | README BR14; **SA choice, user can change it** |

User decisions: the running number (Q2), the busy month (Q3, Q10), the 40 days (Q6, Q11), several requests at once (Q7), and the list mode (Q8).

## Elements

The heading of each section is the name in the column "Screen" of the README criteria.

### List

Route `/production/need`. Task: Admin Produksi decides each day or each week what to make next. Floorplan: list report with a form head.

```wireframe
Kebutuhan Produksi @primary | Atur Target
Penjualan: Sep 2026 82.739, Okt 2026 94.587, Nov 2026 91.207 pcs @muted
Stok dan permintaan harus cukup untuk 40 hari. Kenaikan: Feb 2027 +25% @muted
Perlu Dibuat (71) | Produk Baru (6) | Semua (190)
Cari SKU atau nama produk | Gudang Produksi | Tanggal untuk Semua: 4 Jan 2027 | Dipilih 2
Produk | Jual per Hari | Stok | Cukup untuk | Dalam Rencana | Perlu Dibuat | Jumlah | Tanggal Produksi @table
[x] A10M-GOR | 267,5 | 257 | 0 hari | 0 | 10.443 | 4.500 | 4 Jan 2027
[x] PP120P-NO1 | 34,3 | 27 | 0 hari | 0 | 1.345 | 1.345 | 5 Jan 2027
[ ] PW110E-GOR | 139,0 | 330 | 2 hari | 1.497 | 3.734 | – | –
[ ] V2E-MAS, Proyeksi dari V2E-CHA, rilis Feb 2027 | – | 0 | 33 hari | 0 | 1.349 | – | –
[ ] V2E-HOL | 76,7 | 2.927 | 38 hari | 0 | 142 | – | –
< 1 2 3 > @muted | Batal @muted | Buat 2 Permintaan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line "Penjualan" | The three months, each with the total of its sales | `GET` list (ARC) | `production:need:read` | AC1, AC7 |
| Line of the target | Target hari, and each Kenaikan bulan that is not 0 and lies in the range | `GET` list (ARC) | `production:need:read` | AC3, AC9 |
| Notice of a missing month | Shows when the newest closed month has no sales | – | `production:need:read` | AC7 |
| Tabs | "Perlu Dibuat ({n})", "Produk Baru ({n})", "Semua ({n})" | pick → `GET` list (ARC). The ticks stay | `production:need:read` | AC1, AC2, AC14 |
| Search | SKU, name | type → `GET` list (ARC). The ticks stay | `production:need:read` | AC19 |
| Table row | SKU and name, Jual per hari with one decimal, Stok, Cukup untuk, Dalam rencana, Perlu dibuat. The first column also has the marks "Produk baru" and "Resep belum valid". Its texts are "Isi perkiraan", "Tanpa penjualan", and "Proyeksi dari {SKU}, rilis {bulan}" | `GET` list (ARC) | `production:need:read` | AC1, AC2, AC5, AC6, AC8, AC15 to AC18, AC22, AC24 |
| Product link | SKU | open → product panel | `production:need:read` | AC4 |
| "Atur Target" | – | open → target panel | `production:need:read`; the fields need `production:need:write` | AC3, AC9 |
| Checkbox | At most 25 ticked products. A row without a Perlu dibuat can be ticked too. A row with "Resep belum valid" has no checkbox | tick → open "Jumlah" and "Tanggal Produksi" | `production:request:write` | AC10, AC14, AC19, AC20 |
| "Gudang Produksi" | The user's STANDARD Warehouses, by P1 BR6. Filled in when the user has one | pick | `production:request:write` | AC10 |
| "Tanggal untuk Semua" | Today or later (P1 BR4) | pick → set the date of each ticked row | `production:request:write` | AC10 |
| "Jumlah" | Whole number of 1 or more. First the Perlu dibuat of the row, or empty when it is 0 or "–" | type | `production:request:write` | AC10 |
| "Tanggal Produksi" | Today or later (P1 BR4) | pick | `production:request:write` | AC10 |
| "Buat {n} Permintaan" | GP, and for each row the FG, the quantity, the date, and the Dalam rencana that the page showed; an idempotency key | save → `POST` (ARC). Then load the list again | `production:request:write` | AC10 to AC12, AC25 |
| Pager | page, page size, total | change page → `GET` list (ARC). The ticks stay | `production:need:read` | AC19 |

Leaving the page with a ticked row asks "Buang isian?".
A reader without `production:request:write` sees no checkbox, no "Gudang Produksi", no date, and no footer.

### Target panel

Side panel from "Atur Target". Task: a planner sets how much stock is wanted, and prepares a busy month.

```wireframe
Atur Target @primary
Target Hari: 40
Stok dan permintaan yang belum jadi harus cukup untuk jumlah hari ini. @muted
Diubah S1, 30 Des 2026 10.15 @muted
Kenaikan Penjualan
Bulan | Kenaikan (%) | Perkiraan di Sini | Forecast | Diubah @table
Jan 2027 | 0 | 91.478 | 111.310 | –
Feb 2027 | 25 | 103.282 | 149.932 | S1, 30 Des 2026 10.15
Mar 2027 | 0 | 91.478 | – | –
Batal @muted | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Target Hari" | Whole number from 1 to 120 | type | `production:need:write` | AC9 |
| Table "Kenaikan Penjualan" | This month and the next 12, each with a whole number from −50 to 200, the last editor, and the time | type | `production:need:write` | AC3, AC4 |
| "Perkiraan di Sini", "Forecast" | The two totals of BR21 per month, in pieces. The first one changes while the user types. A helper text says that the forecast has no safety stock | `GET` settings (ARC) | `production:need:read` | AC21 |
| "Simpan" | The Target hari and each changed month | save → `PUT` settings (ARC). Then load the list again | `production:need:write` | AC3, AC9, AC20 |

A reader without `production:need:write` sees the same numbers as text, without "Simpan".

### Product panel

Side panel from the SKU. Task: a planner checks where a number comes from, or types a better one.

```wireframe
A10M-GOR | GORGEOUS TUBEROSE - 10ML ATOMIZER @primary
Penjualan: Sep 7.431, Okt 8.503, Nov 8.408
24.342 dalam 91 hari = 267,5 per hari
Bulan | Hari | Per Hari | Perkiraan Terjual @table
Des 2026 | 2 | 267,5 | 535
Jan 2027 | 31 | 267,5 | 8.292
Feb 2027 | 7 | 267,5 | 1.872
Target 40 hari 10.700, stok 257, dalam rencana 0
Perlu dibuat 10.443 @primary
Permintaan yang Belum Selesai: tidak ada @muted
Angka Khusus
Bulan | Terjual Sebulan | Alasan | Aksi @table
Jan 2027 | 12.000 | Promo | Hapus
Tambah Bulan | Batal @muted | Simpan @primary
```

A new product with a Projection has this part in place of the line of its average:

```wireframe
V2E-MAS | MASTERPIECE - 2ML EXTRAIT @primary
Proyeksi Prodev: acuan V2E-CHA, rilis Feb 2027 | Buka Proyeksi
Bulan | Proyeksi | Terjual @table
Feb 2027 | 1.000 | –
Mar 2027 | 900 | –
Target 40 hari sejak 1 Feb 2027: 1.349
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Sales | The three months, their sum, the number of days, and Jual per hari | `GET` product (ARC) | `production:need:read` | AC4, AC17 |
| Table of the range | Each month inside the Target hari: the counted days, the expected sales per day, and their product. A Kenaikan bulan, an Angka khusus, or a Projection has a short text, for example "naik 25%", "angka khusus", or "proyeksi" | `GET` product (ARC) | `production:need:read` | AC3 to AC5, AC23 |
| "Proyeksi Prodev" | Only for a product with a Projection: the reference, the launch month, and for each month the forecast beside the real sales | open → `/prodev/$id`. The link needs `prodev:read` | `production:need:read` | AC22, AC24 |
| Result | Target, Stok as one sum, Dalam rencana, Perlu dibuat | `GET` product (ARC) | `production:need:read` | AC4, AC8 |
| "Permintaan yang Belum Selesai" | Each open request: number, date, status, and counted pieces | open → the request (P1). The link needs `production:request:read` | `production:need:read` | AC8 |
| "Angka Khusus" | This month and the next 12: a whole number of 0 or more, a reason, the last editor, and the time | type, "Tambah Bulan", "Hapus" | `production:need:write` | AC4, AC5, AC16, AC23 |
| "Simpan" | Each new, changed, and removed Angka khusus of this product | save → `PUT` product (ARC). Then load the list again | `production:need:write` | AC4, AC5, AC16 |

### Request (P1)

The history of a request from this page has the line of AC13. The request shows the status of its product when it is New Launching or Discontinue (AC25). No other part of the page changes.

## Permission matrix

| Action | Reader | Planner | Request maker without `production:need:write` |
|---|---|---|---|
| See the list and the two panels | allow | allow | allow, with `production:need:read` |
| Change the Target hari, a Kenaikan bulan, or an Angka khusus | deny | allow | deny |
| Create requests from the list | deny | allow, with `production:request:write` | allow, with `production:need:read` |

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | maxPages | staleTime | Decided |
|---|---|---|---|---|---|
| List | paged | 25 | – | `ARC` | user 2026-12-30 (Q8) |

## List state in the URL (FD04)

| Key | Values | Default |
|---|---|---|
| `view` | `need`, `new`, `all` | `need` |
| `search` | text | empty |
| `page` | whole number of 1 or more | 1 |

A change of the tab or the search goes back to page 1. The ticks and the entries are not in the URL.

## Messages

| Situation | Channel | Indonesian text |
|---|---|---|
| The newest closed month has no sales | notice above the table | "Penjualan Des 2026 belum ada di ERP. Hitungan memakai Sep sampai Nov 2026." |
| Requests saved | toast, with "Lihat Jadwal" | "2 permintaan dibuat." |
| BR17 | error above the table | "Kebutuhan PP120P-NO1 berubah sejak halaman dibuka. Angkanya sudah diperbarui. Periksa, lalu simpan lagi." |
| A recipe with an invalid line | error above the table | "Resep PP120P-NO1 punya bahan yang tidak valid. Tidak ada permintaan yang dibuat." |
| The 26th tick | toast | "Paling banyak 25 produk sekali simpan." |
| Fields of the list | below the field | "Isi jumlah 1 atau lebih.", "Pilih tanggal hari ini atau sesudahnya.", "Pilih Gudang Produksi." |
| Fields of the panels | below the field | "Isi 1 sampai 120 hari.", "Isi -50 sampai 200.", "Isi 0 atau lebih.", "Isi alasan." |
| Settings saved | toast | "Target disimpan.", "Angka khusus disimpan." |
| New product without a number | text in the row | "Isi perkiraan" |
| Recipe that P1 refuses | mark in the row | "Resep belum valid" |
| Product with a Projection | text in the row | "Proyeksi dari V2E-CHA, rilis Feb 2027" |
| Cukup untuk above the known numbers | cell | "> 92 hari", "> 365 hari" |
| Helper text of the column "Forecast" | tooltip of the head | "Forecast produk dari PPIC, tanpa stok pengaman." |
| Product without sales | text in the row | "Tanpa penjualan" |
| Line in the history (P1) | history | "Dibuat dari Kebutuhan Produksi: perlu dibuat 10.443, cukup untuk 0 hari" |

## States

| Screen | Empty | Loading | Error |
|---|---|---|---|
| List, "Perlu Dibuat" | "Semua produk cukup untuk 40 hari." | table skeleton | "Kebutuhan Produksi tidak dapat dimuat", with "Coba Lagi" |
| List, "Produk Baru" | "Tidak ada produk baru." | table skeleton | as above |
| List, no result of the search | "Produk tidak ditemukan. Ubah pencarian." | – | – |
| List, no sales in ERP | "Belum ada penjualan di menu Issuance, jadi kebutuhan belum bisa dihitung." | – | – |
| Panels | – | "Memuat hitungan..." | "Hitungan tidak dapat dimuat", with "Coba Lagi" |
