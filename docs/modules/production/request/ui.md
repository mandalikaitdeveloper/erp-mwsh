# Production — production request with a stock check — UI

Design rules: `docs/DESIGN.md`. Rules and criteria: [README.md](README.md).
Feature code (proposed): `apps/web/src/features/production/request/`.
Routes (proposed): `apps/web/src/app/(application)/production/request/`.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-production-request.md`.

Status of every item in this file: planned. This file holds the requirements of `SA`. `ARC` adds the endpoints; "(ARC)" marks each one.
In this file, "request" is a Permintaan Produksi. The examples use the fixture of the README.
The rework file is `docs/modules/production/rework/ui.md` (branch `feature/production-rework`). It holds the elements of a Rework that this file names.

## Screen flow

```mermaid
flowchart LR
  menu["Sidebar: Permintaan Produksi"] --> list["List: Perlu Tindakan Saya, Semua"]
  menu --> week["Tab: Jadwal"]
  list -->|"Buat Permintaan"| new["New request page"]
  new -->|"Buat Permintaan (save)"| doc["Request document"]
  list -->|"row"| doc
  week -->|"row"| doc
  week -->|"Atur Kapasitas, Ubah Kapasitas"| cap{{"Side panels of the capacity"}}
  cap --> week
  doc -->|"Ubah, before the acceptance"| edit["Edit request page"]
  edit -->|"Simpan"| doc
  doc -->|"Terima, Kembalikan, Batalkan Permintaan"| dlg{{"Confirmation"}}
  dlg --> doc
  doc -->|"Pindah Tanggal, Ubah Jumlah, after the acceptance"| panel{{"Side panel"}}
  panel --> doc
  recipe["Resep (BOM)"] -->|"Lebih Isi (P0b)"| size{{"Size settings sheet"}}
```

Entry per role:
- The reader, the maker, and the acceptor enter at the sidebar item. It stands in the group "Produksi", before "Resep (BOM)".
- The recipe editor enters at "Resep (BOM)", as today.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/production/request` | Tabs "Perlu Tindakan Saya", "Semua", and "Jadwal". P3 adds the tab "Sisa Racikan". The rework file adds the buttons "Buat Rework" and "Rework per Hari" | `production:request:read` | Buat Permintaan, Atur Kapasitas, Ubah Kapasitas (`…:write`) | planned |
| `/production/request/new` | Create one request | `…:read` and `…:write` | Buat Permintaan (`…:write`) | planned |
| `/production/request/$slug` | One request: materials, decision, changes, history | `…:read` | by status, see "Actions per status" | planned |
| `/production/request/$slug/edit` | Change a request before its acceptance | `…:read` and `…:write` | Simpan (`…:write`) | planned |
| `/production/recipe`, size settings sheet (P0b, changed) | New column with the time per piece | `production:recipe:read` | Simpan (`production:recipe:write`) | planned |
| `/warehouse/transfer` (existing) | The refusal of AC48 uses the message of today | existing | existing | no change |

## Screen design decisions (frontend-design, 2026-12-23)

| Screen | Decision | Rules |
|---|---|---|
| List | List report. "Buat Permintaan" stands beside the title and is the one primary action. The two buttons of the rework file are outline buttons. No CSV and no print: the scope has none | DS-F01, F02, B01; README Out of scope |
| Tabs | "Perlu Tindakan Saya (n)", "Semua", and "Jadwal". The fourth tab, "Sisa Racikan", belongs to P3 (its `ui.md`, "Leftover tab"). The menu item opens the first tab when its count is above 0, otherwise "Semua" | README Q10; ux-flow `ui.md` (slice 2) |
| Jadwal | A tab of the list, not a page of its own. It shows one week, one group per day, and each request of the day. It has no pager, because a week holds about 50 requests | README BR46; workbook (2 to 13 per day) |
| Capacity | Two side panels that open from "Jadwal", not a page. The weekdays are one fixed list of seven numbers. A date has a number and a note | DS-F04; README BR56, BR57 |
| Head of a day | Each of the seven days shows, also in an empty week, so that a maker can set a holiday ahead. A mark is `warning` and always has its text. The capacity shows only in a mark or for a Kapasitas khusus | DS-C08; README BR49, BR57 to BR59, Q25 |
| New and edit | Object page, not a side panel, because the material table is long and the user reads it before the save | DS-F03, F04, B02, O05 |
| Materials | The table calculates again after each change of a field. It never waits for the save, because the shortage decides the quantity | README BR10, BR18, BR21 |
| Recipe option | A radio group above the table, one per set. The proposal has a short reason. After a choice of the maker, the group keeps that choice and still shows the proposal | DS-O02; README BR14–BR16 |
| Rework | The table gets a checkbox per line. The source pieces stand first, without a checkbox (rework file). The other two types have no checkbox, so nobody can leave out a line by mistake | DS-O03; README BR7 |
| "Jatah Stok" | The column shows the stock that this request gets, not the stock on hand. A helper text explains it, because the number can differ from "Stok RM". The text also says that oil counts per day | README BR19, BR30, BR54 |
| Name of GM | Each text shows the name of the marked Warehouse, for example "Gudang Manukan". The code holds no name | README BR18, BR22, BR52 |
| Document | Object page in display mode. "Kembalikan" and "Terima" stand in the footer, because the acceptor reads the materials first. The other actions stand in the header | DS-B02, B03; floorplans.md |
| Terima | The dialog lists each request that loses stock. This is the guard against an acceptance by mistake | README BR53 |
| Pindah Tanggal, Ubah Jumlah | Two side panels, not one, because a date takes effect at once and a quantity waits. One panel for both would hide this | DS-F04; README BR34, BR35 |
| Own request | The pair "Kembalikan" and "Terima" is hidden for a user who created or changed the request. One muted line gives the reason | DS-O03; README BR26, BR36 |
| Time per size | One more column in the sheet "Lebih Isi" of P0b. The sheet then holds two values, so its name becomes "Pengaturan per Ukuran" | README BR48; P0b `ui.md` |
| Status pill | "Menunggu Diterima" `warning`, "Dikembalikan" `destructive`, "Diterima" `success`, "Dibatalkan" neutral. The marks "Bahan kurang" and "Lewat jadwal" are `warning`. No pill uses color alone: the text always shows | DS-C08; actions-and-messages.md |

User decisions: the tabs and the list mode (Q10), the option choice (Q9, Q12), the planned minutes (Q11, Q16), and the capacity (Q22 to Q27). The other rows follow `docs/DESIGN.md` or a stock document of today.

## Elements

### List `/production/request`

Task: a maker plans, an acceptor finds the requests that wait, and a reader looks up a request. Each does it several times a day. Floorplan: list report.

```wireframe
Sidebar @sidebar | Permintaan Produksi (2) | Buat Permintaan @primary
Perlu Tindakan Saya (2) | Semua (48) | Jadwal | Sisa Racikan
Cari nomor, SKU, atau nama produk | Status: Semua | Jenis: Semua | Tanggal Produksi | Gudang: Semua | Bahan: Semua
Permintaan produksi (48) | Muat Ulang @muted | Kolom @muted
Nomor | Produk | Jenis | Jumlah | Tanggal Produksi | Gudang | Bahan | Catatan | Status @table
< 1 2 > @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Sidebar item "Permintaan Produksi" | Badge with the count of the first tab. No badge at 0, while it loads, or after a failure | open → the list; `GET` count (ARC) | `…:read` | AC50 |
| Tab "Perlu Tindakan Saya (n)" | Requests and new quantities that the user may accept. Returned requests, returned new quantities, and requests "Lewat jadwal" that the user created. P3 adds its own rows (P3 BR43) | `GET` list (ARC) | `…:read` | AC43, AC45, AC50 |
| Tab "Semua (n)" | All requests of the user's Warehouses | `GET` list (ARC) | `…:read` | AC49 |
| "Buat Permintaan" | – | open → `/production/request/new` | `…:write` (hidden otherwise) | AC1 |
| Table row | Number (first, bold), FG SKU and name, type, quantity, production date, GP name, material status, note or "—", status pill | open → the document | `…:read` | AC12, AC49 |
| Column "Bahan" | "Bahan kurang", "Perlu dari gudang lain", or "Cukup". "–" for a cancelled request and after the finish of the production | – | `…:read` | AC22, AC49, AC76 |
| Marks below the status | "Lewat jadwal", "Perubahan jumlah menunggu: 191", "Perubahan jumlah dikembalikan" | – | `…:read` | AC39, AC43, AC45 |
| Search | Number, FG SKU, FG name | filter → `GET` list (ARC) | `…:read` | AC49 |
| "Status", "Jenis", "Gudang" | The 4 statuses, and the 4 of P3; the 3 types; the user's STANDARD Warehouses | filter → `GET` list (ARC) | `…:read` | AC49 |
| "Tanggal Produksi" | First and last date | filter → `GET` list (ARC) | `…:read` | AC49 |
| "Bahan" | "Semua", "Bahan kurang" | filter → `GET` list (ARC) | `…:read` | AC49 |
| Pager | page, page size, total | change page → `GET` list (ARC) | `…:read` | AC49 |

Default order: the latest production date first. On one date, the order of the Urutan stok.
A request of a Warehouse outside the user's scope is not in the list and not in a count (AB4).

### Tab "Jadwal"

Task: GP and Admin Produksi see what the team makes on each day of the week.

```wireframe
Perlu Tindakan Saya (2) | Semua (48) | Jadwal | Sisa Racikan
Minggu Sebelumnya @muted | 21 sampai 27 Des 2026 | Minggu Berikutnya @muted | Minggu Ini @muted | Gudang: Semua | Atur Kapasitas @muted
Senin, 21 Des 2026 | 10 permintaan | 409 menit, hanya Produksi biasa | Ubah Kapasitas @muted
Nomor | Produk | Jenis | Jumlah | Menit | Bahan | Catatan | Status @table
Selasa, 22 Des 2026 | 10 permintaan | 490 menit | 1 permintaan bahan kurang | Ubah Kapasitas @muted
Nomor | Produk | Jenis | Jumlah | Menit | Bahan | Catatan | Status @table
Jumat, 25 Des 2026 | Tidak ada permintaan | Libur: Natal | Ubah Kapasitas @muted
Sabtu, 26 Des 2026 | 1 permintaan | 317 menit | Lewat 300 menit | Ubah Kapasitas @muted
Nomor | Produk | Jenis | Jumlah | Menit | Bahan | Catatan | Status @table
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Minggu Sebelumnya", "Minggu Berikutnya", "Minggu Ini" | The week from Monday to Sunday. No limit in the past | change the week → `GET` week (ARC) | `…:read` | AC51 |
| "Gudang" | The user's STANDARD Warehouses. The totals follow the filter | filter → `GET` week (ARC) | `…:read` | – |
| Day head | Day and date, count of requests, total minutes | – | `…:read` | AC51, AC54 |
| Mark "Lewat {n} menit" | Shows when the shown total is above the capacity of the day. {n} is that capacity | – | `…:read` | AC54, AC71, AC72, AC75 |
| Mark "{n} permintaan bahan kurang" | Count of the requests of the day with "Bahan kurang". No mark at 0 | – | `…:read` | AC76, AC77 |
| Text "Libur" | Shows on a day with the capacity 0. With a request on it, the day also has the mark "Ada permintaan di hari libur" | – | `…:read` | AC73 |
| Text of a Kapasitas khusus | "Kapasitas khusus 480 menit: Lembur". For 0: "Libur: Natal". Without a note, the text ends before the colon | – | `…:read` | AC72, AC73 |
| "Atur Kapasitas" | – | open → the side panel "Kapasitas per Hari" | `…:write` (hidden otherwise) | AC74, AC75 |
| "Ubah Kapasitas" of a day | – | open → the side panel "Kapasitas Tanggal" for that date | `…:write` (hidden otherwise) | AC72, AC73, AC74 |
| Text "hanya Produksi biasa" | Shows on a day with a Sisa racik or a Rework | – | `…:read` | AC55 |
| Text "n permintaan tanpa waktu" | Count of the Produksi biasa requests whose size has no time | – | `…:read` | AC55 |
| Row | Number, FG SKU and name, type, quantity, planned minutes or "–", material status, note, status pill with its marks | open → the document | `…:read` | AC51, AC52, AC55 |

On a day, the rows follow the Urutan stok. A waiting or returned request stands after the accepted ones. A cancelled request is not here. A day without a request shows "Tidak ada permintaan", also in an empty week.

### New request `/production/request/new`

Task: Admin Produksi plans one FG for one day and sees at once if the materials are enough. Floorplan: object page in create mode.

```wireframe
Kembali ke Permintaan Produksi @muted | Buat Permintaan
Produk | Jenis: Produksi biasa, Sisa racik, Rework
Jumlah | Tanggal Produksi | Gudang Produksi
Catatan (opsional)
Bahan | Bisa dibuat sekarang: 138 dari 1.000 | Bahan kurang
Pilihan bahan 1: Opsi utama GB-2GOREXT | Pengganti GB-2L + TS2E-GOR (usulan sistem)
Bahan | Kebutuhan | Jatah Stok | Stok Gudang Manukan | Status @table
Batal @muted | Buat Permintaan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Produk" | Combobox with server search: SKU and name of live FG items with a recipe. An FG with the status New Launching or Discontinue has a pill with this status | pick; lookup (ARC) | `…:write` | AC1, AC2, AC6 |
| "Jenis" | Radio group with a short text per type: "Semua bahan resep", "Tanpa minyak dan alkohol", "Hanya bahan yang Anda centang". A Rework also asks for the "Asal" (rework file) | pick | `…:write` | AC2, AC8, AC9, AC10 |
| "Jumlah" | Whole number with the unit of the FG | type | `…:write` | AC2, AC3, AC4 |
| "Tanggal Produksi" | Production date. Default today (WIB). The calendar disables past days | pick | `…:write` | AC2, AC5 |
| "Gudang Produksi" | The user's live STANDARD Warehouses. Filled in when there is only one | pick; lookup (ARC) | `…:write` | AC2, AC7 |
| "Catatan" | Optional text | type | `…:write` | AC12 |
| Section "Bahan" | Shows after the five required fields have a value | calculate → (ARC) after each change | `…:write` | AC8, AC9, AC15, AC16, AC62 |
| "Bisa dibuat sekarang: n dari m" | Pieces that the Jatah GP covers, and the quantity | – | `…:write` | AC23, AC62 |
| Mark "Bahan kurang" | Shows when one item is "Kurang" | – | `…:write` | AC22 |
| "Pilihan bahan n" (one per set) | Each option with its items; "Opsi utama" or "Pengganti"; the text "usulan sistem" at the proposal | pick → calculate (ARC) | `…:write` | AC17, AC18, AC19, AC20 |
| Reason of the proposal | "Opsi utama kurang: GB-2GOREXT 5 dari 1.000", or when none is covered "Tidak ada opsi yang cukup. Pengganti paling banyak: 1.868 dari 2.000". Without access to GM: the same text without the numbers | – | `…:write` | AC17, AC19, AC25 |
| Checkbox per line (Rework) | The line counts when it is ticked. No line is ticked at the start | tick → calculate (ARC) | `…:write` | AC10, AC11, AC57 |
| "Bahan" (column) | SKU and name | – | `…:write` | AC8 |
| "Kebutuhan" | Calculated need with the item unit. It is never a field | – | `…:write` | AC8, AC15, AC16 |
| "Jatah Stok" | The Jatah GP with the item unit | – | `…:write` | AC22, AC62 |
| "Stok {nama gudang}" | Tersedia at the marked Warehouse. The column is hidden for a user without access to that stock | – | `…:write` and the stock scope of GM | AC22, AC25 |
| "Status" | "Cukup", "Perlu dari {nama gudang}", "Kurang". An untracked item shows "Tidak dilacak stok" | – | `…:write` | AC21, AC22, AC24, AC58 |
| "Buat Permintaan" | All fields, the options, the ticked lines, and one idempotency key per open page | save → `POST` (ARC), then open the document | `…:write` | AC1, AC3, AC13 |
| "Batal" | – | back to the list; asks "Buang perubahan?" after a change | `…:write` | – |

The number of the document does not show before the save. A shortage never disables "Buat Permintaan" (BR23).

### Edit request `/production/request/$slug/edit`

Floorplan: object page in edit mode. It has the elements of the new page, with these differences:

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Title | "Ubah " and the number | – | `…:write` | AC36 |
| Return note | Alert with the reason, the name, and the time of the return, while the status is "Dikembalikan" | – | `…:write` | AC35, AC36 |
| "Pilihan bahan n" | The saved option stays after a change of another field when the maker chose it. The proposal text still changes | – | `…:write` | AC20 |
| "Simpan" | All fields and the version | save → `PUT` (ARC), then open the document. The status becomes "Menunggu Diterima" | `…:write` | AC36 |

An accepted or cancelled request has no edit page. The route shows "Permintaan ini tidak bisa diubah di sini" and a link to the document (AC37).

### Request document `/production/request/$slug`

Task: GP checks the materials and accepts. Later, the maker changes the plan. Floorplan: object page in display mode.

```wireframe
Kembali @muted | PP-202612-00001 | Diterima | Pindah Tanggal @muted | Ubah Jumlah @muted | Batalkan Permintaan @muted
Alert: Perubahan jumlah menunggu diterima, 300 menjadi 191 @muted
Produk | Jenis | Jumlah | Tanggal Produksi | Gudang Produksi | Menit | Catatan
Bahan | Bisa dibuat sekarang: 191 dari 300 | Bahan kurang
Bahan | Kebutuhan | Dipesan | Kekurangan | Stok Gudang Manukan | Status @table
Riwayat | waktu, pengguna, perubahan, alasan @table
Kembalikan @muted | Terima @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | Number, status pill, marks | `GET` detail (ARC) | `…:read` | AC1, AC13, AC26, AC45 |
| Key facts | FG SKU and name, type, quantity, date, GP name, planned minutes or "–", note | – | `…:read` | AC12, AC52 |
| Return note | Alert with the reason, the name, and the time, while the status is "Dikembalikan" | – | `…:read` | AC35 |
| Cancel reason | Reason, name, and time, while the status is "Dibatalkan" | – | `…:read` | AC44 |
| "Pilihan bahan n" | The used option as text: "Pengganti, usulan sistem" or "Opsi utama, dipilih {nama}", with the reason of the proposal | – | `…:read` | AC17, AC20, AC25 |
| Material table, before the acceptance | The columns of the new page | – | `…:read` | AC21, AC22, AC24, AC25, AC58 |
| Material table, after the acceptance | SKU, name, Kebutuhan, Dipesan (reserved), Kekurangan, stock at the marked Warehouse, status | – | `…:read` | AC21, AC26, AC28, AC31, AC33, AC34, AC41, AC47, AC60, AC61, AC64, AC65, AC68 |
| Material table, after a cancel or the finish of the production | SKU, name, and Kebutuhan. The used quantities stand in the result (P3) | – | `…:read` | AC76 |
| "Bisa dibuat sekarang: n dari m" | Pieces that the Jatah GP covers, and the quantity. Hidden after a cancel and after the finish of the production | – | `…:read` | AC23, AC47, AC76 |
| Text after a loss | "Sebagian stok dialihkan ke PP-202612-00002 (22 Des)." After an opname: "Stok berkurang setelah opname SO-202612-00001." After a return of oil: "Bibit dikembalikan ke Gudang Manukan (KB-202612-00001)." After a production that used more than it reserved (P3 BR22): the first text. Shows above the table while the request has a Kekurangan from that loss. The number of a request opens it. The other numbers are plain text | open → that request | `…:read` | AC47, AC59, AC67 |
| "Riwayat" | Each event with time, user, old and new value, and reason. A loss of stock names the item, the quantity, and the cause: the other request, the return, the opname, or the new date | – | `…:read` | AC47, AC56, AC59, AC66, AC67 |
| "Ubah" | – | open → the edit page | `…:write` | AC36 |
| "Terima" | Version, the lines that the acceptor saw, idempotency key | `ConfirmDialog` "Terima" → accept (ARC) | `…:accept`, not a creator or an editor of the request | AC26, AC29, AC32, AC46, AC59 |
| "Kembalikan" | Reason (required), version | `ConfirmDialog` → return (ARC) | `…:accept`, not a creator or an editor of the request | AC29, AC35 |
| Text in place of the pair | "Permintaan ini harus diterima orang lain." for an acceptor who created or changed the request | – | `…:accept` | AC29 |
| "Pindah Tanggal" | – | open → the side panel | `…:write` | AC37, AC38, AC63, AC66 |
| "Ubah Jumlah" | – | open → the side panel | `…:write` | AC37, AC39 |
| Alert "Perubahan jumlah" | Old and new quantity, reason, name, time, and "menunggu diterima" or "dikembalikan" with its reason | – | `…:read` | AC39, AC43 |
| "Terima Jumlah Baru", "Kembalikan Jumlah Baru" | Version, new quantity; a reason for the return. The acceptance shows the list of requests that lose stock, as "Terima" | `ConfirmDialog` → accept or return the quantity (ARC) | `…:accept`, not the creator of the request or of the new quantity | AC40, AC41, AC43, AC46 |
| "Tarik Perubahan" | – | `ConfirmDialog` → withdraw (ARC) | `…:write` | AC43 |
| "Batalkan Permintaan" | Reason (required), version | `ConfirmDialog` → cancel (ARC) | `…:write` | AC34, AC44, AC46 |

#### Actions per status

| Status | "Ubah" | "Terima", "Kembalikan" | "Pindah Tanggal" | "Ubah Jumlah" | "Terima Jumlah Baru", "Kembalikan Jumlah Baru" | "Tarik Perubahan" | "Batalkan Permintaan" |
|---|---|---|---|---|---|---|---|
| Menunggu Diterima | yes | yes | no | no | no | no | yes |
| Dikembalikan | yes | no | no | no | no | no | yes |
| Diterima, no open quantity | no | no | yes | yes | no | no | yes |
| Diterima, new quantity waits | no | no | yes | no | yes | yes | yes |
| Diterima, new quantity returned | no | no | yes | yes | no | yes | yes |
| Dibatalkan | no | no | no | no | no | no | no |

The start of production ends "Pindah Tanggal", "Ubah Jumlah", and "Batalkan Permintaan". The actions "Mulai Produksi" and "Ganti Bahan", and the actions of each later status, stand in the `ui.md` of P3 (`feature/production-result`, `docs/modules/production/result/ui.md`).

### Confirmation "Terima"

```wireframe
Terima PP-202612-00002?
DW110E-GOR-T, 300 pcs, 22 Des 2026. Stok dipesan untuk permintaan ini.
Stok permintaan lain berkurang:
PP-202612-00001 (23 Des) | SPRY-GMFK 50 pcs | DP-GGMFK 100 pcs @table
Batal @muted | Terima @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Facts | FG, quantity, date | – | `…:accept` | AC26 |
| List "Stok permintaan lain berkurang" | For each request that loses stock: number, date, item SKU, quantity with unit. It is hidden when no request loses stock | load → (ARC) when the dialog opens | `…:accept` | AC59, AC70 |
| Shortage line | "Bahan kurang: bisa dibuat 191 dari 300." Shows when the request has the mark | – | `…:accept` | AC26 |
| "Terima" | as in the document | accept (ARC) | `…:accept` | AC26, AC27, AC59 |

The list is a view of that moment. Stock can change before the save, and the history shows the final result.

### Side panel "Pindah Tanggal"

```wireframe
Pindah Tanggal
PP-202612-00002, sekarang 28 Des 2026 @muted
Tanggal Produksi Baru
Alasan
Stok permintaan lain berkurang: PP-202612-00001 (23 Des) SPRY-GMFK 50 pcs, DP-GGMFK 100 pcs
Batal @muted | Pindah Tanggal @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Tanggal Produksi Baru" | Today or later (WIB) | pick → load the effect (ARC) | `…:write` | AC5, AC38, AC45 |
| "Alasan" | Required text | type | `…:write` | AC37 |
| Effect | The list of the confirmation "Terima". It also says when this request loses stock: "Permintaan ini kehilangan …" For oil: "Permintaan ini melepas FO-GOR 11.550 ml. Minta lagi untuk 28 Des di Permintaan Bahan." | – | `…:write` | AC38, AC63, AC66 |
| "Pindah Tanggal" | New date, reason, version | save → (ARC). It takes effect at once | `…:write` | AC38, AC45, AC46 |

### Side panel "Ubah Jumlah"

```wireframe
Ubah Jumlah
PP-202612-00002, sekarang 300 pcs @muted
Jumlah Baru | Alasan
Jumlah baru berlaku setelah diterima Gudang Produksi.
Batal @muted | Ajukan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Jumlah Baru" | Whole number of 1 or more, not the quantity of today | type | `…:write` | AC4, AC39 |
| "Alasan" | Required text | type | `…:write` | AC37 |
| "Ajukan" | New quantity, reason, version | save → (ARC). It waits for an acceptance | `…:write` | AC39, AC41, AC43 |

### Side panel "Kapasitas per Hari"

```wireframe
Kapasitas per Hari
Menit rencana yang sanggup dikerjakan seluruh produksi dalam sehari. Isi 0 untuk hari libur. @muted
Senin | 800
Selasa | 800
Rabu | 800
Kamis | 800
Jumat | 800
Sabtu | 300
Minggu | 0
Batal @muted | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Seven numbers, "Senin" to "Minggu" | Whole number of 0 or more, in minutes | load, type | `…:write` | AC71, AC74, AC75 |
| "Simpan" | The seven numbers, version | save → (ARC). It takes effect at once, also for past weeks | `…:write` | AC74, AC75 |

### Side panel "Kapasitas Tanggal"

```wireframe
Kapasitas Tanggal
Jumat, 25 Des 2026. Kapasitas hari Jumat 800 menit @muted
Kapasitas khusus (menit) | Catatan
Hapus Kapasitas Khusus @muted | Batal @muted | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Head | The date of the day, and the number of its weekday | – | `…:write` | AC72 |
| "Kapasitas khusus (menit)" | Whole number of 0 or more. Empty at first | type | `…:write` | AC72, AC73, AC74 |
| "Catatan" | Optional text, for example "Lembur" or "Natal" | type | `…:write` | AC72, AC73 |
| "Simpan" | Date, number, note, version | save → (ARC) | `…:write` | AC72, AC73, AC74 |
| "Hapus Kapasitas Khusus" | Shows only when the date has one | confirm, then remove → (ARC) | `…:write` | AC72 |

### Size settings sheet (P0b, changed)

P0b names this sheet "Lebih Isi". It is on `feature/production-recipe-data` and has no code yet. This feature adds one column and proposes the name "Pengaturan per Ukuran".

```wireframe
Pengaturan per Ukuran
Ukuran | Lebih isi (ml) | Waktu per pcs (detik) | Resep
2 ml | 0 | 3,52 | 47
120 ml | 2 | 15,84 | 46
Batal @muted | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Waktu per pcs (detik)" | Seconds per piece, above 0, at most 2 decimals, or empty. Helper text: "Dipakai untuk menit di Jadwal Produksi." | save → (ARC, with P0b) | `production:recipe:write`; read only without it | AC53 |

## Permission matrix

A maker and an acceptor also hold the read key. A user who holds several keys gets the union. "own Warehouses" follows access-scope.

| Action | Request reader | Request maker | Request acceptor | Recipe editor |
|---|---|---|---|---|
| Open the list, "Jadwal", and a request | allow, own Warehouses | allow, own Warehouses | allow, own Warehouses | deny without the read key |
| See the stock quantity of GM | deny without the stock scope of GM | deny without the stock scope of GM | deny without the stock scope of GM | deny |
| See "Perlu Tindakan Saya" and its badge | allow (always empty) | allow, own returned and overdue requests | allow, requests that the user may accept | deny without the read key |
| Create a request | deny | allow, own Warehouses | deny | deny |
| Change a request before the acceptance | deny | allow, own Warehouses | deny | deny |
| Accept or return a request | deny | deny | allow, own Warehouses, not a request that the user created or changed | deny |
| Move the date; ask for a new quantity; withdraw it; cancel | deny | allow, own Warehouses | deny | deny |
| Accept or return a new quantity | deny | deny | allow, own Warehouses, not an own request or an own new quantity | deny |
| See the marks of a day and a Kapasitas khusus | allow | allow | allow | deny without the read key |
| Change the capacity of a weekday or of a date | deny | allow | deny | deny |
| Read the time per size | deny without `production:recipe:read` | deny without `production:recipe:read` | deny without `production:recipe:read` | allow |
| Change the time per size | deny | deny | deny | allow |

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | maxPages | staleTime | Decided |
|---|---|---|---|---|---|
| Tabs "Perlu Tindakan Saya" and "Semua" | paged | 25 | – | `ARC` | user 2026-12-23 (README Q10) |
| Tab "Jadwal" | one week at once, no pager | – | – | `ARC` | user 2026-12-23 (README Q10: one week) |

## List state in the URL (FD04)

| Key | Values | Default |
|---|---|---|
| `view` | `my_tasks`, `schedule`, or `leftover_mix` of P3 | empty (Semua) |
| `search` | text | empty |
| `status` | one of the 4 statuses, or of the 4 of P3 | empty (Semua) |
| `type` | one of the 3 types | empty (Semua) |
| `location` | slug of a Warehouse | empty (Semua) |
| `date_from`, `date_to` | date | empty |
| `shortage` | `true` | empty (Semua) |
| `page`, `take` | number | 1, 25 |
| `week` (Jadwal) | date of a Monday | the week of today (WIB) |

A change of the tab, of a filter, or of `take` goes back to page 1.

## Forms

| Form | Fields | Server errors mapped | Status |
|---|---|---|---|
| New request, Edit request | FG, type, quantity, date, GP, note, options, ticked lines | FG not allowed, date, GP → the field. No ticked line, two options of one set → above the table. Old version → `Alert` above the form | planned |
| Pindah Tanggal | date, reason | Date → the field. Old version → `Alert` in the panel | planned |
| Ubah Jumlah | quantity, reason | Quantity → the field. A second open quantity, old version → `Alert` in the panel | planned |
| Kembalikan, Kembalikan Jumlah Baru, Batalkan Permintaan | reason | Empty reason → the field. Old version → `Alert` in the dialog | planned |
| Size settings | time per size | Value → the row | planned |
| Kapasitas per Hari | seven numbers | Number → its weekday. Old version → `Alert` in the panel | planned |
| Kapasitas Tanggal | number, note | Number → the field. Old version → `Alert` in the panel | planned |

## Messages

| Situation | Channel | Indonesian text |
|---|---|---|
| Request created, changed, accepted, returned, cancelled | toast | "Permintaan dibuat", "Permintaan disimpan", "Permintaan diterima", "Permintaan dikembalikan", "Permintaan dibatalkan" |
| Date moved | toast | "Tanggal produksi dipindah" |
| New quantity asked, accepted, returned, withdrawn | toast | "Perubahan jumlah diajukan", "Jumlah baru diterima", "Perubahan jumlah dikembalikan", "Perubahan jumlah ditarik" |
| GM is not set | `Alert` (warning) above the table | "Gudang Utama RM belum diatur. Pemeriksaan hanya memakai stok Gudang Produksi." |
| Helper text of "Jatah Stok" | below the table title | "Stok di Gudang Produksi untuk permintaan ini. Tanggal produksi terdekat didahulukan. Di tanggal yang sama, rework paling akhir. Bibit dihitung hanya jika diminta untuk tanggal ini." |
| Lewat jadwal | `Alert` (warning) on the document | "Tanggal produksi sudah lewat. Stoknya bisa dipakai permintaan lain. Pindahkan tanggal atau batalkan permintaan." A request that still holds oil also shows: "Bibitnya harus kembali ke Gudang Manukan." |
| Kembalikan | `ConfirmDialog` with "Alasan" | "Kembalikan PP-202612-00001?" "Pembuat memperbaiki permintaan ini, lalu menyimpannya lagi." [Batal] [Kembalikan] |
| Terima Jumlah Baru | `ConfirmDialog` | "Ubah jumlah PP-202612-00001 dari 300 menjadi 191?" "Pesanan stok mengikuti jumlah baru." [Batal] [Terima Jumlah Baru] |
| Tarik Perubahan | `ConfirmDialog` | "Tarik perubahan jumlah menjadi 191?" "Jumlah tetap 300." [Batal] [Tarik Perubahan] |
| Batalkan Permintaan | `ConfirmDialog` with "Alasan" | "Batalkan PP-202612-00001?" "Stok yang dipesan dilepas. Permintaan yang dibatalkan tidak bisa dibuka lagi." [Kembali] [Batalkan Permintaan] |
| FG without a recipe | at "Produk" | "V2E-GOR belum punya resep." |
| FG with a line "tidak valid" | at "Produk" | "Resep V2E-GOR memuat bahan yang tidak valid: GB-2L. Perbaiki resep dulu." |
| Required field is empty | at the field | "Pilih produk.", "Pilih jenis.", "Isi jumlah.", "Pilih tanggal produksi.", "Pilih gudang produksi.", "Alasan wajib diisi." |
| Quantity | at the field | "Jumlah harus bilangan bulat, minimal 1." |
| Same quantity as today | at the field | "Jumlah baru sama dengan jumlah sekarang." |
| Past date | at the field | "Pilih tanggal hari ini atau setelahnya." |
| Rework without a tick | above the table | "Centang minimal satu bahan." |
| Two options of one set ticked | above the table | "Centang bahan dari satu opsi saja pada Pilihan bahan 1." |
| Recipe changed before the acceptance | `Alert` in the dialog | "Resep berubah sejak halaman ini dibuka. Periksa daftar bahan yang baru, lalu terima lagi." |
| Old version | `Alert` | "Permintaan berubah. Muat ulang, lalu periksa lagi." |
| Opname at GP | `Alert` in the dialog | "Gudang Produksi sedang opname (SO-202612-00001). Terima lagi setelah opname selesai." |
| Date moved during an opname | `Alert` in the panel, before the save | "Gudang Produksi sedang opname. Tanggal berubah sekarang. Stok dibagi ulang setelah opname selesai." |
| A second new quantity | `Alert` in the panel | "Permintaan ini sudah punya perubahan jumlah yang menunggu." |
| Time per size | at the row | "Waktu harus lebih dari 0.", "Maksimal 2 angka desimal." |
| Capacity saved, removed | toast | "Kapasitas disimpan", "Kapasitas khusus dihapus" |
| Capacity | at the field | "Isi bilangan bulat, minimal 0." |
| Old version of the capacity | `Alert` in the panel | "Kapasitas berubah. Muat ulang, lalu periksa lagi." |
| Hapus Kapasitas Khusus | `ConfirmDialog` | "Hapus kapasitas khusus 26 Des 2026?" "Hari ini kembali memakai kapasitas hari Sabtu, 300 menit." [Batal] [Hapus Kapasitas Khusus] |
| Lost answer of a save | `Alert` (warning), DS-M07 | "Status penyimpanan belum pasti", with "Kirim Ulang" and "Periksa Data" |

## States

| Screen | Empty | Loading | Error |
|---|---|---|---|
| List, no request | "Belum ada permintaan produksi", with "Buat Permintaan" for a maker | table skeleton | "Permintaan produksi tidak dapat dimuat", with "Muat Ulang" |
| Tab "Perlu Tindakan Saya", empty | "Tidak ada permintaan yang menunggu tindakan Anda." | – | – |
| List, no result | "Permintaan tidak ditemukan. Ubah pencarian atau filter." | – | – |
| "Jadwal", a week without a request | the seven days, each with "Tidak ada permintaan" | skeleton per day | "Jadwal tidak dapat dimuat", with "Muat Ulang" |
| Document, edit page | – | page skeleton | "Permintaan tidak dapat dimuat", with "Muat Ulang". A request out of scope: "Permintaan tidak ditemukan" |
| Section "Bahan" of the new page | "Isi produk, jenis, jumlah, tanggal, dan gudang untuk melihat bahan." | the old numbers stay, muted, with "Menghitung..." | "Bahan tidak dapat dihitung", with "Coba Lagi". The save stays possible, because the server calculates again |
| List of losing requests (Terima, Terima Jumlah Baru, Pindah Tanggal) | hidden | "Memeriksa stok permintaan lain..." The confirm button waits for the answer | "Dampak stok tidak dapat diperiksa", with "Coba Lagi". The confirm button stays disabled |
