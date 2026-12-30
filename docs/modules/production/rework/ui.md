# Production — rework of returned and half-made finished goods — UI

Design rules: `docs/DESIGN.md`. Rules and criteria: [README.md](README.md).
Feature code (proposed): `apps/web/src/features/production/request/` for the new pages. The other elements belong to the features of P1, P2, P3, P8, and item-stock.
Routes (proposed): `apps/web/src/app/(application)/production/request/rework`, `.../production/request/rework/day`, and `.../production/result/rework`.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-production-rework.md`.

Status of every item in this file: planned. This file holds the requirements of `SA`. `ARC` adds the endpoints; "(ARC)" marks each one.
In this file, "request" is a Permintaan Produksi with the Jenis Rework, and "result" is its Hasil Produksi. "RETURN", "REJECT", "origin", "test", "failed", "not worked", "half-made", and "day table" have the meaning of the README Terms.
Three pages are new: the rework form, the day table, and "Hitung Rework". Each other section adds elements to a page that another `ui.md` owns.

## Screen flow

A rework:

```mermaid
flowchart LR
  list["Permintaan Produksi (P1)"] -->|"Buat Rework"| form["Rework form"]
  form -->|"Buat Permintaan"| day["Day table"]
  list -->|"Rework per Hari"| day
  day -->|"Terima"| mr["Material request from Gudang FG, and its count at GP (P2)"]
  mr -->|"Tes QC, Mulai, Hasil"| day2["Day table"]
  day2 -->|"finish"| count["Hitung at Gudang FG (P3)"]
  day -->|"row"| doc["Request page (P1)"]
```

Half-made goods, and another SKU:

```mermaid
flowchart LR
  res["Result form of a Produksi biasa (P3): Setengah jadi"] -->|"finish"| ret["Gudang Return of GP"]
  ret --> form["Rework form"]
  ba["BA Barang Tercampur (P8), stock: Gudang Return"] -->|"approval"| form
```

Entry per role:
- Admin Produksi, the acceptor, the tester, and the staff of GP enter at the sidebar item "Permintaan Produksi" of P1.
- The staff of Gudang FG sends in P2 and counts at "Terima Hasil Produksi" of P3. No new menu item exists.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/production/request/rework` | Rework form: the returned goods, and one save for many requests | `production:request:write` | Buat {n} Permintaan (`production:request:write`) | planned |
| `/production/request/rework/day` | Day table: Terima, Tes QC, Mulai, Hasil | `production:request:read` | by step, see "Permission matrix" | planned |
| `/production/request` (P1, changed) | The buttons "Buat Rework" and "Rework per Hari" | existing (P1) | none new | planned |
| `/production/request/new`, `/production/request/$slug` (P1, changed) | The source line with its origin; the test | existing (P1) | Isi Tes QC, Tes Ulang (`production:rework:test`) | planned |
| `/production/material-request/new` and its pages (P2, changed) | Lines with "Return" and the origin | existing (P2) | none new | planned |
| `/production/request/$slug/result` (P3, changed) | "Gagal" in a rework; "Setengah Jadi" in the other types | existing (P3) | none new | planned |
| `/production/result/rework` | "Hitung Rework": all rework outputs that wait for the count | `production:result:read` | Simpan Hitungan (`production:result:receive`) | planned |
| `/production/result` (P3, changed) | The button "Hitung Rework" | existing (P3) | none new | planned |
| Request list, first tab (P1, changed) | "Perlu Tindakan Saya" holds the tests that wait for a tester | existing (P1) | none new | planned |
| BA form and BA document (P8, changed) | The choice "Stok" of a Barang Tercampur | existing (P8) | none new | planned |
| Stock of FG items, condition form, and transfer (item-stock, changed) | The origin of RETURN | existing | none new | planned |

## Screen design decisions (frontend-design, 2026-12-25)

| Screen | Decision | Rules |
|---|---|---|
| Rework form | One page, not a list with a second form. The user ticks, types, and saves in one place. One row is one FG and one origin | README BR10, BR11; **SA choice, user can change it** |
| Entry | "Buat Rework" and "Rework per Hari" are outline buttons beside the primary "Buat Permintaan" | DS-B01; **SA choice, user can change it** |
| Quantity | The field starts empty and opens when the row is ticked. "Bisa Diminta" stands beside it. A higher number shows "Bahan kurang" and is not refused | README BR6; P1 BR18 |
| Materials | One choice of categories for all rows. Each row shows how many lines are ticked, and "Ubah" opens them in a side panel | README BR12; DS-F04 |
| Order of the rows | The largest "Bisa Diminta" first. Rows with 0 stand last | **SA choice, user can change it** |
| Day table | One page with one tab per step, not one page per step. The count in the tab shows what waits for this user | README BR29; user Q14 |
| Ticks in the day table | Each row that has no problem starts ticked, so one click does the day. The user removes a tick for an exception | README BR30; **SA choice, user can change it** |
| Counts | The fields of the test, the result, and the count start empty. A filled number could be saved without a check | as P3 (Q2) |
| Materials in "Hasil" | One text per row: "sesuai hitungan" or "diubah". "Ubah" opens the lines in a side panel | README BR19 |
| Test | A side panel on the request page, and a row in the day table. Both save the same data | README BR15, BR30 |
| Source line | The first line of the material table, with the text "Return, Outlet". It has no checkbox | README BR5 |
| "Gagal" | A field beside "Hasil". The text "Belum dikerjakan: 1 pcs" stands below both, so a forgotten number is visible | README BR18 |
| "Setengah Jadi" | A field beside "Hasil". The checkboxes "Sudah terpasang" show only when it is above 0, so a normal run costs no click | README BR26 |
| Origin | A neutral text label, never a color alone. "Tes QC" marks the origins that need a test | DS-C08; README BR14 |
| Stock of a BA | Two radio options. They show only for "Barang Tercampur". "Stok Bagus" is chosen first | README BR7 |

User decisions: many rows at once (Q7), the list mode (Q10), and the balance per origin (Q12). Also the test before the packing (Q13) and one table per step (Q14).

## Elements

The heading of each section is the name in the column "Screen" of the README criteria.

### Rework form

Route `/production/request/rework`. Task: Admin Produksi plans the rework of one day, up to 14 FG in the workbook. Floorplan: list report with a form head.

```wireframe
Kembali ke Permintaan Produksi @muted | Buat Rework
Gudang Produksi | Tanggal Produksi: 23 Des 2026 | Bahan untuk Semua: SHRINK, PACKAGING 110ML, PACKAGING 120ML
Cari SKU atau nama produk | Asal: Semua | Dipilih 1
Produk | Asal | Di Gudang FG | Di Gudang Produksi | Sudah Diminta | Bisa Diminta | Jumlah | Bahan @table
[x] PW110E-LAD | Marketplace, Tes QC | 50 | 0 | 0 | 50 | 50 | 2 bahan, Ubah
[ ] PP120E-SIG | Setengah Jadi | 0 | 81 | 0 | 81 | – | –
< 1 > @muted | Batal @muted | Buat 1 Permintaan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Gudang Produksi" | The user's STANDARD Warehouses, by P1 BR6. Filled in when the user has one | pick → load the list again | `production:request:write` | AC13, AC15 |
| "Tanggal Produksi" | Today or later (P1 BR4) | pick | `production:request:write` | AC13 |
| "Bahan untuk Semua" | The categories in the recipes of the ticked FG. Several can be chosen | pick → tick the lines of each row | `production:request:write` | AC14 |
| Search, "Asal" | FG SKU, FG name; one of the 5 origins | filter → `GET` list (ARC). The ticks stay | `production:request:write` | AC12 |
| Table row | FG SKU and name, origin with "Tes QC" when it needs one, RETURN at Gudang FG, RETURN at GP, Sudah Diminta, Bisa Diminta | `GET` list (ARC). No GOOD quantity is in the answer | `production:request:write` | AC12, AC15 |
| Checkbox | At most 25 ticked rows | tick → open "Jumlah" and "Bahan" | `production:request:write` | AC13 |
| "Jumlah" | Whole number of 1 or more | type | `production:request:write` | AC13 |
| "{n} bahan", "Ubah" | The ticked lines of the row. For "Setengah Jadi", the missing lines are ticked at once | open → the side panel with the recipe lines and a checkbox for each. Oil and alcohol can be ticked too | `production:request:write` | AC14, AC28, AC31 |
| "Buat {n} Permintaan" | GP, date, and for each row the FG, the origin, the quantity, and the ticked lines; an idempotency key | save → `POST` (ARC). Then open the day table of this date | `production:request:write` | AC13, AC36 |
| Pager | page, page size, total | change page → `GET` list (ARC). The ticks stay | `production:request:write` | AC12 |

Leaving the page with a ticked row asks "Buang isian?".

### Day table

Route `/production/request/rework/day`. Task: each role does its step for all reworks of one day with one save. Floorplan: list report with tabs.

```wireframe
Kembali ke Permintaan Produksi @muted | Rework per Hari | Buat Rework @muted
Gudang Produksi | Hari Sebelumnya @muted | Rabu, 23 Des 2026 | Hari Berikutnya @muted
Terima (0) | Tes QC (2) | Mulai (5) | Hasil (7) | Semua (14)
```

Tab "Terima", for the acceptor:

```wireframe
Nomor | Produk | Asal | Jumlah | Bahan | Dibuat Oleh @table
[x] PP-202612-00031 | PP120E-SIG | Rusak di Gudang | 9 | Cukup | S1
[x] PP-202612-00032 | PW110E-LAD | Marketplace | 50 | Bahan kurang | S1
Terima 2 Permintaan @primary
```

Tab "Tes QC", for the tester:

```wireframe
Nomor | Produk | Asal | Di Gudang Produksi | Lulus | Tidak Lulus | Alasan | Foto @table
[x] PP-202612-00032 | PW110E-LAD | Marketplace | 50 | 49 | 1 | segel terbuka | Tambah Foto
Simpan 1 Tes @primary
```

Tab "Mulai", for the staff of GP:

```wireframe
Nomor | Produk | Asal | Siap Dikerjakan | Bahan @table
[x] PP-202612-00031 | PP120E-SIG | Rusak di Gudang | 9 | Cukup
Mulai 1 Rework @primary
```

Tab "Hasil", for the staff of GP:

```wireframe
Nomor | Produk | Siap Dikerjakan | Hasil | Gagal | Belum Dikerjakan | Kardus | Bahan @table
[x] PP-202612-00021 | PP120E-SIG | 50 | 48 | 1 | 1 | 1 | sesuai hitungan, Ubah
[ ] PP-202612-00034 | DW110E-GOR-T | 110 | 110 | – | 0 | 3 | bibit belum diisi, Ubah
Simpan @muted | Selesaikan 1 Rework @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Gudang Produksi", date | One GP of the user, one day. The first date is the date in the URL, otherwise today | change → `GET` day (ARC) | `production:request:read` | AC33 |
| Tabs with their count | The requests whose step is open for this user. "Semua" shows each rework of the day with its status, also to a reader | – | `production:request:read` | AC33 |
| Row | Number, FG SKU and name, origin, quantity, material status, maker | open → the request page | `production:request:read` | AC33 |
| "Terima {n} Permintaan" | The ticked requests with their versions; an idempotency key | `ConfirmDialog` → accept (ARC) | `production:request:accept`, not the maker | AC34 |
| "Lulus", "Tidak Lulus", "Alasan", "Foto" | Whole numbers that start empty. A reason, required when "Tidak Lulus" is above 0. Optional photos | type | `production:rework:test` | AC17 |
| "Simpan {n} Tes" | The ticked rows, their versions, an idempotency key | save → test (ARC) | `production:rework:test` | AC16, AC17, AC34 |
| "Mulai {n} Rework" | The ticked requests with their versions; an idempotency key. A row without its test is not in this tab | `ConfirmDialog` → start (ARC) | `production:result:write` | AC16, AC34 |
| "Hasil", "Gagal", "Kardus" | Whole numbers. "Hasil" and "Kardus" start empty and are required. An empty "Gagal" counts as 0. A text above the table explains "Kardus": "Kardus yang berisi beberapa produk dihitung sekali saja, di salah satu baris." (P3 BR63) | type → calculate "Belum Dikerjakan" and the materials | `production:result:write`, not the tester | AC20, AC21 |
| "Bahan": "sesuai hitungan", "diubah", "bibit belum diisi" | A rework with a ticked oil has no tick until its oil is typed | open → the side panel with Rusak vendor, Rusak produksi with its lines per Bagian (P3 BR60), and Terpakai per line, and the oil field of P3 | `production:result:write`, not the tester | AC21, AC28 |
| "Simpan" | All entries and versions. Empty fields are allowed | save → results (ARC). The page stays open | `production:result:write`, not the tester | AC34 |
| "Selesaikan {n} Rework" | The ticked rows, their versions, an idempotency key | `ConfirmDialog` with the totals and the requests that lose stock (P3) → finish (ARC) | `production:result:write`, not the tester | AC22, AC23, AC34 |

A row with a missing entry or another problem has no tick and shows its message.
"Kembalikan" (P1), "Ganti Bahan", and "Buka Lagi" (P3) stand on the request page only.
Leaving the page with an unsaved entry asks "Buang perubahan?".

### Request form (P1)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Asal" | One of the 5 origins. Shows only for the Jenis Rework, and is required | pick → the source line | existing (P1) | AC1, AC5 |
| Source line | First line of the material table: the FG, "Return" with the origin, the quantity of the request, and the status "Cukup", "Perlu dari {Gudang FG}", or "Kurang" | – | existing (P1) | AC1, AC5 |
| Text below the Jenis Rework | "Barang asalnya diambil dari Gudang Return dengan SKU yang sama. Untuk ganti SKU, buat BA Barang Tercampur dulu." | – | existing (P1) | AC1 |

### Request (P1)

```wireframe
Kembali @muted | PP-202612-00021 | Diterima | Menunggu tes QC | Isi Tes QC @primary
PP120E-SIG | Rework | 51 pcs | 22 Des 2026 | Gudang Produksi
Barang | Kebutuhan | Status @table
PP120E-SIG, Return, Outlet | 51 pcs | Cukup
PHB120E-SIG | 51 pcs | Cukup
Tes QC | Belum dites
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Source line | As in the form, with the reserved quantity | – | existing (P1) | AC6, AC24 |
| Mark "Menunggu tes QC" | Shows on an accepted rework that needs a test. The list of P1 shows it too. For a tester, the row is in "Perlu Tindakan Saya" when the pieces are at GP | – | existing (P1) | AC16, AC38 |
| "Isi Tes QC", "Tes Ulang" | – | open → the test form | `production:rework:test` | AC16, AC18 |
| Block "Tes QC" | Lulus, Tidak lulus, reason, photos, tester, and time, or "Belum dites", or "Tidak wajib" | – | existing (P1) | AC17, AC35 |
| "Mulai Produksi" (P3) | Hidden until the test is saved. One muted line gives the reason | existing (P3) | existing (P3) | AC16 |
| Head of the result (P3) | "Hasil 48 dari 51 pcs", "Tidak lulus tes 1 pcs", "Gagal 1 pcs", "Belum dikerjakan 1 pcs", or "Setengah jadi 81 pcs" | – | existing (P3) | AC22, AC25, AC29 |
| "Buat Permintaan untuk Sisanya" (P3) | Filled with the pieces that are not worked | open → the new request of P1 | existing (P3) | AC25, AC30 |
| "Buka Lagi" (P3) | More lines in the dialog: "1 pcs yang gagal kembali ke Gudang Return." or "81 pcs setengah jadi ditarik kembali." It also shows after a result with half-made pieces only | existing (P3) | existing (P3) | AC26, AC32 |
| "Riwayat" (P3) | The test with its reason, and each change of "Gagal" and "Setengah Jadi" with the old and the new number | – | existing (P3) | AC35 |

### Test form

Side panel on the request page. Task: QC checks the source pieces of one request before the work.

```wireframe
Tes QC | PP-202612-00021, PP120E-SIG, asal Outlet @muted
Di Gudang Produksi: 51 pcs
Lulus: 50 | Tidak Lulus: 1
Alasan Tidak Lulus: segel terbuka
Foto (opsional)
Barang yang tidak lulus langsung pindah ke Gudang Reject. @muted
Batal @muted | Simpan Tes @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Lulus", "Tidak Lulus" | Whole numbers that start empty. Together they are the pieces at GP | type | `production:rework:test` | AC17 |
| "Alasan Tidak Lulus" | Required text when "Tidak Lulus" is above 0 | type | `production:rework:test` | AC17 |
| "Foto (opsional)" | Files by the rules of the shared upload | pick | `production:rework:test` | AC17 |
| "Simpan Tes" | The fields, the version, and an idempotency key | save → test (ARC). The panel closes | `production:rework:test` | AC17, AC18 |

"Tes Ulang" opens the same panel with the saved numbers. It shows until the start. After an opname at GP, the panel shows the warning of Opname Return BR25. The condition document of the test has no "Balik Dokumen" (AC37).

### Material request form (P2)

```wireframe
Permintaan Bahan | Dari: Gudang FG | Hari Produksi: 22 Des 2026
Barang | Kekurangan | Usulan | Tersedia | Jumlah @table
PP120E-SIG, Return, Outlet | 51 | 51 | 51 | 51
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line with "Return" | The FG, "Return" with the origin, Kekurangan, Usulan, and the free RETURN of this origin at Gudang FG | existing (P2) | existing (P2) | AC9, AC10 |
| "Tambah Barang" (P2) | It offers no RETURN line | – | existing (P2) | AC9 |

The send form, the packing list, and the pages of P2 show the same text at the line.

### Receipt form (P2)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line with "Return" | As each other line. The counted pieces go to "Gudang Return" of GP | existing (P2) | existing (P2) | AC11 |

### Result form (P3)

In a rework:

```wireframe
Kembali ke PP-202612-00021 @muted | Hasil Produksi: PP-202612-00021 | Sedang Diproduksi
PP120E-SIG | Rework, asal Outlet | Rencana 51 pcs, siap dikerjakan 50 pcs | 22 Des 2026 | Gudang Produksi
Hasil (pcs): 48 | Gagal (pcs): 1 | Jumlah Kardus: 1
Belum dikerjakan: 1 pcs. Yang sudah di Gudang Produksi tetap di Gudang Return. @muted
Barang | Rusak Vendor | Rusak Produksi | Terpakai | Catatan @table
PHB120E-SIG | 0 | 2 | 51 pcs, Ubah | –
  Rusak Produksi 2: Box 2 @muted | Rinci
```

In a Produksi biasa or a Sisa racik:

```wireframe
PP120E-SIG | Produksi biasa | Rencana 1.000 pcs | 23 Des 2026 | Gudang Produksi
Hasil (pcs): 900 | Setengah Jadi (pcs): 100 | Jumlah Kardus: 25
Barang | Sudah Terpasang | Rusak Vendor | Rusak Produksi | Terpakai @table
MB120V1-LB | [x] | 0 | 0 | 1.000 pcs, Ubah
PHB120E-SIG | [ ] | 0 | 0 | 900 pcs, Ubah
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Gagal (pcs)" | Whole number of 0 or more. Shows only in a Rework. Helper text: "Pindah ke Gudang Reject." | type → calculate the pieces that are not worked | existing (P3), not the tester | AC19, AC20, AC22 |
| "Belum dikerjakan" | Quantity − Tidak lulus − Hasil − Gagal | – | existing (P3) | AC20 |
| "Rinci" at a Rusak number | As in P3: the lines per Bagian and kind. They are complete before "Selesai Produksi" (P3 BR60). The source line has none | existing (P3) | existing (P3), not the tester | AC21 |
| Source line | The use as text, Hasil + Gagal. No field and no "Ubah" | – | existing (P3) | AC20 |
| "Terpakai" in a Rework | The calculated number. "Ubah" opens a field without a reason. "Pakai Hitungan Sistem" goes back | type | existing (P3), not the tester | AC21 |
| Oil line in a Rework | As in a Produksi biasa, when the oil is ticked. The block "Racikan (opsional)" does not show | existing (P3) | existing (P3) | AC28 |
| "Setengah Jadi (pcs)" | Optional whole number. Shows in a Produksi biasa and a Sisa racik. Helper text: "Terisi tetapi belum dikemas. Disimpan di Gudang Return milik Gudang Produksi." | type → show "Sudah Terpasang" | existing (P3) | AC29, AC30 |
| "Sudah Terpasang" | One checkbox per packaging line. Shows when "Setengah Jadi" is above 0. All start without a tick | tick → calculate the Terpakai | existing (P3) | AC29, AC30 |
| Confirmation "Selesai Produksi" | One more line: "48 pcs jadi, 1 pcs gagal, 1 pcs belum dikerjakan." or "900 pcs jadi, 100 pcs setengah jadi." With half-made pieces, the line of P3 "Setelah ini hasil tidak bisa dibuka lagi" does not show | existing (P3) | existing (P3) | AC22, AC23, AC29 |

### Receive form (P3)

The page of one output has no new element. A rework comes to Gudang FG as each other output (AC22).

The receive list of P3 gets the button "Hitung Rework". It opens `/production/result/rework`, with all rework outputs that wait, the oldest first:

```wireframe
Kembali ke Terima Hasil Produksi @muted | Hitung Rework
Hitung barangnya dulu, lalu isi jumlahnya. @muted
Nomor | Produk | Tanggal Produksi | Hasil dari Gudang Produksi | Kardus | Jumlah Dihitung @table
[x] PP-202612-00021 | PP120E-SIG | 22 Des 2026 | 48 | 1 | 48
[x] PP-202612-00032 | PW110E-LAD | 23 Des 2026 | 49 | 2 | 48, Beda
Simpan 2 Hitungan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | Number, FG, production date, output, cartons. No material, no origin, and no failed pieces | `GET` waiting reworks (ARC) | `production:result:read`, Gudang FG | AC33 |
| "Jumlah Dihitung" | Whole number of 0 or more. It starts empty and is required for a ticked row. Another number shows "Beda" | type | `production:result:receive`, not a user who typed the result | AC34 |
| "Simpan {n} Hitungan" | The ticked rows, their versions, an idempotency key | `ConfirmDialog` when a row differs → receive or give back (ARC) | `production:result:receive` | AC22, AC34 |

### BA form (P8)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Stok" | "Stok Bagus" or "Gudang Return". Shows only for the type "Barang Tercampur". Fixed after the first save, as the type | pick → the item search shows the free quantity of this stock | existing (P8) | AC7, AC8 |
| "Asal" per line | One of the origins that the source item has. Shows with "Gudang Return" | pick | existing (P8) | AC7, AC8 |

### BA document (P8)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Stok", "Asal" | The chosen stock and the origin of each line, also in the print | – | existing (P8) | AC7 |

### Stock pages (item-stock)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Gudang Return" of an item | The total, and below it the quantity per origin, for example "Outlet 51, Rusak di Gudang 9". Also in the CSV, the print, and the outlet stock | existing | existing | AC2 |
| Kartu Stok of RETURN | One more column: the origin | existing | existing | AC2, AC4 |

### Condition form (item-stock)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Asal" for GOOD to RETURN at a Warehouse | "Rusak di Gudang" or "Produksi Baru". Required, and it starts empty. Helper text: "Rusak di gudang, atau cacat dari produksi baru." | pick | existing | AC3 |
| "Asal" for RETURN to REJECT | One of the origins that the item has, with its free quantity | pick | existing | AC4 |

A transfer line with "Return" gets the same field "Asal". From an outlet, ERP fills it in as text (AC3, AC4).

## Permission matrix

"own" means that the named Warehouse is in the scope of the user. A user who holds several keys gets the union.

| Action | Reader | Admin Produksi | Request acceptor | QC tester | Staff of GP | Staff of Gudang FG |
|---|---|---|---|---|---|---|
| Open the rework form, create requests | deny | allow, own GP | deny | deny | deny | deny |
| Open the day table, see the source line and the test | allow, own GP | allow, own GP | allow, own GP | allow, own GP | allow, own GP | deny without access to GP |
| Terima | deny | deny | allow, own GP, not the maker (P1 BR26) | deny | deny | deny |
| Tes QC, Tes Ulang | deny | deny | deny | allow, own GP | deny | deny |
| Mulai, Hasil, Selesaikan | deny | deny | deny | deny | allow, own GP, not the tester for Hasil and Selesaikan | deny |
| Send the source pieces | deny | deny | deny | deny | deny | allow, own Gudang FG |
| Hitung | deny | deny | deny | deny | deny | allow, own Gudang FG, not a user who typed the result |

## List loading mode (FD04)

| Screen | Mode | Page size | maxPages | staleTime | Decided |
|---|---|---|---|---|---|
| Rework form | paged | 25 | – | `ARC` | user 2026-12-24 (README Q10) |
| Day table | one day at once, no pager | – | – | `ARC` | user 2026-12-25 (README A16) |
| Hitung Rework | all waiting outputs at once, no pager | – | – | `ARC` | user 2026-12-25 (README A16) |

## List state in the URL (FD04)

| Screen | Key | Values | Default |
|---|---|---|---|
| Rework form | `search` | text | empty |
| Rework form | `origin` | one of the 5 origins | empty (Semua) |
| Rework form | `page`, `take` | number | 1, 25 |
| Day table | `location` | slug of a GP | the first GP of the user |
| Day table | `date` | date | today (WIB) |
| Day table | `step` | `accept`, `test`, `start`, `result`, `all` | the first step that waits for the user, otherwise `all` |

Ticks and typed numbers are not in the URL.

## Forms

| Form | Fields | Server errors mapped | Status |
|---|---|---|---|
| Rework form | GP, date, categories, and per row the quantity and the ticked lines | Date, GP → the field. An FG with a recipe that P1 refuses, or a row without a ticked line → the row. Nothing is saved | planned |
| Day table | per row the fields of the step | A changed version, a missing test, short stock, or a wrong number → the row. Nothing is saved | planned |
| Test form | passed, not passed, reason, photos | A sum that differs from the pieces at GP → "Lulus". Old version, opname → `Alert` in the panel | planned |
| Result form (P3) | failed pieces; half-made pieces and their ticks | A number above the limit → the field. Not enough RETURN at GP → the source line | planned |
| BA form (P8) | stock, origin | A quantity above the free RETURN → the line | planned |
| Condition form, transfer (item-stock) | origin | No origin, or a quantity above its free number → the field | planned |

## Messages

| Situation | Channel | Indonesian text |
|---|---|---|
| Requests created | toast | "2 permintaan rework dibuat" |
| Accepted, tested, started, finished, counted | toast | "14 permintaan diterima", "Tes QC disimpan", "5 rework dimulai", "7 rework selesai. Menunggu Gudang FG.", "Hitungan disimpan" |
| Terima | `ConfirmDialog` | "Terima 14 permintaan rework?" "Stok Gudang Produksi dipesan untuk permintaan ini." [Batal] [Terima] |
| Mulai | `ConfirmDialog` | "Mulai 5 rework?" "Setelah ini, tanggal dan jumlah tidak bisa diubah, dan permintaan tidak bisa dibatalkan." [Batal] [Mulai] |
| Selesaikan | `ConfirmDialog` | "Selesaikan 7 rework?" "Jadi 310 pcs, gagal 4 pcs, belum dikerjakan 2 pcs. Stok Gudang Produksi langsung berkurang." The list of requests that lose stock follows. [Batal] [Selesaikan] |
| Hitung with a different row | `ConfirmDialog` | "Simpan 2 hitungan?" "1 hasil diterima. 1 hasil berbeda dan kembali ke Gudang Produksi: PP-202612-00032, 49 pcs dicatat, 48 pcs dihitung." [Batal] [Simpan Hitungan] |
| A row with a problem in the day table | at the row, and `Alert` above the table | At the row: the message of its step. Above: "Belum ada yang disimpan. Perbaiki atau hapus centang 1 baris." |
| A changed request in the day table | at the row | "Permintaan ini berubah. Muat ulang, lalu periksa lagi." |
| No row ticked | the button is disabled | "Buat Permintaan", "Terima", "Simpan Tes", "Mulai", "Selesaikan", "Simpan Hitungan" |
| Quantity | at the field | "Isi jumlah, minimal 1." |
| More than 25 rows | at the table | "Maksimal 25 baris sekali simpan." |
| A row without a material | at the row | "Pilih minimal 1 bahan." |
| A recipe that P1 refuses | at the row | "Resep produk ini belum valid. Perbaiki resepnya, atau hapus centangnya." |
| Quantity above "Bisa Diminta" | mark at the row | "Bahan kurang: bisa diminta 9 pcs." |
| Test | at the field | "Isi jumlah yang lulus dan tidak lulus.", "Jumlahnya 50 pcs, di Gudang Produksi ada 51 pcs.", "Alasan wajib diisi." |
| Start without a test | text in place of the button | "Menunggu tes QC, karena barangnya dari outlet." |
| New test that is not possible | `Alert` in the panel | "1 pcs yang tidak lulus sudah masuk pemusnahan, jadi tes ini tidak bisa diubah." |
| The tester opens the result | text in place of the actions | "Hasil ini harus diisi orang lain, karena Anda yang mengetes barangnya." |
| Failed pieces | at the field | "Isi bilangan bulat, minimal 0.", "Hasil dan gagal 51 pcs, siap dikerjakan 50 pcs." |
| Half-made pieces | at the field | "Isi bilangan bulat, minimal 0.", "Hasil dan setengah jadi 1.050 pcs, rencana 1.000 pcs.", "Centang bahan yang sudah terpasang." |
| Not enough RETURN at the finish | at the source line, and `Alert` above the form (P3) | "Butuh 49 pcs, stok Gudang Return yang bisa dipakai 47 pcs, kurang 2." |
| Reopening after half-made pieces were used | `Alert` in the dialog | "30 pcs setengah jadi sudah dipesan oleh PP-202612-00040, jadi hasil ini tidak bisa dibuka lagi." |
| BA with too few returned goods | at the line (P8) | "Stok Gudang Return dengan asal Rusak di Gudang yang bisa dipakai 1.897 pcs." |
| Origin | at the field (item-stock) | "Pilih asal barang.", "Sisa dengan asal Rusak di Gudang 9 pcs." |
| Lost answer of a save | `Alert` (warning), DS-M07 | "Status penyimpanan belum pasti", with "Kirim Ulang" and "Periksa Data" |

## States

| Screen | Empty | Loading | Error |
|---|---|---|---|
| Rework form, no returned goods | "Tidak ada barang di Gudang Return." | table skeleton | "Barang return tidak dapat dimuat", with "Muat Ulang" |
| Rework form, no match | "Produk tidak ditemukan. Ubah pencarian atau filter." | – | – |
| Rework form, no Warehouse with the mark "Gudang Utama FG" | "Gudang Utama FG belum diatur. Atur tandanya di Detail Gudang." The RETURN of GP still shows | – | – |
| Side panel "Ubah Bahan" | – | skeleton of the lines | "Resep tidak dapat dimuat", with "Coba Lagi" |
| Day table, a day without a rework | "Tidak ada rework di hari ini.", with "Buat Rework" for a maker | table skeleton | "Rework tidak dapat dimuat", with "Muat Ulang" |
| Day table, nothing waits in a tab | "Tidak ada yang menunggu Anda di langkah ini." | – | – |
| Test form, no piece at GP | "Barangnya belum diterima di Gudang Produksi." | panel skeleton | "Data tes tidak dapat dimuat", with "Coba Lagi" |
| Hitung Rework, nothing waits | "Tidak ada hasil rework yang menunggu dihitung." | table skeleton | "Hasil rework tidak dapat dimuat", with "Muat Ulang" |

A route without its permission shows the no-permission page of the app.
