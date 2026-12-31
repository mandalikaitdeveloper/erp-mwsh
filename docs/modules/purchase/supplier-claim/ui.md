# Purchase — supplier claim — UI

Design rules: `docs/DESIGN.md`. Rules and criteria: [README.md](README.md).
Feature code (proposed): `apps/web/src/features/purchase/claim/` and `apps/web/src/features/qc/return/`.
Routes (proposed): `apps/web/src/app/(application)/purchase/claim/` and `apps/web/src/app/(application)/qc/return/`.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-supplier-claim.md`.

Status of every item in this file: planned. This file holds the requirements of `SA`. `ARC` adds the endpoints; "(ARC)" marks each one.
The examples use the fixture of the README. A real PO has a number such as `PO-202701-000012`.

## Screen flow

```mermaid
flowchart LR
  result["Hasil Produksi (P3): Rusak vendor"] -->|"Selesai Produksi"| retur["Retur ke QC: document of the day"]
  add{{"Side panel: Tambah Barang Rusak"}} --> retur
  retur -->|"Periksa"| check{{"Side panel: Periksa"}}
  check -->|"Rusak dari Supplier"| open["Klaim Supplier: Belum Diklaim"]
  arrival["QC Incoming: REJECT"] --> open
  ba["BA Selisih Vendor (P8)"] --> open
  open -->|"Buat Klaim"| claim["Klaim document"]
  open -->|"Tidak Diklaim"| closed["Riwayat"]
  claim -->|"Isi Hasil"| hasil{{"Side panel: Hasil"}}
  hasil --> claim
  claim -->|"Kembalikan ke Supplier"| ship["Retur ke QC, tab Kirim ke Supplier"]
  claim -->|"Selesai"| closed
```

Entry points: "Retur ke QC" stands in the group "QC Incoming", after "Incoming". "Klaim Supplier" stands in the group "Purchasing", after "PO Delivery". Neither has a badge.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/qc/return` | The documents that wait for QC, the pieces to send back, and the history | `qc:return:read` | Tambah Barang Rusak (`qc:return:write`); Catat Kiriman (`qc:return:decide`) | planned |
| `/qc/return/$slug` | One document with its lines and checks | `qc:return:read` | Ubah and Hapus of a Warehouse line (`qc:return:write`); Periksa and Batalkan Periksa (`qc:return:decide`) | planned |
| `/purchase/claim` | The Temuan and claims, and the recap per supplier | `purchase:claim:read` | Pilih PO, Tidak Diklaim, Buka Lagi, Buat Klaim (`purchase:claim:write`) | planned |
| `/purchase/claim/$slug` | One claim with the answer of the supplier | `purchase:claim:read` | Isi Hasil, Izin Barang, Tambah Temuan, Keluarkan, Batalkan Klaim (`purchase:claim:write`) | planned |
| `/purchase/po/$slug` (changed) | "Temuan dan Klaim" in place of "Tindak Lanjut REJECT" | as today | none | planned |
| `/warehouse/stock/rm/disposal/new` (changed) | The form shows the held pieces | as today | as today | planned |

## Screen design decisions (frontend-design, 2026-12-30)

| Screen | Decision | Rules |
|---|---|---|
| Two pages | QC and Purchasing work at different times and see different data. So each team has its own page | README BR32 |
| Retur document | One table, one line per item and request. QC checks a line in a side panel, so the other lines stay in view | DS-F04; README BR5 |
| Check form | QC types three numbers, and the page calculates the fourth. The first number is filled in. A normal line needs one entry and one lot code | README BR5, BR6 |
| Klaim list | The user ticks rows and then chooses "Buat Klaim" or "Tidak Diklaim", as in "Buat Rework" and "Kebutuhan Produksi" | DS-F01; README BR14, BR15 |
| Primary action | "Buat Klaim" in the footer of the list. "Simpan" in each side panel. The claim document has none, because each line has its own action | DS-B01, B02 |
| Kelebihan Kiriman | A plain number beside the value. No color, because it is no error | README BR11; **SA choice, user can change it** |
| Files of a claim | One place for the whole claim, not per line. A credit note often covers several lines | README BR24; **SA choice, user can change it** |
| Izin Barang | A select in the row of the claim line. It saves at once with a confirmation, because the pieces can be gone after it | README BR26; **SA choice, user can change it** |
| Recap | A tab of the same page, not a report page. The same people read it | README BR30 |
| Words of QC | The pages of QC say "Issue", never "reject". The pages of Purchasing keep "REJECT", as today | Decision BR30 |

User decisions: the way over QC (Q2), four sources (Q3), four results (Q4), and the document of a day (Q5). Also the lot code (Q6), one supplier per claim (Q7), and the list mode with the recap (Q12).

## Elements

The heading of each section is the name in the column "Screen" of the README criteria.

### Retur list

Route `/qc/return`. Task: QC sees which broken goods wait for a check. Staff of GP and GM add goods that they found. Floorplan: list report with three tabs.

```wireframe
Retur ke QC @primary | Tambah Barang Rusak @primary
Menunggu QC (2) | Kirim ke Supplier (1) | Riwayat
Cari nomor, SKU, atau nama barang | Gudang: Semua
Nomor | Tanggal | Gudang | Barang | Menunggu | Sudah Diperiksa @table
RQC-PRD-27-01-001 | 11 Jan 2027 | Gudang Produksi | 4 | 3 | 1
RQC-PRD-27-01-002 | 12 Jan 2027 | Gudang Produksi | 1 | 1 | 0
< 1 > @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tabs | "Menunggu QC ({n})", "Kirim ke Supplier ({n})", "Riwayat" | pick → `GET` list (ARC) | `qc:return:read`; the second one needs `qc:return:decide` | AC2, AC28 |
| Search and Gudang | number, SKU, name; the user's Warehouses | type or pick → `GET` list (ARC) | `qc:return:read` | AC2 |
| Table row | number, date, Warehouse, number of lines, of waiting lines, and of checked lines | open → `/qc/return/$slug` | `qc:return:read` | AC1, AC2 |
| "Tambah Barang Rusak" | – | open → side panel | `qc:return:write` | AC3 |
| Pager | page, page size, total | change page → `GET` list (ARC) | `qc:return:read` | AC2 |

The side panel "Tambah Barang Rusak":

```wireframe
Tambah Barang Rusak @primary
Gudang: Gudang Produksi | Barang: MBC-120DB
Jumlah: 93 | Tersedia 500 @muted
Alasan: retak | Foto: 1 dari 5
Batal @muted | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Gudang" | The user's STANDARD RM Warehouses. Filled in when the user has one | pick | `qc:return:write` | AC3 |
| "Barang" | RM items with Tersedia above 0 in this Warehouse | pick | `qc:return:write` | AC3 |
| "Jumlah" | Above 0 and at most Tersedia, with the decimals of the item | type | `qc:return:write` | AC3 |
| "Alasan", "Foto" | Text of 1 to 500 characters; at most 5 photos | type, upload | `qc:return:write` | AC3 |
| "Simpan" | The line and an idempotency key | save → `POST` line (ARC) | `qc:return:write` | AC3 |

### Retur document

Route `/qc/return/$slug`. Task: QC checks each line of the day. Floorplan: object page with one table and the history.

```wireframe
RQC-PRD-27-01-001 @primary | Menunggu QC
Gudang Produksi, 11 Jan 2027 @muted
Barang | Asal | Jumlah | Rusak dari Supplier | Bukan dari Supplier | Masih Layak | Aksi @table
MB120V1-W | Produksi PP120E-MAS | 13 | 9 | 1 | 2 | Lihat
MBC-120W | Produksi PP120E-MAS | 8 | – | – | – | Periksa
PHB120E-MAS | Produksi PP120E-MAS | 34 | – | – | – | Periksa
A10M-R | Produksi A10M-ROM | 120 | – | – | – | Periksa
Riwayat @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | item, the request or "Ditemukan di gudang" with its reason, quantity, and the three numbers of the check. "Tidak diterima {n}" stands below the quantity | `GET` document (ARC) | `qc:return:read` | AC1, AC5, AC8, AC10 |
| Origin parts | Below a checked line: each part with its quantity, PO, photos, and the status of its Temuan. QC also sees the supplier; staff of GP and GM do not | `GET` document (ARC) | `qc:return:read` | AC7, AC32 |
| Request link | number of the request | open → the request (P1). The link needs `production:request:read` | `qc:return:read` | AC1 |
| "Ubah", "Hapus" | Only on a waiting Warehouse line | save → `PATCH` or `DELETE` line (ARC) | `qc:return:write` | AC4 |
| "Periksa" | Only on a waiting line. Not for the user who added it | open → side panel | `qc:return:decide` | AC5, AC33 |
| "Batalkan Periksa" | A reason | confirm → `POST` cancel (ARC) | `qc:return:decide` | AC9 |
| "Riwayat" | each change with the user, the time, the values, and the reason | `GET` document (ARC) | `qc:return:read` | AC35 |

### Check form

Side panel "Periksa". Task: QC counts the pieces and says who caused the damage.

```wireframe
Periksa MB120V1-W @primary
Dari produksi PP120E-MAS, 11 Jan 2027: 13 pcs @muted
Jumlah Diterima: 12 | Alasan Selisih: 1 tidak ditemukan
Rusak dari Supplier: 9 | Masih Layak: 2
Bukan dari Supplier: 1 @muted
Asal Barang yang Rusak dari Supplier
Jumlah | Kode Lot atau PO | Catatan | Foto @table
6 | LOT-A, PO-1 | retak di leher | 2
3 | PO tidak diketahui | – | 0
Tambah Asal | Batal @muted | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Jumlah Diterima" | Starts with the quantity of the line. From 0 to this quantity | type | `qc:return:decide` | AC5, AC6 |
| "Alasan Selisih" | Shows when Jumlah Diterima is below the quantity | type | `qc:return:decide` | AC5 |
| "Rusak dari Supplier", "Masih Layak" | Start with Jumlah Diterima and 0. Together at most Jumlah Diterima | type | `qc:return:decide` | AC5, AC6 |
| "Bukan dari Supplier" | Calculated while the user types | – | `qc:return:decide` | AC5, AC8 |
| Origin row | quantity; a lot code, a PO of the list, or "PO tidak diketahui"; note; photos | type, scan, pick, "Tambah Asal" → `GET` lot or POs of the item (ARC) | `qc:return:decide` | AC7 |
| "Simpan" | the numbers, the parts, and an idempotency key | save → `POST` check (ARC). Then load the document again | `qc:return:decide` | AC5, AC7, AC8, AC34 |

One origin row is there from the start, with the whole quantity. The table hides when Rusak dari Supplier is 0.
The list of POs shows the number, the supplier, and the date of the receipt. It has only POs of the QC categories of the user, and no price (README BR32).

### Kirim ke Supplier

Tab of `/qc/return`. Task: QC sends back the pieces that Purchasing has released for the supplier.

```wireframe
Menunggu QC (2) | Kirim ke Supplier (1) | Riwayat
Klaim | Supplier | Barang | PO | Jumlah @table
KLS-27-01-001 | X | MBC-120W | PO-2 | 8
```

```wireframe
Kirim ke Supplier: KLS-27-01-001 @primary
Barang | PO | Belum Dikirim | Jumlah @table
MBC-120W | PO-2 | 8 | 8
Tanggal Kirim: 14 Jan 2027 | Nomor Surat Jalan: SJ-RT-01 | Foto: 1 dari 5
Batal @muted | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Row | claim, supplier, item, PO, and the quantity that is not sent yet | open "Catat Kiriman" → side panel | `qc:return:decide` | AC28 |
| Panel | per line a quantity up to the rest, the date (not after today), the Surat Jalan number, and photos | save → `POST` shipment (ARC) | `qc:return:decide` | AC28 |
| "Balik Kiriman" in "Riwayat" | A reason | confirm → `POST` reversal (ARC) | `qc:return:decide` | AC28 |

### Klaim list

Route `/purchase/claim`. Task: Purchasing decides what to ask from which supplier. Floorplan: list report with four tabs.

```wireframe
Klaim Supplier @primary | CSV
Belum Diklaim (9) | Klaim Berjalan (0) | Riwayat | Per Supplier
Cari SKU, nama barang, atau PO | Supplier: Semua | Sumber: Semua
Barang | Supplier | PO | Jumlah | Sumber | Umur | Kelebihan Kiriman | Nilai | Foto @table
[x] MB120V1-W | X | PO-1 | 6 | Rusak saat produksi | 0 hari | 65 | CNY 24 | 2
[ ] MB120V1-W | – | Pilih PO | 3 | Rusak saat produksi | 0 hari | – | – | 0
[x] MBC-120W | X | PO-2 | 8 | Rusak saat produksi | 0 hari | 0 | CNY 8 | 1
[ ] PB2E-GOR | L | PO-5 | 40 | Kurang kirim | 0 hari | 0 | IDR 10.000 | 1
[ ] PHB120E-MAS | Y | PO-6 | 30 | Reject saat datang | 0 hari | 0 | CNY 270 | 3
< 1 > @muted | 2 dipilih, supplier X, CNY 32 @muted | Tidak Diklaim | Buat Klaim @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tabs | "Belum Diklaim ({n})", "Klaim Berjalan ({n})", "Riwayat", "Per Supplier" | pick → `GET` list (ARC). The ticks go away | `purchase:claim:read` | AC11, AC15, AC31, AC37 |
| Search and filters | SKU, name, PO; supplier; source | type or pick → `GET` list (ARC). The ticks stay | `purchase:claim:read` | AC31 |
| Table row | item, supplier, PO, quantity, source, age, Kelebihan Kiriman, value, number of photos. The number opens the photos | `GET` list (ARC) | `purchase:claim:read` | AC11, AC12, AC32 |
| "Pilih PO" | The POs of this item with a receipt on or before the date of the Temuan. A PO that is there can be corrected the same way | save → `PATCH` Temuan (ARC) | `purchase:claim:write` | AC14 |
| Checkbox | At most 25 ticks. Not for an own finding (README BR33) | tick → footer | `purchase:claim:write` | AC15, AC16, AC33 |
| "Tidak Diklaim" | One reason for all ticked rows | confirm → `POST` (ARC) | `purchase:claim:write` | AC15 |
| "Buat Klaim" | A dialog with "Tanggal Diminta" (today) and "Catatan". Off while a ticked row has no PO, or with two suppliers. A text says why | save → `POST` claim (ARC). Then open the claim | `purchase:claim:write` | AC16 |
| Row of "Klaim Berjalan" | number, supplier, date, status, number of lines, value, and the age in days | open → `/purchase/claim/$slug` | `purchase:claim:read` | AC21 |
| Row of "Riwayat" | finished and cancelled claims, and Temuan with "Tidak Diklaim" or "Dibatalkan". "Buka Lagi" on a "Tidak Diklaim" row | confirm with a reason → `POST` (ARC) | read: `purchase:claim:read`; "Buka Lagi": `purchase:claim:write` | AC15 |
| "CSV" | each row of the tab and its filters | download → `GET` report (ARC) | `purchase:claim:read` | AC31 |
| Pager | page, page size, total | change page → `GET` list (ARC). The ticks stay | `purchase:claim:read` | AC31 |

A reader without `purchase:claim:write` sees no checkbox and no footer. Leaving the page with a ticked row asks nothing, because no entry gets lost.

### Klaim document

Route `/purchase/claim/$slug`. Task: Purchasing records the answer of the supplier, and later the receipt. Floorplan: object page with one table and the history.

```wireframe
KLS-27-01-001 @primary | Menunggu Realisasi | Print PDF | Batalkan Klaim
Supplier X, diminta 12 Jan 2027, nilai CNY 32 @muted
Barang | PO | Jumlah | Hasil | Izin Barang | Aksi @table
MB120V1-W | PO-1 | 6 | Barang Pengganti 6, dijanjikan | Tahan | Isi Hasil
MBC-120W | PO-2 | 8 | Barang Pengganti 5, dijanjikan; Uang Kembali 3, CNY 3, dijanjikan | Kembalikan ke Supplier | Isi Hasil
Tambah Temuan
Berkas: nota-kredit.pdf | Tambah Berkas
Riwayat @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Head | number, supplier, date, status, value, note | `GET` claim (ARC) | `purchase:claim:read` | AC16, AC21 |
| Table row | item, PO, quantity, source, each Hasil with its state, the Izin Barang, the photos, and a shipment back. A "Dibatalkan" line is grey | `GET` claim (ARC) | `purchase:claim:read` | AC13, AC21, AC28 |
| "Isi Hasil" | – | open → side panel | `purchase:claim:write` | AC18 to AC23 |
| "Izin Barang" | Tahan, Kembalikan ke Supplier, Boleh Dimusnahkan. Not for "Kurang kirim" | pick, confirm → `PATCH` line (ARC) | `purchase:claim:write` | AC26, AC27 |
| "Keluarkan" | Only on a line without a Hasil, and not on the last line | confirm → `DELETE` line (ARC) | `purchase:claim:write` | AC17 |
| "Tambah Temuan" | The Temuan of this supplier with "Belum Diklaim" | tick, save → `POST` lines (ARC) | `purchase:claim:write` | AC17 |
| "Batalkan Klaim" | A reason. Only without any Hasil | confirm → `POST` cancel (ARC) | `purchase:claim:write` | AC17 |
| "Berkas" | At most 10 files: name, user, and time. PDF, JPG, PNG, or WEBP | open; upload or remove → `POST` or `DELETE` file (ARC). No remove after "Selesai" | read: `purchase:claim:read`; change: `purchase:claim:write` | AC24 |
| "Print PDF" | the claim with the supplier batch and the photos | print | `purchase:claim:read` | AC24 |
| "Riwayat" | each change with the user, the time, the values, and the reason | `GET` claim (ARC) | `purchase:claim:read` | AC35 |

The side panel "Hasil":

```wireframe
Hasil MBC-120W, 8 pcs @primary
Hasil | Jumlah | Nilai | Diterima @table
Barang Pengganti | 5 | – | 3 Feb 2027
Uang Kembali | 3 | CNY 3 | 5 Feb 2027
Tambah Hasil | 8 dari 8 pcs terisi @muted
Batal @muted | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Hasil" | Barang Pengganti, Uang Kembali, Potong PO Berikutnya, Tidak Diganti | pick | `purchase:claim:write` | AC18 |
| "Jumlah" | Above 0. All rows together make the quantity of the line | type | `purchase:claim:write` | AC18 |
| "Nilai" | Only for the two results with money. Starts with quantity × unit price | type | `purchase:claim:write` | AC20 |
| "Diterima" | Empty while it is "Dijanjikan". A date (not after today), or for Potong PO Berikutnya another PO of the supplier | pick | `purchase:claim:write` | AC21, AC22 |
| "Alasan" | For Tidak Diganti, and for the change of a saved Hasil | type | `purchase:claim:write` | AC18, AC23 |
| Text of the PO | "Open PO-1: 6" below a Barang Pengganti, so that Purchasing sees if the goods came | – | `purchase:claim:read` | AC19, AC23 |
| "Simpan" | all rows of the line and an idempotency key | save → `PUT` Hasil (ARC) | `purchase:claim:write` | AC18 to AC23 |

A row that is received is text. The panel then keeps it as it is.

### Per Supplier

Tab of `/purchase/claim`. Task: Purchasing and the manager compare the suppliers.

```wireframe
Dari: Jan 2027 | Sampai: Jan 2027 | CSV
Supplier | Temuan | Rusak saat Produksi | Rusak di Gudang | Reject saat Datang | Kurang Kirim | Nilai (IDR) | Belum Selesai @table
Z | 2 | 120 | 0 | 0 | 0 | 1.584.000 | 120
Y | 2 | 34 | 0 | 30 | 0 | 1.267.200 | 64
X | 4 | 17 | 80 | 0 | 0 | 448.800 | 97
L | 1 | 0 | 0 | 0 | 40 | 10.000 | 40
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Dari", "Sampai" | Months. Both start with this month | pick → `GET` recap (ARC) | `purchase:claim:read` | AC30 |
| Table row | supplier, number of Temuan, quantity per source, value in IDR, and the quantity that is not finished | open the row → the quantity per Hasil and of "Tidak Diklaim", and the amounts per currency | `purchase:claim:read` | AC30 |
| Row "Belum diketahui" | Temuan without a PO. The last row. No value | – | `purchase:claim:read` | AC30 |

### Changed screens of other modules

| Screen | Change | AC |
|---|---|---|
| Result form (P3) | A text beside a Rusak vendor that QC has checked: "Diperiksa QC: diterima 12". A lower number shows an error. "Batalkan Mulai" is off, with the reason | AC10 |
| PO detail | "Temuan dan Klaim": item, quantity, source, status, and Hasil, with a link to the claim. The link needs `purchase:claim:read` | AC25 |
| PO Tracking | No new element. The indicator "Masalah Pengiriman" still counts a "Reject saat datang" only | AC19 |
| Pemusnahan form, for Gudang QC | Below the item: "Issue 10, ditahan 9, bebas 1". A higher quantity shows an error with the documents that hold it | AC26 |
| Kemasan (P9) | "Belum ditentukan" is one more Bagian. The opened row says how many pieces QC has not checked yet | AC29 |
| Opname page, for Gudang QC | Two tabs: "Stok Bagus" and "Issue" | AC36, AC37 |
| Bell | "RQC-PRD-27-01-001: 9 pcs rusak dari supplier". Opened, it shows each part. A PO opens its PO Delivery detail (P8 BR35) | AC34 |

## Permission matrix

| Action | Staff of GP and GM | QC staff | Purchasing | Reader |
|---|---|---|---|---|
| See a Retur ke QC | allow, own Warehouses | allow | deny | deny |
| Add, change, or remove a Warehouse line | allow, own Warehouses | deny | deny | deny |
| Check a line, cancel a check | deny | allow, not for an own line | deny | deny |
| Record "Kirim ke Supplier" | deny | allow | deny | deny |
| See Temuan, claims, and the recap | deny | deny | allow, own PO categories | allow, own PO categories |
| Save a claim, a Hasil, an Izin Barang, or "Tidak Diklaim" | deny | deny | allow, own PO categories, not for an own finding | deny |

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | maxPages | staleTime | Decided |
|---|---|---|---|---|---|
| Klaim list, each tab | paged | 25 | – | `ARC` | user 2026-12-30 (Q12) |
| Retur list, each tab | paged | 25 | – | `ARC` | user 2026-12-31 (README A14) |

## List state in the URL (FD04)

| Page | Key | Values | Default |
|---|---|---|---|
| `/purchase/claim` | `view` | `open`, `running`, `history`, `supplier` | `open` |
| `/purchase/claim` | `search`, `supplier`, `source` | text; supplier slug; one of the four sources | empty |
| `/purchase/claim` | `from`, `to` | months, only for `supplier` | this month |
| `/qc/return` | `view` | `waiting`, `ship`, `history` | `waiting` |
| `/qc/return` | `search`, `warehouse` | text; Warehouse slug | empty |
| both | `page` | whole number of 1 or more | 1 |

A change of the tab, the search, or a filter goes back to page 1. The ticks are not in the URL.

## Messages

| Situation | Channel | Indonesian text |
|---|---|---|
| Warehouse line saved | toast | "Barang rusak ditambahkan ke RQC-PRD-27-01-002." |
| Quantity above Tersedia | below the field | "Tersedia hanya 500." |
| Check saved | toast | "Pemeriksaan disimpan. 9 pcs masuk Klaim Supplier." |
| Check saved without Rusak dari Supplier | toast | "Pemeriksaan disimpan." |
| Numbers of a check | below the field | "Paling banyak 13.", "Isi alasan selisih.", "Rusak dan layak bersama paling banyak 12." |
| Parts do not add up | above the table of the parts | "Jumlah asal harus 9. Sekarang 8." |
| Lot of another item | below the field | "LOT-B berisi MBC-120W, bukan MB120V1-W." |
| Lot not found | below the field | "Kode lot tidak ditemukan. Pilih PO, atau pilih PO tidak diketahui." |
| Cancel of a check refused | dialog | "Pemeriksaan tidak bisa dibatalkan. MB120V1-W 6 pcs sudah ada di KLS-27-01-001." |
| Cancel of a check while the result is open | dialog | "Hasil PP120E-MAS sedang dibuka lagi. Batalkan setelah hasilnya selesai." |
| Result opened again (P3) | below the field | "QC sudah menerima 12. Isi 12 atau lebih." |
| Two suppliers ticked | text in the footer | "Satu klaim hanya untuk satu supplier. Yang dipilih: X dan Y." |
| A ticked row without a PO | text in the footer | "Pilih PO untuk 1 barang dulu." |
| The 26th tick | toast | "Paling banyak 25 barang sekali simpan." |
| Another buyer was faster | error above the table | "MB120V1-W 6 pcs sudah masuk KLS-27-01-001. Daftar sudah diperbarui." |
| Claim saved | toast | "KLS-27-01-001 dibuat dengan 2 barang." |
| "Tidak Diklaim" | dialog | "Tutup 2 barang tanpa klaim? Barangnya boleh dimusnahkan setelah ini." |
| Hasil saved with a replacement | toast | "Hasil disimpan. PO-1 terbuka lagi untuk 6 pcs." |
| Parts of a Hasil | above the table of the panel | "Jumlah semua hasil harus 8. Sekarang 7." |
| Change of a replacement refused | error in the panel | "4 dari 6 barang pengganti sudah datang, jadi hasilnya tidak bisa diubah." |
| Izin Barang | dialog | "Izinkan QC memusnahkan 6 MB120V1-W? Setelah dimusnahkan, supplier tidak bisa memintanya kembali." |
| Disposal refused (README BR27) | below the field | "Bebas hanya 1. Ditahan: KLS-27-01-001 6 pcs, RQC-PRD-27-01-001 3 pcs." |
| Temuan opened again without pieces (README BR27) | text in the row | "Barang sudah tidak ada di Gudang QC" |
| File refused | below the button | "Berkas harus PDF, JPG, PNG, atau WEBP.", "Paling banyak 10 berkas." |
| Date after today | below the field | "Tanggal tidak boleh setelah hari ini." |
| Check during a count (README BR36) | dialog | "Gudang Produksi sedang opname. Periksa lagi setelah opname selesai." |
| Shipment saved | toast | "Kiriman ke supplier disimpan. Issue MBC-120W berkurang 8." |
| Opname at the Warehouse (README BR36) | dialog | "Opname belum bisa dimulai. RQC-PRD-27-01-002 masih menunggu QC." |

## States

| Screen | Empty | Loading | Error |
|---|---|---|---|
| Retur list, "Menunggu QC" | "Tidak ada barang yang menunggu QC." | table skeleton | "Retur ke QC tidak dapat dimuat", with "Coba Lagi" |
| Retur list, "Kirim ke Supplier" | "Tidak ada barang yang harus dikirim ke supplier." | table skeleton | as above |
| Klaim list, "Belum Diklaim" | "Semua temuan sudah diklaim atau ditutup." | table skeleton | "Klaim Supplier tidak dapat dimuat", with "Coba Lagi" |
| Klaim list, "Klaim Berjalan" | "Tidak ada klaim yang berjalan." | table skeleton | as above |
| Per Supplier | "Tidak ada temuan di bulan ini." | table skeleton | as above |
| No result of a search | "Tidak ada yang cocok. Ubah pencarian atau saringan." | – | – |
| Side panels | – | "Memuat..." | "Data tidak dapat dimuat", with "Coba Lagi" |
