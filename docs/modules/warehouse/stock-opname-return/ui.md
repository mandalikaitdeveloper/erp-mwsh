# Stock opname of Gudang Return and Gudang Reject — UI

Design rules: `docs/DESIGN.md`. Rules and criteria: [README.md](README.md).
Feature code (proposed): `apps/web/src/features/warehouse/stock-opname/`. The warnings belong to the features of P1, P8, and item-stock.
Routes: no new route. The opname keeps `/warehouse/stock-opname` and `/warehouse/stock-opname/$slug`.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-warehouse-stock-opname-return.md`.

Status of every item in this file: planned. This file holds the requirements of `SA`. `ARC` adds the endpoints; "(ARC)" marks each one.
Each element that this file does not name keeps its design. See [stock opname ui.md](../stock-opname/ui.md) with its revision of 2026-12-28, and the S7c2 delta of [item-stock ui.md](../item-stock/ui.md).
"PIC", "part", "origin", "open document", "delivery", and "differs" have the meaning of the README. The page shows the PIC as "PJ SO".

## Screen flow

```mermaid
flowchart LR
  plan["Opname page: Direncanakan"] -->|"Selesaikan Dulu"| doc["Production request, BA, or Pemusnahan"]
  doc -->|"closed"| plan
  plan -->|"Mulai hitung"| count["Opname page: three tabs"]
  count -->|"Tambah barang"| add{{"Add form"}}
  count -->|"Upload CSV"| csv{{"CSV dialog"}}
  count -->|"Selesai hitung"| result["Opname page: Menunggu approval"]
  result -->|"Isi alasan (PIC)"| reason["Reason form"]
  reason -->|"Simpan alasan"| result
  result -->|"Approve (another person)"| done["Diposting"]
  result -->|"Kembalikan"| count
```

Entry per role:

- The PIC and the approver enter at the sidebar item "Stock Opname", as today. The badge counts what waits for them (README BR23).
- The staff of GP and the makers of a BA or a condition document need no entry. The opname shows as a message in their own form.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/warehouse/stock-opname` (changed) | Opname list and plan form | `warehouse:opname:read` | none new | planned |
| `/warehouse/stock-opname/$slug` (changed) | Opname page with three tabs, the add form, the CSV dialog, the reason form, and the approve dialog | `warehouse:opname:read` | Isi alasan (`warehouse:opname:write`, PIC) | planned |
| `/production/request/$slug` (P1, changed) | "Mulai Produksi" during an opname, and a result that is opened again after one | existing (P1) | none new | planned |
| BA form and BA document (P8, changed) | The refusal during an opname, and the warnings on a late BA and a late BA pembalik | existing (P8) | none new | planned |
| Panel "Ubah Kondisi" and "Balik Dokumen" (item-stock, changed) | The warnings on a late document and a late reversal | existing | none new | planned |
| `Penyerahan` of QC (changed) | The warning on a late reversal | existing | none new | planned |

## Screen design decisions (frontend-design, 2026-12-25)

| Screen | Decision | Rules |
|---|---|---|
| Opname page | Object page, as today. Three tabs stand above the table, one per part. Each tab shows its progress: "Gudang Return 2/31" | README BR1; user Q5 |
| Tab names | "Stok Bagus", "Gudang Return", "Gudang Reject". The stock pages call the first one "Good" (item-stock S7e) | user Q5; **SA choice, user can change it** |
| Columns | "Asal" shows only in Gudang Return. "Selisih %" and "Toleransi" show only in Stok Bagus. "Alasan" shows only in the other two tabs | README BR9, BR10 |
| One shelf at a time | Gudang Return has the filter "Asal", so the PIC can count the shelf of one origin | README W4; **SA choice, user can change it** |
| CSV files | One template and one upload per tab. The file of Stok Bagus does not change. Fewer columns leave less room for a shifted row | README BR8; user 2026-12-28 (A4) |
| Open documents | A warning card above the plan data, only when there is one. "Mulai hitung" is disabled then, with the reason below it, as for a date in the future | README BR16, BR18; stock-opname ui.md, header actions |
| Deliveries | A quiet card that stays until the end of the opname. It is information, not a task | README BR17, BR18 |
| End of the count | The dialog asks about the shelves of both Gudang Return and Gudang Reject, because their lists hold only known goods | README BR7, W5 |
| Reason form | A mode of the page, like "Koreksi hitungan". One list holds the lines of both tabs. The PIC ticks lines and types one reason | README BR10; item-stock BR59 |
| Approval | The approver first sees the tab with the first marked line. Without a mark, it is the first tab with a line that differs | README BR13; **SA choice, user can change it** |
| Hidden "Approve" | When the user may not approve, a text says why. No disabled button | DS-O; README BR11, BR12 |
| Summary | One line per part: lines, differences, and accuracy | README BR22 |
| Late document, late reversal | An `Alert` (warning) in the form or the dialog. It asks nothing and stops nothing | README BR20, BR25; user Q6 |

User decisions: the three parts together (Q1), the refused start (Q2), and Outlet for an unknown origin (Q3). Also the second person (Q4), the tabs (Q5), the warning (Q6), and one CSV file per tab (A4).

## Elements

The heading of each section is the name in the column "Screen" of the README criteria.

### Plan form

The form does not change. It has no choice of parts (AC1).

### Opname page

Route `/warehouse/stock-opname/$slug`. Task: the PIC counts one Warehouse shelf by shelf. Another person decides the differences. Floorplan: object page.

Status "Direncanakan", with open documents:

```wireframe
SO-202612-00007 | Direncanakan @primary | Edit plan | Batalkan @danger
Selesaikan Dulu (2): opname belum bisa dimulai @warning
BA | BA-PRD-LL-26-12-004 | Menunggu Persetujuan @table
Permintaan Produksi | PP-202612-00041 | Sedang Diproduksi @table
Jangan Dihitung (1): pisahkan dari stok gudang ini @muted
Transfer | TRF-202612-00019 | Dalam Perjalanan @table
Mulai hitung @muted | Selesaikan 2 dokumen dulu @muted
```

Status "Sedang dihitung", tab "Gudang Return":

```wireframe
SO-202612-00008 | Sedang dihitung @primary | Selesai hitung @primary | Batalkan @danger
Stok Bagus 374/374 | Gudang Return 2/31 | Gudang Reject 0/4
Cari SKU atau nama | Asal: Semua | Belum dihitung | Unduh template | Upload CSV | Tambah barang | Simpan hitungan
SKU | Nama | Asal | Hitungan @table
PP120E-SIG | Signature 120 ml EDP | Outlet | 51
PP120E-SIG | Signature 120 ml EDP | Rusak di Gudang | 9
PW110E-LAD | Lady Boss 110 ml EDP | Marketplace | –
```

Status "Menunggu approval", for the approver:

```wireframe
SO-202612-00008 | Menunggu approval @primary | Approve @primary | Kembalikan @muted | Batalkan @danger
Stok Bagus: 374 baris, 6 selisih, akurasi 98,40 % | Gudang Return: 31 baris, 3 selisih, akurasi 90,32 % | Gudang Reject: 4 baris, 0 selisih, akurasi 100,00 %
Stok Bagus (6) | Gudang Return (3) | Gudang Reject (0)
SKU | Asal | Hitungan awal | Hitungan | Saldo sistem | Selisih | Alasan @table
PP120E-SIG | Outlet | 40 | 40 | 51 | −11, Mungkin tertukar @warning | Salah rak
PP120E-SIG | Rusak di Gudang | 20 | 20 | 9 | 11, Mungkin tertukar @warning | Salah rak
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Card "Selesaikan Dulu ({n})" | Kind, number, and status of each open document, also of a receipt that waits for approval. Shows only in "Direncanakan" and only when there is one | link → the document, only for a user who can open it. `GET` list (ARC) | `warehouse:opname:read` | AC19, AC20, AC21, AC22, AC23, AC27, AC37 |
| Card "Jangan Dihitung ({n})" | Kind, number, and status of each delivery, until the end of the opname. An open difference also shows its SKU and its quantity. Shows only when there is one | link → as above. `GET` list (ARC) | `warehouse:opname:read` | AC24, AC25, AC27, AC38 |
| Texts on what not to count | At a GP only: leftover mix and broken materials in the tab Stok Bagus, and "hanya untuk barang jadi" in the tab Gudang Reject | – | `warehouse:opname:read` | AC26 |
| "Mulai hitung" | Disabled while a document is open, with "Selesaikan {n} dokumen dulu" | confirm → `POST .../:slug/start` (existing). The server checks again and names each open document | `warehouse:opname:write`, PIC | AC2, AC3, AC19, AC20, AC21, AC22, AC23 |
| Tabs | Stok Bagus, Gudang Return, Gudang Reject. During the count: counted and all lines. After it: the lines with a difference. An opname of Gudang QC has no tabs | open → load the lines of the part (ARC) | `warehouse:opname:read` | AC1, AC2, AC3 |
| Table of a tab | SKU, name, origin (Gudang Return), count. After the first "Selesai hitung" also: first count, system quantity, difference. In Stok Bagus: % and tolerance. In the other tabs: reason | `GET .../:slug/items` (ARC: part and origin) | `warehouse:opname:read` | AC2, AC3, AC4, AC7, AC10, AC11, AC34 |
| Filter "Asal" | One of the 5 origins. In Gudang Return only | filter → the same endpoint (ARC) | `warehouse:opname:read` | AC2 |
| Count cell, "Simpan hitungan" | A whole number for an FG | `PUT .../:slug/counts` (existing) | `warehouse:opname:write`, PIC | AC4, AC8, AC36 |
| "Selesai hitung" | The dialog asks about the shelves. Lines without a count refuse it, with the tab, the SKU, and the origin | `POST .../:slug/finish` (existing) | `warehouse:opname:write`, PIC | AC8, AC10 |
| Mark "Mungkin tertukar" | At both lines of the SKU, with the other line in words: "lebih 11 di Rusak di Gudang" | – | `warehouse:opname:read` | AC14 |
| "Isi alasan" | Shows while a line that differs has no reason. The one primary action of the PIC then | open → the reason form | `warehouse:opname:write`, PIC | AC12 |
| "Koreksi hitungan" | Works in each tab, with its own "Alasan koreksi" as today | `POST .../:slug/corrections` (existing) | `warehouse:opname:write`, PIC | AC11, AC12 |
| "Approve" | Shows to a user who may approve now. Otherwise a text gives the reason: a missing reason, or the own opname | open → the approve dialog | `warehouse:opname:approve` | AC12, AC13, AC14, AC15 |
| "Posting" | In "Selesai dihitung" only, as today | `POST .../:slug/post` (existing) | `warehouse:opname:write`, PIC | AC10 |
| "Kembalikan" | A note, as today. The reasons of unchanged lines stay | `POST .../:slug/return` (existing) | `warehouse:opname:approve`, not the PIC | AC36 |
| Summary | Per part: lines, lines with a difference, accuracy | – | `warehouse:opname:read` | AC32 |
| "Riwayat" | For each line: the first count, each correction, each reason, also a cleared one, and the approval. With SKU, tab, origin, old and new value, user, and time | `GET` (ARC) | `warehouse:opname:read` | AC11, AC34 |

Kartu Stok shows the movement with the number of the opname, and for RETURN with its origin (AC15).

### Add form

A dialog that opens from the toolbar of a tab. It adds a line to this tab only.

```wireframe
Tambah barang ke Gudang Return @primary
Barang * [Cari SKU atau nama]
Asal * [Pilih asal]
Asal tidak jelas? Pilih Outlet, supaya QC mengetesnya sebelum rework. @muted
Hitungan * [ ]
Batal @muted | Tambah @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Barang" | In Gudang Return and Gudang Reject: active FG items only. In Stok Bagus: as today | search → `GET .../:slug/item-options` (ARC: part) | `warehouse:opname:write`, PIC | AC5 |
| "Asal" | The 5 origins. In Gudang Return only. Required, and it starts empty. The helper text stands below it | pick | `warehouse:opname:write`, PIC | AC5, AC6 |
| "Hitungan" | A whole number of 0 or more | type | `warehouse:opname:write`, PIC | AC5 |
| "Tambah" | item, part, origin, count, idempotency key | `POST .../:slug/items` (ARC: part and origin) | `warehouse:opname:write`, PIC | AC5, AC6 |

### CSV dialog

Each tab has its own "Unduh template" and "Upload CSV". The dialog works for this tab only. `ARC` decides the header names.

| Tab | Columns of its file |
|---|---|
| Stok Bagus | SKU, count. As today |
| Gudang Return | SKU, origin, count |
| Gudang Reject | SKU, count, with another header than Stok Bagus |

```wireframe
Upload hitungan CSV: Gudang Return @primary
Pilih file
Preview: 30 baris valid | 2 baris barang baru | 1 baris ditolak @muted
Baris | SKU | Nama | Asal | Dihitung @table
2 | PP120E-SIG | Signature 120 ml EDP | Outlet | 51
32 | PP120E-ONL | Only The Brave 120 ml EDP | Outlet, Baru | 5
Batal @muted | Terapkan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Unduh template" | The lines of this tab, without a quantity | `GET .../:slug/count-template` (ARC: part) | `warehouse:opname:write` | AC7, AC9 |
| Preview | Each valid row, as today, also with its origin. The mark "Baru" for a row that adds a line. Below it the refused rows with their reason | `POST .../:slug/counts/preview` (ARC: part) | `warehouse:opname:write`, PIC | AC9, AC31 |
| "Terapkan" | The valid rows. A row with "Baru" adds its line | save (ARC) | `warehouse:opname:write`, PIC | AC9, AC31 |

### Reason form

A mode of the opname page in "Menunggu approval". It replaces the three tabs with one list of the lines that differ.

```wireframe
Isi alasan: 2 baris belum punya alasan @primary
SKU | Tempat | Asal | Hitungan | Saldo sistem | Selisih | Alasan @table
[x] PP120E-SIG | Gudang Return | Outlet | 50 | 51 | −1 | –
[x] PP120E-SIG | Gudang Reject | – | 2 | 3 | −1 | –
2 baris dipilih | Alasan * [ ] | Batal @muted | Simpan alasan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lines | Each line of Gudang Return and Gudang Reject that differs. Lines without a reason come first | `GET` lines (ARC) | `warehouse:opname:write`, PIC | AC12, AC31 |
| Checkbox | One or more lines. A tick on a line with a reason replaces that reason | tick | `warehouse:opname:write`, PIC | AC12 |
| "Alasan" | One text for the ticked lines, required | type | `warehouse:opname:write`, PIC | AC12, AC31 |
| "Simpan alasan" | the ticked lines, the reason, idempotency key | save → `POST` (ARC) | `warehouse:opname:write`, PIC | AC12, AC13, AC31 |

A line that a correction brought to the system quantity is not in the list (AC11).

### Approve dialog

The dialog of today, with its list of extreme differences and its checkbox. The list gets two more columns.

```wireframe
Approve dan posting SO-202612-00008? @primary
Selisih: Stok Bagus 6 baris, Gudang Return 3 baris, Gudang Reject 0 baris. 2 baris mungkin tertukar.
1 baris selisih ekstrem. Periksa setiap baris sebelum approve. @warning
SKU | Tempat | Asal | Sistem | Dihitung | Selisih @table
PP120E-ONL | Gudang Return | Outlet | 0 | 5 | 5
[x] Saya sudah memeriksa 1 baris selisih ekstrem
Batal @muted | Approve @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Text | The lines with a difference per tab, and the lines with the mark "Mungkin tertukar" | – | `warehouse:opname:approve` | AC14 |
| List of extreme differences | As today, also with the tab and the origin | existing (ARC: part and origin) | `warehouse:opname:approve` | AC31, AC41 |
| Checkbox, "Approve" | As today. The number counts lines | `POST .../:slug/approve` (existing) | `warehouse:opname:approve`, not the PIC when a line differs | AC13, AC15, AC31, AC41 |

### Opname list

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column "Akurasi" | The accuracy of Stok Bagus | existing | `warehouse:opname:read` | AC32 |
| Tab "Perlu Tindakan Saya", badge | An opname without all reasons: its PIC. With all reasons: each user who may approve it | existing list, new condition (ARC) | `warehouse:opname:read` | AC33 |

### Request (P1)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Mulai Produksi" | During an opname at GP, a text with the number of the opname stands in its place. The server refuses it too | existing (P3) | existing (P3) | AC28 |
| Dialog that opens a finished result again | An `Alert`, when the result with half-made pieces finished before the last opname at GP | – (ARC) | existing (P3) | AC40 |
| Panel "Tes Ulang" | An `Alert`, when QC saved the test before the last opname at GP | – (ARC) | `production:rework:test` (rework) | AC40 |

### BA form (P8)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Simpan" during an opname | Refused, with the number of the opname in the `Alert` of the form. The entries stay | existing (P8) | existing (P8) | AC28 |
| `Alert` below "Tanggal BA" | Shows when the date is on or before the posting day of the last opname of this Warehouse | – (ARC: number and posting day of this opname) | existing (P8) | AC29 |
| `Alert` in the form of a BA pembalik | Shows when the original BA posted before the last opname | – (ARC) | existing (P8) | AC39 |

### BA document (P8)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Alert` above the lines | The same two warnings, for the approver, until the approval | – (ARC) | existing (P8) | AC29, AC39 |

### Condition form (item-stock)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Alert` below "Tanggal Kejadian" | As in the BA form. It shows for each move between Good, Return, and Reject | – (ARC) | existing | AC30 |

### Condition document (item-stock)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Alert` in the dialog "Balik Dokumen" | Shows when the document posted before the last opname of this Warehouse | – (ARC) | existing | AC39 |

### Penyerahan (QC)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Alert` in the dialog that reverses a received `Penyerahan` | Shows when the receiving Warehouse received it before its last opname | – (ARC) | existing | AC43 |

## Permission matrix

Each cell also needs the Warehouse in the scope of the user. A user who holds several keys gets the union, except where a cell says "deny".

| Action | Reader | Planner, not the PIC | PIC | PIC who also holds approve | Approver, not the PIC |
|---|---|---|---|---|---|
| See the tabs, the open documents, and the deliveries | allow | allow | allow | allow | allow |
| Start, count, add, upload, finish, correct | deny | deny | allow | allow | deny |
| Enter a reason | deny | deny | allow | allow | deny |
| Post in "Selesai dihitung" | deny | deny | allow | allow | deny |
| Approve, no line of RETURN or REJECT differs | deny | deny | deny | allow (item-stock BR60) | allow |
| Approve, a line of RETURN or REJECT differs | deny | deny | deny | deny | allow, when each reason is there |
| Return for a new count | deny | deny | deny | deny | allow |

## List loading mode (FD04)

| Screen | Mode | Page size | maxPages | staleTime | Decided |
|---|---|---|---|---|---|
| Table of each tab | infinite + virtual, as today | 100 | 10 | as today | user 2026-11-22 (stock opname Q16) |
| Open documents, deliveries | all at once | – | – | `ARC` | **SA choice, user can change it** |
| Reason form | all lines that differ at once | – | – | `ARC` | **SA choice, user can change it** |

## List state in the URL (FD04)

| Screen | Key | Values | Default |
|---|---|---|---|
| Opname page | `part` | `good`, `return`, `reject` | `good`. For an approver, the tab of the design decision "Approval" |
| Opname page | `origin` | one of the 5 origins, with `part=return` | empty (Semua) |
| Opname page | `search`, `outside_only`, `uncounted_only` | as today | as today |

Unsaved counts, ticks, and the typed reason are not in the URL. Leaving the page with one of them asks "Buang isian?".

## Forms

| Form | Fields | Server errors mapped | Status |
|---|---|---|---|
| Count | per line the count | A wrong number → the line. A changed status → `Alert`, and the page loads again | planned |
| Add form | item, origin, count | A line that exists → "Asal", or "Barang" in the other tabs. A missing origin → "Asal" | planned |
| CSV dialog | file | The file of another tab → the dialog. A wrong row → the preview | planned |
| Reason form | ticked lines, reason | An empty reason → the field. A line that no longer differs → the line | planned |
| Approve dialog | the confirmed number of extreme lines, idempotency key | A missing reason, or the own opname → `Alert` in the dialog. Another number → as today | planned |

## Messages

| Situation | Channel | Indonesian text |
|---|---|---|
| Open documents | card | "Selesaikan Dulu (2)" "Barangnya sudah bergerak, tetapi stoknya belum dicatat. Opname bisa dimulai setelah daftar ini kosong." |
| Start refused by the server | `Alert` in the dialog | "Opname belum bisa dimulai. Selesaikan dulu: BA-PRD-LL-26-12-004 (Menunggu Persetujuan)." |
| Deliveries | card | "Jangan Dihitung (1)" "Barang ini belum masuk stok gudang ini. Pisahkan, lalu terima setelah opname selesai." At an open difference: "1 pcs PP120E-SIG belum ditemukan. Kalau ada di rak ini, selesaikan di dokumennya, bukan di opname." |
| What not to count, at a GP | text above the table | Stok Bagus: "Sisa racik dan bahan rusak yang sudah dicatat di Hasil Produksi tidak dihitung. Keduanya sudah keluar dari stok." Gudang Reject: "Gudang Reject hanya untuk barang jadi. Bahan yang rusak tidak dihitung di sini." |
| Mulai hitung | `ConfirmDialog` | "Mulai hitung SO-202612-00008?" "Stok Bagus, Gudang Return, dan Gudang Reject dibekukan sampai opname diposting atau dibatalkan." At a GP also: "Selama itu, produksi tidak bisa dimulai atau diselesaikan." [Batal] [Mulai hitung] |
| Lines without a count | `Alert` | "3 baris belum dihitung", with the lines: "Gudang Return: PW110E-LAD, Marketplace" |
| Selesai hitung | `ConfirmDialog` | "Selesai hitung SO-202612-00008?" "Sudah semua rak Gudang Return dan Gudang Reject dihitung, juga barang yang tidak ada di daftar? Setelah ini, saldo sistem dan selisih tampil." [Hitung Lagi] [Selesai hitung] |
| Goods added | toast | "Barang ditambahkan ke Gudang Return" |
| Line exists | at the field | "PW110E-LAD dengan asal Marketplace sudah ada di daftar." |
| No origin | at the field | "Pilih asal barang." |
| CSV rows | preview | "Isi asalnya.", "Asal tidak dikenal.", "Gudang Return hanya untuk barang jadi." A row that adds a line: "Baru, belum ada di daftar" |
| File of another tab | `Alert` in the dialog | "File ini untuk Stok Bagus. Buka tab Stok Bagus, atau unduh template Gudang Return." |
| Reason needed | text above the tabs, for the PIC | "2 baris di Gudang Return dan Gudang Reject berselisih. Isi alasannya, lalu orang lain menyetujui." |
| Reasons saved | toast | "Alasan disimpan untuk 2 baris" |
| No reason typed | at the field | "Alasan wajib diisi." |
| Approve not possible yet | text in place of the button | "Menunggu alasan dari PJ SO untuk 2 baris." |
| Own opname | text in place of the button | "Selisih di Gudang Return atau Gudang Reject harus disetujui orang lain." |
| Approve | approve dialog | "Selisih: Stok Bagus 6 baris, Gudang Return 3 baris, Gudang Reject 0 baris." With a mark also: "2 baris mungkin tertukar." With extreme lines, as today: "1 baris selisih ekstrem. Periksa setiap baris sebelum approve." [Batal] [Approve] |
| Mark | badge at the line | "Mungkin tertukar", with "Lebih 11 di Rusak di Gudang" below it |
| Production during an opname | text in place of the button (P1) | "Gudang Produksi sedang stock opname SO-202612-00007. Produksi bisa dimulai setelah opname selesai." |
| BA during an opname | `Alert` in the form (P8) | "Gudang ini sedang stock opname SO-202612-00007. BA bisa disimpan setelah opname selesai." |
| Late BA | `Alert` (warning) in the form and the document (P8) | "Tanggal BA ini tidak lebih baru dari stock opname SO-202612-00007 (diposting 28 Des 2026). Barangnya mungkin sudah ikut dihitung, jadi stok bisa berubah dua kali." |
| Late condition document | `Alert` (warning) in the panel | "Tanggal kejadian ini tidak lebih baru dari stock opname SO-202612-00007 (diposting 28 Des 2026). Barangnya mungkin sudah ikut dihitung, jadi stok bisa berubah dua kali." |
| Reversal after an opname, and a result that is opened again | `Alert` (warning) in the form or the dialog | "Dokumen aslinya diposting sebelum stock opname SO-202612-00007 (diposting 28 Des 2026). Opname itu mungkin sudah membetulkan stoknya, jadi stok bisa berubah dua kali." |
| Lost answer of a save | `Alert` (warning), DS-M07 | "Status penyimpanan belum pasti", with "Kirim Ulang" and "Periksa Data" |

## States

| Screen | Empty | Loading | Error |
|---|---|---|---|
| Tab Gudang Return during the count | "ERP tidak punya barang di Gudang Return. Kalau ada di rak, pilih Tambah barang." | table skeleton | "Daftar barang tidak dapat dimuat", with "Muat ulang" |
| Tab Gudang Reject during the count | "ERP tidak punya barang di Gudang Reject. Kalau ada di rak, pilih Tambah barang." | table skeleton | as above |
| A tab after the count, without a difference | The lines stay, and the tab shows (0) | – | – |
| Cards "Selesaikan Dulu" and "Jangan Dihitung" | hidden | one skeleton line | "Dokumen tidak dapat diperiksa", with "Coba Lagi". "Mulai hitung" stays disabled |
| Reason form | closes by itself when each line has a reason | skeleton of the lines | "Baris tidak dapat dimuat", with "Coba Lagi" |

A route without its permission shows the no-permission page of the app.
