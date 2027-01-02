# Production — material request to the main Warehouse and delivery to GP — UI

Design rules: `docs/DESIGN.md`. Rules and criteria: [README.md](README.md).
Feature code (proposed): `apps/web/src/features/production/material-request/`.
Routes (proposed): `apps/web/src/app/(application)/production/material-request/`.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-production-material-request.md`.

Status of every item in this file: planned. This file holds the requirements of `SA`. `ARC` adds the endpoints; "(ARC)" marks each one.
In this file, "request" is a Permintaan Bahan, and "return" is a Pengembalian Bahan. A Permintaan Produksi has its full name. "Open difference" and "free difference" follow the Terms of the README.
The examples use the fixture of the README. The prefixes `PB-` and `KB-` are examples; `ARC` decides the format of the number.
Each UI text shows the real name of the Warehouse, for example "Gudang Manukan". The code holds no name.

## Screen flow

The request, from the maker to the receipt:

```mermaid
flowchart LR
  menu["Sidebar: Permintaan Bahan"] --> list["List: Perlu Tindakan Saya, Semua"]
  list -->|"Buat Permintaan"| form["Request form"]
  form -->|"Buat Permintaan (save)"| doc["Request"]
  list -->|"row"| doc
  doc -->|"Ubah"| form
  doc -->|"Kembalikan Permintaan, Batalkan Permintaan"| dlg{{"Confirmation"}}
  dlg --> doc
  doc -->|"Kirim Barang"| send["Send form"]
  send -->|"Kirim, after a confirmation"| doc
  doc -->|"Terima Barang"| receive["Receipt form"]
  receive -->|"Terima Barang (save)"| doc
  doc -->|"Selesaikan Selisih"| diff{{"Side panel"}}
  doc -->|"Cetak Daftar Ambil Barang"| print["Print"]
```

The return, and the settings:

```mermaid
flowchart LR
  list["List"] -->|"Buat Pengembalian, or a row of Bibit Belum Kembali"| ret["Return form"]
  ret -->|"Kirim Pengembalian, after a confirmation"| doc["Return"]
  list -->|"row"| doc
  doc -->|"Terima Barang"| receive["Receipt form"]
  receive --> doc
  item["Item form: RM panel, FG Builder"] -->|"Kelipatan Permintaan"| item
```

Entry per role:
- The reader, the maker, the staff of GM, the staff of GP, and the loss approver enter at the sidebar item "Permintaan Bahan".
- The item stands in the group "Produksi", between "Permintaan Produksi" (P1) and "Resep (BOM)".
- The item editor enters at "Raw Materials" or "Finish Goods", as today.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/production/material-request` | List of requests and returns, with the tabs "Perlu Tindakan Saya" and "Semua" | `production:material-request:read` | Buat Permintaan (`…:write`), Buat Pengembalian (`…:receive`) | planned |
| `/production/material-request/new` | Request form: ask for the materials of one day | `…:read` and `…:write` | Buat Permintaan (`…:write`) | planned |
| `/production/material-request/$slug/edit` | Request form in edit mode, before the send | `…:read` and `…:write` | Simpan (`…:write`) | planned |
| `/production/material-request/$slug` | One request or one return: lines, differences, history | `…:read` | by status, see "Actions per status" | planned |
| `/production/material-request/$slug/send` | Send form | `…:read` and `…:deliver` | Kirim (`…:deliver`) | planned |
| `/production/material-request/$slug/receive` | Receipt form of a request or a return | `…:read` and `…:receive` or `…:deliver` | Terima Barang (request `…:receive`, return `…:deliver`) | planned |
| `/production/material-request/return/new` | Return form: send leftover oil back | `…:read` and `…:receive` | Kirim Pengembalian (`…:receive`) | planned |
| Print window | "Daftar Ambil Barang" | `…:read` | print | planned |
| `/item/rm` side panel, `/item/fg` FG Builder (changed) | New field "Kelipatan Permintaan" | existing | existing (`item:rm:write`, `item:fg:write`) | planned |
| `/production/request/$slug` (P1) | Shows the new Dipesan after a receipt or a return. No new element | existing (P1) | none | no change |

## Screen design decisions (frontend-design, 2026-12-23)

| Screen | Decision | Rules |
|---|---|---|
| Menu | One item for all roles, in the group "Produksi". A second entry in the group "Gudang" would show the same list and the same badge twice | **SA choice, user can change it** |
| List | List report. Requests and returns stand in one table with the column "Jenis", because BR31 and BR32 count documents of both kinds | **SA choice, user can change it**; DS-F01, F02 |
| List actions | "Buat Permintaan" is the primary action. "Buat Pengembalian" is an outline button beside it. No CSV: the scope has none | DS-B01 |
| "Bibit Belum Kembali" | A block of its own above the table, only in the first tab. It is not a document yet, so it is not a row of the paged table | README BR28, BR32 |
| Request form | Object page, not a side panel, because it has 7 to 38 lines | DS-F04, B02, O05; workbook |
| Lines of the request form | A checkbox per line and per group. Each proposed line is ticked at the start. An unticked line is not asked. The groups are "Bibit" and "Bahan Lain", because the team asks oil and packaging at different times | DS-G05; README BR1; workbook |
| Numbers of the request form | "Kekurangan" minus "Sudah Diminta" is "Belum Diminta". The three columns always add up, so the maker can check each proposal | README BR5, BR35 |
| Item picker | It shows no stock quantity in its search results. The quantity shows only after the pick | README BR10, AB9 |
| Send form | The field starts with the Jumlah diminta, because most lines go out in full. The staff of GM lowers the lines that are short | README BR15 |
| Receipt form | The field starts empty and is required. The transfer starts with the sent quantity, but there a second person approves the receipt. Here nobody checks it (BR17), so a filled field could be saved without a count | **SA choice, user can change it**; README BR20 |
| Return form | The field starts empty. The leftover is weighed before the use is recorded, so the Sisa bibit can still be the full received quantity | README BR26, BR27; workbook |
| Send, return | A confirmation, because both move stock and cannot be undone. It lists what is not sent, or which Permintaan Produksi loses oil | DS-M03; README BR16, BR27 |
| Request and return page | Object page in display mode. The next step of the status is the one primary action. The other actions are outline buttons | DS-B01, B03; transfer `ui.md` → Detail |
| Selisih | A side panel, not the dialog of the transfer. The rule for small forms changed after that dialog was built | DS-F04 |
| Own delivery | "Terima Barang" is hidden for the user who sent the goods. One muted line gives the reason | DS-O03; README BR18 |
| Labels | "Kembalikan Permintaan" gives a request back. "Buat Pengembalian" returns oil. "Kembali ke gudang asal" settles a difference. The three never share one label | DS-W; ux-writing.md |
| Item form | One more optional field. The RM side panel already has more than the 8 fields of DS-F04. A new layout of that panel is out of scope | DS-F04 (deviation that exists) |
| Category mark | No screen. ERP has no category screen, and the migration sets the first value (BR29) | README BR29, AC35 |
| Status pill | "Menunggu Dikirim" `warning`, "Dikembalikan" `destructive`, "Dalam Perjalanan" as in the transfer, "Ada Selisih" `warning`, "Selesai" `success`, "Dibatalkan" neutral. The text always shows | DS-C08; P1 `ui.md` |

User decisions: the list mode and the first tab (Q8), the Tambahan (Q9), and the print (Q10).

## Elements

The heading of each section is the name in the column "Screen" of the README criteria.

### List

Route `/production/material-request`. Task: the staff of GM finds what to send, the staff of GP finds what to receive or return, and the maker follows a request. Each does it several times a day. Floorplan: list report.

```wireframe
Sidebar @sidebar | Permintaan Bahan (3) | Buat Pengembalian @muted | Buat Permintaan @primary
Perlu Tindakan Saya (3) | Semua (64)
Bibit Belum Kembali
Hari Produksi | Gudang | Bibit | Buat Pengembalian @table
Cari nomor, SKU, atau nama barang | Status: Semua | Hari Produksi | Gudang: Semua
Permintaan bahan (64) | Muat Ulang @muted | Kolom @muted
Nomor | Jenis | Hari Produksi | Asal → Tujuan | Barang | Status | Langkah Berikutnya @table
< 1 2 3 > @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Sidebar item "Permintaan Bahan" | Badge with the count of the first tab. No badge at 0, while it loads, or after a failure | open → the first tab when the count is above 0, otherwise "Semua"; `GET` count (ARC) | `…:read` | AC31 |
| Tab "Perlu Tindakan Saya (n)" | The documents of "What stands in the first tab" below. The count includes the rows of "Bibit Belum Kembali" | `GET` list (ARC) | `…:read` | AC28, AC31 |
| Tab "Semua (n)" | All requests and returns with GP or the source in the user's Warehouses | `GET` list (ARC) | `…:read` | AC30 |
| Block "Bibit Belum Kembali" | One row per GP and past production day: day, GP name, each item with its Sisa bibit and unit. Hidden without a row | `GET` leftover (ARC) | `…:receive` | AC28 |
| "Buat Pengembalian" in that row | – | open → the return form with this GP and day | `…:receive` | AC25, AC28 |
| "Buat Permintaan" | – | open → the request form | `…:write` (hidden otherwise) | AC1 |
| "Buat Pengembalian" beside the title | – | open → the return form | `…:receive` (hidden otherwise) | AC25 |
| Table row | Number (first, bold), kind, production day, source and destination names, count of lines, status pill, next step | open → the request or the return | `…:read` | AC30, AC31 |
| Column "Jenis" | "Permintaan", "Tambahan 1" with "dari PB-202612-00001", or "Pengembalian" | – | `…:read` | AC41 |
| Column "Langkah Berikutnya" | The step that this user can take now, or "—". The names are in the table below | – | `…:read` | AC31 |
| Search | Number, SKU, item name | filter → `GET` list (ARC) | `…:read` | AC30 |
| "Status" | The 6 statuses | filter → `GET` list (ARC) | `…:read` | AC30 |
| "Hari Produksi" | First and last date | filter → `GET` list (ARC) | `…:read` | AC30 |
| "Gudang" | The user's Warehouses. It matches the source or the destination | filter → `GET` list (ARC) | `…:read` | AC30 |
| Pager | page, page size, total | change page → `GET` list (ARC) | `…:read` | AC30 |

Default order: "Perlu Tindakan Saya" starts with the oldest production day. "Semua" starts with the latest production day, and on one day with the newest number.
A document outside the user's Warehouses is not in the list and not in a count (AB4).

What stands in the first tab:

| Document | Who sees it | "Langkah Berikutnya" |
|---|---|---|
| Request "Menunggu Dikirim" | Staff of GM | "Kirim barang" |
| Request "Dikembalikan" | The maker who created it | "Perbaiki permintaan" |
| Request "Dalam Perjalanan" | Staff of GP, not the sender | "Terima barang" |
| Return "Dalam Perjalanan" | Staff of GM, not the sender | "Terima barang" |
| Any document with a free difference above 0 | Staff of the receiving Warehouse, not the sender | "Selesaikan selisih" |
| Any document with goods that go back to the sender | Staff of the sending Warehouse | "Konfirmasi kembali" |
| Any document with a recorded loss | Loss approver, not the recorder or a counter | "Putuskan kehilangan" |

### Request form

Routes `/production/material-request/new` and `/production/material-request/$slug/edit`. Task: Admin Produksi asks for everything that one production day lacks, once or twice a day. Floorplan: object page in create or edit mode.

```wireframe
Kembali ke Permintaan Bahan @muted | Permintaan Bahan Baru
Gudang Produksi | Gudang Asal: Gudang Manukan (bahan baku), Gudang FG (barang jadi) | Hari Produksi
Alert: PB-202612-00001 sudah ada untuk 21 Des 2026. Permintaan ini menjadi Tambahan 1. @muted
Bahan | 3 dipilih | Tambah Bahan @muted
[x] Bibit | Kekurangan | Sudah Diminta | Belum Diminta | Tersedia di Gudang Manukan | Jumlah Diminta @table
[x] FO-HOL | 2.972 ml | 0 ml | 2.972 ml | 20.000 ml | 3.000 (kelipatan 500)
[x] Bahan Lain
[x] MB120V1-W | 330 pcs | 0 pcs | 330 pcs | 1.000 pcs | 360 (kelipatan 36)
[x] A10M-HOL | 502 pcs | 0 pcs | 502 pcs | 467 pcs | 467 (35 belum bisa diminta)
Batal @muted | Buat Permintaan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Gudang Produksi" | The user's live STANDARD Warehouses. Filled in when there is only one | pick → load the lines (ARC) | `…:write` | AC1 |
| "Gudang Asal" | Radio group with the marked Warehouses: "{nama} (bahan baku)" and "{nama} (barang jadi)". The first is the default. With one marked Warehouse it is plain text | pick → load the lines (ARC) | `…:write` | AC10, AC11, AC41 |
| "Hari Produksi" | Default today (WIB). The calendar disables past days | pick → load the lines (ARC) | `…:write` | AC1, AC6, AC9, AC38 |
| Note "Tambahan" | Number and status of the first request, and the place n of this one. The number opens that request. Shows when BR38 applies | – | `…:write` | AC41 |
| Checkbox per line and per group | A ticked line is asked. The group checkbox shows the mixed state. The field of an unticked line is disabled | tick | `…:write` | AC1 |
| "Barang" | SKU and name | – | `…:write` | AC1 |
| "Kekurangan" | The sum for this day, from the production requests that README BR3 counts | – | `…:write` | AC1, AC6, AC19, AC44 |
| "Sudah Diminta" | The Dalam proses of other requests that covers this day (BR35) | – | `…:write` | AC4, AC38 |
| "Belum Diminta" | Kekurangan minus Sudah Diminta | – | `…:write` | AC4, AC5, AC19, AC37, AC38 |
| "Tersedia di {nama gudang}" | The Tersedia of the source, also without access to it | – | `…:write` | AC12, AC40 |
| "Jumlah Diminta" | Field with the item unit. It starts with the Usulan. A muted text shows the Kelipatan | type | `…:write` | AC1, AC2, AC3, AC5, AC24, AC38, AC40 |
| Text "{n} belum bisa diminta" | Belum Diminta minus Tersedia. Shows when it is above 0 | – | `…:write` | AC1 |
| Mark "Stok habis" | On a line with no Tersedia. The line has no checkbox and no field | – | `…:write` | AC4, AC40 |
| "Tambah Bahan" | Combobox with server search: SKU and name of the items of the source type. It leaves out "Tidak dilacak stok" and the items of the table. It shows no quantity | pick → load that line (ARC) | `…:write` | AC7, AC8, AC12 |
| Mark "Di luar kebutuhan" | On a line with a Kekurangan of 0 | – | `…:write` | AC7 |
| Line with "Return" | The source pieces of a Rework from Gudang FG, with their origin. Its elements stand in `docs/modules/production/rework/ui.md` (branch `feature/production-rework`) | – | `…:write` | Rework AC9 |
| "Buat Permintaan" | GP, source, day, the ticked lines with their quantities, and one idempotency key per open page | save → `POST` (ARC), then open the request | `…:write` | AC2, AC3, AC7, AC10, AC41 |
| "Batal" | – | back to the list; asks "Buang perubahan?" after a change | `…:write` | – |

An item stands in the table when its Belum Diminta is above 0. So the items that are fully asked are not there (AC4). The user can add them with "Tambah Bahan".
A change of GP, source, or day calculates the lines again. After a change of a quantity, a tick, or an added item, the page asks first (Messages).
The page does not refresh the numbers while it is open. The server checks each quantity at the save and names the lines that no longer fit.

Differences in edit mode:

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Title | "Ubah Permintaan Bahan: " and the number | – | `…:write` | AC13 |
| GP, source, day | Plain text | – | `…:write` | – |
| Return note | Alert with the reason, the name, and the time, while the status is "Dikembalikan" | – | `…:write` | AC16 |
| Lines | The lines of this request, each ticked. "Jumlah Diminta" holds the saved quantity. A new Usulan never replaces it | – | `…:write` | AC13, AC15 |
| "Sudah Diminta" | The Dalam proses of the other requests only | – | `…:write` | AC15 |
| "Tersedia di {nama gudang}" | Tersedia plus the reservation of this request, with the text "Termasuk yang sudah dipesan permintaan ini." | – | `…:write` | AC13, AC40 |
| "Simpan" | The ticked lines and the version | save → `PUT` (ARC), then open the request | `…:write` | AC13, AC14, AC16, AC29 |

After the send or a cancel, this route shows "Permintaan ini tidak bisa diubah lagi" and a link to the request (AC14).

### Request

Route `/production/material-request/$slug`, for a request. Task: each side sees what is asked, sent, and received, and takes the next step. Floorplan: object page in display mode.

```wireframe
Kembali @muted | PB-202612-00001 | Menunggu Dikirim | Cetak Daftar Ambil Barang @muted | Kembalikan Permintaan @muted | Kirim Barang @primary
Permintaan Bahan | Langkah berikutnya: menunggu dikirim oleh Gudang Manukan @muted
Hari Produksi | Gudang Manukan → Gudang Produksi | Dibuat oleh | Dikirim oleh | Diterima oleh
Barang | Diminta | Kekurangan Sekarang @table
Barang (after the send) | Diminta | Dikirim | Tidak Dikirim | Diterima | Selisih @table
Tambahan | Nomor | Status | Barang @table
Total per barang | Diminta | Dikirim @table
Selisih | Selesaikan Selisih @muted
Barang | Penyelesaian | Jumlah | Alasan | Dicatat oleh | Status | Aksi @table
Riwayat | waktu, pengguna, perubahan, alasan @table
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | Number, status pill, kind. On a Tambahan: "Tambahan 1 dari PB-202612-00001"; that number opens the first request | `GET` detail (ARC) | `…:read` | AC2, AC20, AC41 |
| "Langkah berikutnya" | The next step and the Warehouse that takes it. Hidden when the request is finished or cancelled | – | `…:read` | AC31 |
| Key facts | Production day, source and destination, and the maker, the sender, and the receiver with their times | – | `…:read` | AC20 |
| Return note, cancel reason | Reason, name, and time, while the status is "Dikembalikan" or "Dibatalkan" | – | `…:read` | AC13, AC16 |
| Lines before the send | SKU, name, Jumlah diminta, "Kekurangan Sekarang", mark "Di luar kebutuhan" | – | `…:read` | AC2, AC7, AC15 |
| Lines after the send | SKU, name, Diminta, Dikirim, Tidak Dikirim, Diterima, Selisih (the open difference), mark "Di luar kebutuhan" | – | `…:read` | AC17, AC20, AC22, AC23, AC42 |
| Section "Tambahan" | On the first request only: number, status, and count of lines of each Tambahan. A row opens it | open → that request | `…:read` | AC41 |
| "Total per barang" | On the first request with a Tambahan: per item the sum of Diminta and of Dikirim over the first request and each Tambahan. A cancelled one is not in the sum | – | `…:read` | AC41 |
| "Ubah" | – | open → the request form | `…:write` | AC13, AC14, AC16 |
| "Batalkan Permintaan" | Reason (required), version | `ConfirmDialog` → cancel (ARC) | `…:write` | AC13, AC14, AC29 |
| "Kembalikan Permintaan" | Reason (required), version | `ConfirmDialog` → give back (ARC) | `…:deliver` | AC16, AC29 |
| "Kirim Barang" | – | open → the send form | `…:deliver` | AC17 |
| "Terima Barang" | – | open → the receipt form | `…:receive`, not the sender | AC20, AC21, AC23 |
| Text in place of "Terima Barang" | "Barang ini harus diterima orang lain, karena Anda yang mengirim." | – | `…:receive`, the sender | AC21 |
| "Cetak Daftar Ambil Barang" | – | open → the print window | `…:read` | AC32 |
| Section "Selisih" | Shows after a difference. One row per recorded outcome: item, "Kembali ke gudang asal" or "Hilang", quantity, reason, recorder, status | – | `…:read` | AC22, AC23, AC42, AC43 |
| "Selesaikan Selisih" | Shows while the free difference is above 0 | open → the side panel | `…:receive`, not the sender | AC23, AC42, AC43 |
| "Konfirmasi Kembali" (row) | Version | `ConfirmDialog` → confirm (ARC). The stock of the sender goes up | `…:deliver` | AC42 |
| "Setujui", "Tolak" (row of a loss) | Version; a reason for "Tolak" | `ConfirmDialog` → decide (ARC). A refused loss is free again | `warehouse:transfer:approve-loss`, not the recorder or a counter | AC23, AC43 |
| "Batalkan Pencatatan" (row that waits) | Version | `ConfirmDialog` → withdraw (ARC). The quantity is free again | `…:receive` | AC43 |
| "Riwayat" | Each event with time, user, old and new value, and reason | – | `…:read` | AC33 |

The place n of a Tambahan is its order of creation after the first request.

#### Side panel "Selesaikan Selisih"

```wireframe
Selesaikan Selisih
PB-202612-00001 @muted
Barang: MB120V1-W (selisih 2 pcs)
Penyelesaian: Kembali ke gudang asal | Hilang
Jumlah | Alasan
Batal @muted | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Barang" | The lines with a free difference above 0, with that quantity | pick | the receiving side | AC23, AC42 |
| "Penyelesaian" | "Kembali ke gudang asal": "Gudang asal mengonfirmasi barangnya." "Hilang": "Orang lain menyetujui kehilangan ini." | pick | the receiving side | AC23, AC42 |
| "Jumlah", "Alasan" | Above 0 and at most the free difference; required text | type | the receiving side | AC23, AC42 |
| "Simpan" | Line, outcome, quantity, reason, version | save → (ARC) | the receiving side | AC23 |

#### The page of a return

A return uses the same page. The table shows the differences.

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | Number, status pill, "Pengembalian Bahan" | `GET` detail (ARC) | `…:read` | AC25 |
| Lines | SKU, name, Dikembalikan, Diterima, Selisih | – | `…:read` | AC25, AC27 |
| Section "Permintaan produksi yang kehilangan bibit" | Number, item, quantity, as confirmed at the send. Hidden without a row | open → that Permintaan Produksi | `…:read` | AC39 |
| "Terima Barang", "Selesaikan Selisih", "Batalkan Pencatatan" | as on a request | as on a request | `…:deliver`, not the sender | AC25, AC27 |
| "Konfirmasi Kembali" | as on a request | as on a request | `…:receive` | AC27 |

It has no "Ubah", no "Batalkan", no print, and no section "Tambahan".

#### Actions per status

Request:

| Status | "Ubah", "Batalkan Permintaan" (maker) | "Kembalikan Permintaan", "Kirim Barang" (GM) | "Terima Barang" (GP) | "Selesaikan Selisih" (GP) | "Konfirmasi Kembali" (GM), "Setujui" and "Tolak" (loss approver), "Batalkan Pencatatan" (GP) | Print |
|---|---|---|---|---|---|---|
| Menunggu Dikirim | yes | yes | no | no | no | yes |
| Dikembalikan | yes | no | no | no | no | yes |
| Dalam Perjalanan | no | no | yes | no | no | no |
| Ada Selisih | no | no | yes, while the free difference is above 0 | yes, while the free difference is above 0 | yes, while an outcome waits | no |
| Selesai | no | no | no | no | no | no |
| Dibatalkan | no | no | no | no | no | no |

Return:

| Status | "Terima Barang" (GM) | "Selesaikan Selisih" (GM) | "Konfirmasi Kembali" (GP), "Setujui" and "Tolak" (loss approver), "Batalkan Pencatatan" (GM) |
|---|---|---|---|
| Dalam Perjalanan | yes | no | no |
| Ada Selisih | yes, while the free difference is above 0 | yes, while the free difference is above 0 | yes, while an outcome waits |
| Selesai | no | no | no |

### Send form

Route `/production/material-request/$slug/send`. Task: the staff of GM enters what leaves the shelf, with the filled "Daftar Ambil Barang" beside the screen. Floorplan: object page in edit mode.

```wireframe
Kembali ke PB-202612-00001 @muted | Kirim Barang: PB-202612-00001
Gudang Manukan → Gudang Produksi | Hari Produksi 21 Des 2026
Barang | Diminta | Jumlah Dikirim | Tidak Dikirim @table
A10M-HOL | 467 pcs | 460 | 7 pcs
Batal @muted | Kirim @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lines | SKU, name, Jumlah diminta, in the groups "Bibit" and "Bahan Lain" | `GET` detail (ARC) | `…:deliver` | AC17 |
| "Jumlah Dikirim" | Field with the item unit. It starts with the Jumlah diminta | type | `…:deliver` | AC17, AC18 |
| "Tidak Dikirim" | Jumlah diminta minus Jumlah Dikirim, while the user types | – | `…:deliver` | AC17 |
| "Kirim" | The quantities, the version, and an idempotency key | `ConfirmDialog` with each line that is not sent in full → send (ARC), then open the request | `…:deliver` | AC17, AC18, AC29 |
| "Batal" | – | back to the request; asks "Buang perubahan?" after a change | `…:deliver` | – |

### Receipt form

Route `/production/material-request/$slug/receive`. Task: the receiver counts the goods and enters each count. GP receives a request, and GM receives a return. Floorplan: object page in edit mode.

```wireframe
Kembali ke PB-202612-00001 @muted | Terima Barang: PB-202612-00001
Gudang Manukan → Gudang Produksi | Dikirim 21 Des 2026, 08.10
Hitung barangnya dulu, lalu isi setiap baris. Isi 0 jika barang tidak ada. @muted
Barang | Dikirim | Sudah Diterima | Belum Diterima | Jumlah Diterima | Selisih @table
MB120V1-W | 360 pcs | 0 pcs | 360 pcs | 355 | 5 pcs
Batal @muted | Terima Barang @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lines | SKU, name, Dikirim, Sudah Diterima, Belum Diterima. Belum Diterima is the free difference, and before the first count the sent quantity. A line where it is 0 is not here | `GET` detail (ARC) | request `…:receive`, return `…:deliver`; not the sender | AC20, AC23, AC25, AC42, AC43 |
| "Jumlah Diterima" | Field with the item unit. It starts empty and is required. 0 is a valid count, also on each line | type | same | AC20, AC22, AC25, AC27 |
| "Selisih" | Belum Diterima minus Jumlah Diterima, while the user types. Empty before a count | – | same | AC22, AC27 |
| "Terima Barang" | The counts, the version, and an idempotency key | save → (ARC), then open the document. The stock goes up at once | same | AC20, AC21, AC22, AC25, AC27, AC29 |
| "Batal" | – | back to the document; asks "Buang perubahan?" after a change | same | – |

### Return form

Route `/production/material-request/return/new`. Task: the staff of GP weighs the leftover oil and sends it back, at the end of each day. Floorplan: object page in create mode.

```wireframe
Kembali ke Permintaan Bahan @muted | Pengembalian Bahan Baru
Gudang Produksi | Hari Produksi | Tujuan: Gudang Manukan
Isi hasil timbang. Kosongkan bibit yang tidak dikembalikan. @muted
Bibit | Diterima | Terpakai | Sudah Dikembalikan | Sisa Bibit | Jumlah Dikembalikan @table
FO-HOL | 5.000 ml | 3.325 ml | 0 ml | 1.675 ml | 1.675
Batal @muted | Kirim Pengembalian @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Gudang Produksi" | The user's STANDARD Warehouses with a Sisa bibit. Filled in from the link, or when there is only one | pick → load the days (ARC) | `…:receive` | AC25 |
| "Hari Produksi" | The days with a Sisa bibit. Filled in from the link. Otherwise the oldest day | pick → load the lines (ARC) | `…:receive` | AC25, AC28 |
| "Tujuan" | The source of the requests of that day, as text | – | `…:receive` | AC25 |
| Lines | SKU, name, Diterima, Terpakai (recorded in P3, also without a finish), Sudah Dikembalikan, Sisa Bibit. Only daily-return items with a Sisa bibit above 0 | `GET` leftover of the day (ARC) | `…:receive` | AC25, AC26 |
| "Jumlah Dikembalikan" | Field with the item unit. It starts empty. An empty line is not in the return | type | `…:receive` | AC25, AC26, AC39 |
| "Kirim Pengembalian" | GP, day, the filled lines, and an idempotency key | open → the confirmation, then save → `POST` (ARC) and open the return | `…:receive` | AC25, AC26, AC29, AC39 |
| "Batal" | – | back to the list; asks "Buang perubahan?" after a change | `…:receive` | – |

#### Confirmation "Kirim Pengembalian"

```wireframe
Kirim pengembalian ke Gudang Manukan?
FO-NO1 3.000 ml, hari produksi 21 Des 2026. Stok Gudang Produksi langsung berkurang.
Permintaan produksi yang kehilangan bibit:
PP-202612-00001 | FO-NO1 1.654 ml @table
Batal @muted | Kirim @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Facts | Each item with its quantity, the day, the destination | – | `…:receive` | AC25 |
| List "Permintaan produksi yang kehilangan bibit" | Number, item, quantity. Hidden when no request loses oil | load → (ARC) when the dialog opens | `…:receive` | AC39 |
| "Kirim" | as in the form | save → `POST` (ARC) | `…:receive` | AC25, AC39 |

The list is a view of that moment. The history of the return shows the final result (AB10).

### Print

"Daftar Ambil Barang", one page or more, from a request before the send. The staff of GM takes it to the shelf.

```wireframe
Daftar Ambil Barang | PB-202612-00001
Gudang Manukan → Gudang Produksi | Hari Produksi 21 Des 2026 | Dibuat oleh | Dicetak
No | SKU | Nama | Satuan | Diminta | Disiapkan @table
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Head | Number, source, destination, production day, maker, time of the print | `GET` print data (ARC) | `…:read` | AC32 |
| Lines | Number of the line, SKU, name, unit, Jumlah diminta, and an empty column "Disiapkan", in the groups "Bibit" and "Bahan Lain" | – | `…:read` | AC32 |

It has no signature, because the receipt in ERP is the proof (README Q10). After the send, the page offers no print.

### Item form

The RM side panel (`/item/rm`) and the FG Builder, step "Detail" (`/item/fg`), get one field.

```wireframe
Min Stock | Kelipatan Permintaan
Usulan permintaan bahan dibulatkan ke atas ke kelipatan ini. Kosongkan jika tidak ada. @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Kelipatan Permintaan" | Optional number above 0, in the unit of the item. A whole number for an FG | save → existing item save (ARC) | `item:rm:write` or `item:fg:write` | AC34 |

`ARC` can replace the free number by a unit of the item (README, For `ARC`). The label and the helper text then stay.

## Permission matrix

Each actor also holds the read key. A user who holds several keys gets the union. "own" means that the named Warehouse of the document is in the scope of the user.

| Action | Reader | Maker | Staff of GM | Staff of GP | Loss approver | Item editor |
|---|---|---|---|---|---|---|
| Open the list and a document; print | allow, own GP or source | allow, own GP or source | allow, own GP or source | allow, own GP or source | allow, own GP or source | deny without the read key |
| See "Perlu Tindakan Saya" and its badge | allow (always empty) | allow, own returned requests | allow, requests to send, returns to receive | allow, requests to receive, "Bibit Belum Kembali" | allow, losses to decide | deny without the read key |
| See the Tersedia of the source in the request form | deny | allow, without access to the source | deny | deny | deny | deny |
| Create, change, cancel a request | deny | allow, own GP | deny | deny | deny | deny |
| Give back or send a request | deny | deny | allow, own source | deny | deny | deny |
| Receive a request; record or withdraw its difference | deny | deny | deny | allow, own GP, not the sender | deny | deny |
| Confirm goods of a request that come back | deny | deny | allow, own source | deny | deny | deny |
| Create and send a return | deny | deny | deny | allow, own GP | deny | deny |
| Receive a return; record or withdraw its difference | deny | deny | allow, own destination, not the sender | deny | deny | deny |
| Confirm goods of a return that come back | deny | deny | deny | allow, own GP | deny | deny |
| Approve or refuse a loss | deny | deny | deny | deny | allow, own receiving Warehouse, not the recorder or a counter | deny |
| Change the Kelipatan permintaan | deny | deny | deny | deny | deny | allow |

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | maxPages | staleTime | Decided |
|---|---|---|---|---|---|
| Tabs "Perlu Tindakan Saya" and "Semua" | paged | 25 | – | `ARC` | user 2026-12-23 (README Q8) |
| Block "Bibit Belum Kembali" | all rows at once | – | – | `ARC` | derived: one row per GP and day that has a leftover |

## List state in the URL (FD04)

| Key | Values | Default |
|---|---|---|
| `view` | `my_tasks` | empty (Semua) |
| `search` | text | empty |
| `status` | one of the 6 statuses | empty (Semua) |
| `day_from`, `day_to` | date | empty |
| `location` | slug of a Warehouse | empty (Semua) |
| `page`, `take` | number | 1, 25 |
| `location`, `day` (return form) | slug of the GP, date | empty |

A change of the tab, of a filter, or of `take` goes back to page 1.

## Forms

| Form | Fields | Server errors mapped | Status |
|---|---|---|---|
| Request form | GP, source, day, item and quantity per line | Day → the field. No mark, no route → `Alert` above the lines. Quantity above the Tersedia → the line, with the new Tersedia. Old version, opname → `Alert` above the form | planned |
| Send form | sent quantity per line | Quantity → the line. All lines 0 → above the lines. Old version, opname → `Alert` above the form | planned |
| Receipt form | received quantity per line | Quantity → the line. Own delivery, old version, opname → `Alert` above the form | planned |
| Return form | GP, day, quantity per line | Quantity → the line. No line → above the lines. Opname → `Alert` above the form | planned |
| Selesaikan Selisih | item, outcome, quantity, reason | Quantity, reason → the field. Old version → `Alert` in the panel | planned |
| Batalkan Permintaan, Kembalikan Permintaan, Tolak | reason | Empty reason → the field. Old version → `Alert` in the dialog | planned |
| Item form | Kelipatan permintaan | Value → the field | planned |

## Messages

| Situation | Channel | Indonesian text |
|---|---|---|
| Request created, changed, cancelled, given back | toast | "Permintaan bahan dibuat", "Permintaan bahan disimpan", "Permintaan bahan dibatalkan", "Permintaan bahan dikembalikan" |
| Goods sent, received | toast | "Barang dikirim", "Barang diterima" |
| Return sent | toast | "Pengembalian dikirim" |
| Difference recorded, confirmed, decided, withdrawn | toast | "Penyelesaian selisih dicatat", "Barang kembali dikonfirmasi", "Kehilangan disetujui", "Kehilangan ditolak", "Pencatatan dibatalkan" |
| Tambahan | `Alert` (info) above the lines | "PB-202612-00001 sudah ada untuk 21 Des 2026. Permintaan ini menjadi Tambahan 1." |
| New day, source, or GP after a change of the lines | `ConfirmDialog` | "Hitung ulang daftar bahan?" "Pilihan dan jumlah yang Anda ubah akan hilang." [Batal] [Hitung Ulang] |
| Kirim | `ConfirmDialog` | "Kirim PB-202612-00001 ke Gudang Produksi?" "Satu permintaan hanya dikirim sekali. Yang tidak dikirim: A10M-HOL 7 pcs." [Batal] [Kirim] |
| Kirim, each line in full | `ConfirmDialog` | "Kirim PB-202612-00001 ke Gudang Produksi?" "Semua barang dikirim sesuai permintaan." [Batal] [Kirim] |
| Kembalikan Permintaan | `ConfirmDialog` with "Alasan" | "Kembalikan PB-202612-00001?" "Pembuat memperbaiki permintaan ini, lalu menyimpannya lagi. Stok tetap dipesan." [Batal] [Kembalikan Permintaan] |
| Batalkan Permintaan | `ConfirmDialog` with "Alasan" | "Batalkan PB-202612-00001?" "Stok yang dipesan dilepas. Permintaan yang dibatalkan tidak bisa dibuka lagi." [Kembali] [Batalkan Permintaan] |
| Konfirmasi Kembali | `ConfirmDialog` | "Konfirmasi MB120V1-W 2 pcs sudah kembali?" "Stok Gudang Manukan bertambah 2 pcs." [Batal] [Konfirmasi Kembali] |
| Setujui a loss | `ConfirmDialog` | "Setujui kehilangan MB120V1-W 2 pcs?" "Stok ini dihapus dari ERP." [Batal] [Setujui] |
| Tolak a loss | `ConfirmDialog` with "Alasan" | "Tolak kehilangan MB120V1-W 2 pcs?" "Selisihnya terbuka lagi." [Batal] [Tolak] |
| Batalkan Pencatatan | `ConfirmDialog` | "Batalkan pencatatan MB120V1-W 2 pcs?" "Selisihnya terbuka lagi." [Kembali] [Batalkan Pencatatan] |
| Required field is empty | at the field | "Pilih gudang produksi.", "Pilih gudang asal.", "Pilih hari produksi.", "Pilih penyelesaian.", "Alasan wajib diisi." |
| Past day | at the field | "Pilih hari ini atau setelahnya." |
| Jumlah Diminta | at the line | "Isi jumlah lebih dari 0, atau hapus centangnya.", "Maksimal 467 pcs, sesuai stok Gudang Manukan." |
| No ticked line | above the lines | "Centang minimal satu bahan." |
| The stock changed before the save | at the line | "Stok Gudang Manukan sekarang 400 pcs. Turunkan jumlahnya." |
| Jumlah Dikirim | at the line | "Isi 0 sampai 360 pcs." |
| Each line is 0 at the send | above the lines | "Isi jumlah minimal pada satu barang. Jika tidak ada barang, kembalikan permintaan ini." |
| Jumlah Diterima | at the line | "Isi jumlah yang dihitung. Isi 0 jika barang tidak ada.", "Maksimal 360 pcs, sesuai yang dikirim." |
| Jumlah Dikembalikan | at the line | "Isi jumlah lebih dari 0, atau kosongkan.", "Maksimal 1.675 ml, sesuai sisa bibit." |
| No filled line in the return | above the lines | "Isi jumlah minimal pada satu bibit." |
| Fraction of an FG | at the line | "Isi bilangan bulat." |
| Selesaikan Selisih | at the field | "Isi lebih dari 0, maksimal 2 pcs." |
| Kelipatan Permintaan | at the field | "Isi lebih dari 0, atau kosongkan." |
| No mark for the source | `Alert` (warning) in place of the lines | "Gudang Utama RM belum diatur. Atur tandanya di Detail Gudang." |
| No supply route | `Alert` (warning) in place of the lines | "Gudang Produksi belum punya jalur pasokan dari Gudang Manukan. Atur di Detail Gudang, tab Jaringan Pasokan." |
| Opname at the sender | `Alert` above the form | "Gudang Manukan sedang opname (SO-202612-00001). Lanjutkan setelah opname selesai." |
| Opname at the receiver | `Alert` above the receipt form | "Gudang Produksi sedang opname (SO-202612-00001). Terima barang setelah opname selesai." |
| Own delivery | `Alert` above the receipt form | "Barang ini harus diterima orang lain, karena Anda yang mengirim." |
| Old version | `Alert` | "Permintaan bahan berubah. Muat ulang, lalu periksa lagi." |
| Lost answer of a save | `Alert` (warning), DS-M07 | "Status penyimpanan belum pasti", with "Kirim Ulang" and "Periksa Data" |

## States

| Screen | Empty | Loading | Error |
|---|---|---|---|
| List, no document | "Belum ada permintaan bahan", with "Buat Permintaan" for a maker | table skeleton | "Permintaan bahan tidak dapat dimuat", with "Muat Ulang" |
| Tab "Perlu Tindakan Saya", empty | "Tidak ada permintaan bahan yang menunggu tindakan Anda.", with "Lihat Semua" | – | – |
| List, no result | "Permintaan bahan tidak ditemukan. Ubah pencarian atau filter." | – | – |
| Block "Bibit Belum Kembali" | hidden | skeleton of one row | "Sisa bibit tidak dapat dimuat", with "Coba Lagi" |
| Lines of the request form | "Tidak ada bahan yang belum diminta untuk hari ini.", with "Tambah Bahan" | table skeleton, and "Buat Permintaan" waits | "Daftar bahan tidak dapat dihitung", with "Coba Lagi" |
| Lines of the request form, no field filled | "Pilih gudang produksi, gudang asal, dan hari produksi untuk melihat bahan." | – | – |
| Request, return, send form, receipt form | – | page skeleton | "Permintaan bahan tidak dapat dimuat", with "Muat Ulang". Out of scope: "Permintaan bahan tidak ditemukan" |
| Return form | "Tidak ada sisa bibit di gudang ini." | table skeleton | "Sisa bibit tidak dapat dimuat", with "Coba Lagi" |
| List of requests that lose oil (confirmation) | hidden | "Memeriksa stok permintaan produksi..." "Kirim" waits for the answer | "Dampak pengembalian tidak dapat diperiksa", with "Coba Lagi". "Kirim" stays disabled |
