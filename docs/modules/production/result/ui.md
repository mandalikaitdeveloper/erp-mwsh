# Production — production result and receipt at Gudang FG — UI

Design rules: `docs/DESIGN.md`. Rules and criteria: [README.md](README.md).
Feature code (proposed): `apps/web/src/features/production/result/`.
Routes (proposed): `apps/web/src/app/(application)/production/result/` and `apps/web/src/app/(application)/production/request/$slug/result`.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-production-result.md`.

Status of every item in this file: planned. This file holds the requirements of `SA`. `ARC` adds the endpoints; "(ARC)" marks each one.
In this file, "request" is a Permintaan Produksi, "result" is a Hasil Produksi, and "BA" is a BA Ganti Bahan.
The examples use the fixture of the README. Each UI text shows the real name of the Warehouse. The code holds no name.
The request page and its list belong to P1 (`feature/production-request`, `docs/modules/production/request/ui.md`). This file adds elements to them.

## Screen flow

The staff of GP, who record, and the approver of a BA:

```mermaid
flowchart LR
  list["Permintaan Produksi: Perlu Tindakan Saya, Semua (P1)"] -->|"row"| doc["Request page (P1)"]
  doc -->|"Mulai Produksi, after a confirmation"| form["Result form"]
  doc -->|"Isi Hasil"| form
  form -->|"Simpan"| form
  form -->|"Selesai Produksi, after a confirmation"| doc
  form -->|"Urungkan Mulai Produksi"| doc
  doc -->|"Buka Lagi, after a confirmation"| form
  doc -->|"Ganti Bahan"| panel{{"Side panel"}}
  panel --> doc
  doc -->|"Setujui, Tolak"| dlg{{"Confirmation"}}
  dlg --> doc
```

The staff of Gudang FG, who receive:

```mermaid
flowchart LR
  menu["Sidebar: Terima Hasil Produksi"] --> list["Receive list: Perlu Tindakan Saya, Semua"]
  list -->|"row"| receive["Receive form"]
  receive -->|"Terima Hasil"| list
  receive -->|"Laporkan Hitungan Beda, after a confirmation"| list
```

Entry per role:
- The recorder, the approver of a BA, and the reader at GP enter at the sidebar item "Permintaan Produksi" of P1.
- The receiver and the reader at Gudang FG enter at the new sidebar item "Terima Hasil Produksi".

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/production/request` (P1, changed) | Four more statuses, and more rows in the first tab | `production:request:read` | none new | planned |
| `/production/request/$slug` (P1, changed) | The start, the result, and the BAs of the request | `production:request:read`; the result also needs `production:result:read` | by status, see "Actions per status" | planned |
| `/production/request/$slug/result` | Result form | `production:result:read` and `…:write` | Simpan, Selesai Produksi, Urungkan Mulai Produksi (`…:write`) | planned |
| `/production/result` | Receive list, with the tabs "Perlu Tindakan Saya" and "Semua" | `production:result:read` | none | planned |
| `/production/result/$slug` | Receive form, and the received output after it | `production:result:read` | Terima Hasil, Laporkan Hitungan Beda (`…:receive`) | planned |
| `/production/material-request/new` (P2) | The proposal uses the new Kebutuhan of BR35. No new element | existing (P2) | none | no change |

In this file, `…` stands for `production:result`.

## Screen design decisions (frontend-design, 2026-12-24)

| Screen | Decision | Rules |
|---|---|---|
| Place of the result | A part of the request page, not a document of its own. One request has one result, and the user already looks for the request number | README BR1; **SA choice, user can change it** |
| Receive list | Its own list and page. The receiver has no access to GP, so the request page with its materials is not for this user | README AB7 |
| Menu of the receive list | In the group "Gudang", after "Transfer Stok", because the staff of a Warehouse works there today | **SA choice, user can change it** |
| Start | A confirmation, because the start locks the date, the quantity, and the cancel. It opens the result form | DS-M03; README BR2, BR4 |
| Result form | Object page in edit mode, not a side panel, because it has 7 to 38 lines | DS-F04, B02, O05; workbook |
| Order of the fields | Output, cartons, oil, then packaging. The team first counts the output, and each Terpakai follows from it | README BR10 |
| Rejects | Two number fields per line. An empty field counts as 0, so the user types only the lines with a reject | README BR9 |
| Terpakai | Text, not a field. "Ubah" opens a field and a required reason. In a Rework, it is a field at once, without a reason | README BR11, BR30 |
| Oil field | A text field that accepts `18.000` or `45*400`. The result stands below it. It starts empty | README BR14, BR46, BR47 |
| Finish | One confirmation with all effects: output below the quantity, output 0, and the requests that lose stock. There is never a second dialog | DS-M03; README BR22, BR24, BR31 |
| Primary action | "Selesai Produksi" is the primary action of the form. "Simpan" is an outline button beside it | DS-B01, B02 |
| Count at Gudang FG | The field starts empty and is required. The page shows the output beside it, as the receipt of P2 does. A filled field could be saved without a count | **SA choice, user can change it**; README BR25 |
| Different count | The page changes its primary action from "Terima Hasil" to "Laporkan Hitungan Beda" when the count differs. So the receiver never meets a refused button | README BR26 |
| Ganti Bahan | A side panel with five fields | DS-F04; README BR32 |
| Own output, own BA | The action is hidden for the user who typed the result or asked for the BA. One muted line gives the reason | DS-O03; README BR27, BR33 |
| Labels | "Urungkan Mulai Produksi" undoes a start. "Laporkan Hitungan Beda" gives an output back. "Buka Lagi" reopens a result. P1 and P2 already use "Kembalikan" and "Batalkan Permintaan" for other actions | DS-W; ux-writing.md |
| Carton item | No screen. The setting has a first value, and `ARC` decides its place | README BR18, For `ARC` |
| Status pill | "Sedang Diproduksi" `info`, "Menunggu Gudang FG" `warning`, "Hitungan Beda" `destructive`, "Selesai" `success`. A BA: "Menunggu Persetujuan" `warning`, "Disetujui" `success`, "Ditolak" `destructive`, "Dibatalkan" neutral. The text always shows | DS-C08; P1 `ui.md` |

User decisions: the list mode and the first tab (Q12), the entry of the oil (Q5, Q17), and the start with its own button (Q14).
OQ2 of the README decides if the result form gets a phone layout first. Until then, it follows the responsive rules of `docs/DESIGN.md`.

## Elements

The heading of each section is the name in the column "Screen" of the README criteria.

### Request list (P1)

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tab "Perlu Tindakan Saya (n)", more rows | For a recorder: a started request with a date before today, and each "Hitungan Beda". For an approver: each request with a BA that waits and that another user asked for | `GET` list (ARC) | `…:write`, `…:approve-replacement` | AC46 |
| Marks below the status | "BA menunggu persetujuan". On "Hitungan Beda": "Dihitung 370 dari 373" | – | `…:read` | AC27, AC46 |
| Filter "Status" | The 4 statuses of P1, "Sedang Diproduksi", "Menunggu Gudang FG", "Hitungan Beda", "Selesai" | filter → `GET` list (ARC) | `production:request:read` | AC1, AC26 |

### Request (P1)

Task: the staff of GP starts a request, sees what it made, and corrects it. Floorplan: object page in display mode, as in P1.

```wireframe
Kembali @muted | PP-202612-00001 | Menunggu Gudang FG | Buka Lagi @muted
PP120E-NO1 | Produksi biasa | 400 pcs | 22 Des 2026 | Gudang Produksi
Hasil Produksi | 373 dari 400 pcs | 11 kardus | Selesai 22 Des 2026, 15.40, oleh R1
Barang | Standar | Rusak Vendor | Rusak Produksi | Terpakai | Selisih @table
SPRY-G120 | 373 pcs | 0 | 20 | 393 pcs | 20 pcs
FO-NO1 | 18.202,4 ml | – | – | 18.000 ml | −202,4 ml
BA Ganti Bahan
Nomor | Diganti | Pengganti | Jumlah | Alasan | Status | Aksi @table
Riwayat | waktu, pengguna, perubahan, alasan @table
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Mulai Produksi" | Version, idempotency key | `ConfirmDialog` → start (ARC), then open the result form | `…:write` | AC1, AC2, AC4, AC5 |
| "Isi Hasil" | – | open → the result form | `…:write` | AC1 |
| "Pindah Tanggal", "Ubah Jumlah", "Batalkan Permintaan" (P1) | Hidden from the start on. They show again after "Urungkan Mulai Produksi" | – | `production:request:write` | AC3, AC7 |
| "Terima Jumlah Baru", "Terima", "Pindah Tanggal" (P1) | Their list "Stok permintaan lain berkurang" never names a started request | – | P1 | AC6 |
| Alert "Hitungan Beda" | The output, the counted number, the name of the receiver, and the time | – | `…:read` | AC27 |
| "Buka Lagi" | Reason (required), version, idempotency key | `ConfirmDialog` → reopen (ARC), then open the result form | `…:write` | AC29, AC30, AC41 |
| "Buat Permintaan untuk Sisanya" | Shows with "Selesai" and an output below the quantity | open → the new request of P1, filled with FG, Jenis, GP, and the missing quantity | `production:request:write` | AC33 |
| Text after "Selesai" | "Hasil ini tidak bisa diubah lagi. Koreksi lewat berita acara." | – | `…:read` | AC30 |

#### Result

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Head | Output and quantity, cartons, time and name of the finish. After the receipt also the count, the time, and the name of the receiver | `GET` result (ARC) | `…:read` | AC19, AC20, AC26 |
| Table | Per item: Standar, Rusak vendor, Rusak produksi, Terpakai, Selisih, note, and the reason of a changed Terpakai. A Bahan pengganti has a line of its own | – | `…:read`, with access to GP | AC9, AC10, AC43 |
| Text below an oil with a Selisih | "Racikan juga bisa dipakai untuk Sisa racik, jadi selisih bibit bukan selalu kesalahan." | – | `…:read` | AC43 |
| Text after a loss (P1) | The text of P1, when an overrun of another request took stock | open → that request | `production:request:read` | AC24, AC52 |
| "Riwayat" | Each start, undo, save, finish, give-back, reopening, receipt, and BA, with user, time, old and new values, and reason | – | `…:read` | AC7, AC29, AC48 |

There is no "Cetak Surat Jalan" on this page or on the receive form (AC47).

#### BA Ganti Bahan

The section shows when the request has a BA.

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table | Number, replaced items, new items, number of pieces, reason, photo or "—", asked by, status, and the name and reason of the decision | – | `…:read` | AC34, AC35 |
| "Setujui" | Version | `ConfirmDialog` → approve (ARC) | `…:approve-replacement`, not the user who asked | AC35, AC36, AC39 |
| "Tolak" | Reason (required), version | `ConfirmDialog` → refuse (ARC) | `…:approve-replacement`, not the user who asked | AC35 |
| "Batalkan BA" | Version. Shows while the BA waits | `ConfirmDialog` → cancel (ARC) | `…:write` | AC36 |
| Text in place of the pair | "BA ini harus disetujui orang lain." | – | `…:approve-replacement` | AC35 |

#### Actions per status

| Status | "Mulai Produksi" | "Isi Hasil" | "Ganti Bahan" | "Setujui", "Tolak", "Batalkan BA" | "Buka Lagi" | "Buat Permintaan untuk Sisanya" | "Pindah Tanggal", "Ubah Jumlah", "Batalkan Permintaan" (P1) |
|---|---|---|---|---|---|---|---|
| Menunggu Diterima, Dikembalikan, Dibatalkan | no | no | no | no | no | no | as in P1 |
| Diterima | yes | no | yes | yes, while a BA waits | no | no | as in P1 |
| Sedang Diproduksi | no | yes | yes | yes, while a BA waits | no | no | no |
| Menunggu Gudang FG | no | no | no | no | yes | no | no |
| Hitungan Beda | no | no | no | no | yes | no | no |
| Selesai | no | no | no | no | no | yes, with an output below the quantity | no |

A finish needs that no BA waits (BR19), so a BA never waits after it.
The primary action is "Mulai Produksi", "Isi Hasil", or, with "Hitungan Beda", "Buka Lagi". Each other action is an outline button.

### Result form

Route `/production/request/$slug/result`. Task: the staff of GP records one request, in one or more steps, at most 18 requests a day. Floorplan: object page in edit mode.

```wireframe
Kembali ke PP-202612-00001 @muted | Hasil Produksi: PP-202612-00001 | Sedang Diproduksi | Urungkan Mulai Produksi @muted
PP120E-NO1 | Produksi biasa | Rencana 400 pcs | 22 Des 2026 | Gudang Produksi
Hasil (pcs): 373 | Jumlah Kardus: 11
Bibit
Barang | Terpakai | Kebutuhan Resep | Setara Racikan | Bibit Hari Ini @table
FO-NO1 | 45*400 → 18.000 ml | 19.520 ml | 45 liter | Diterima 23.000, dikembalikan 0, sisa 5.000 ml
Bahan Lain
Barang | Rusak Vendor | Rusak Produksi | Terpakai | Catatan @table
SPRY-G120 | 0 | 20 | 393 pcs, Ubah | nozzle lepas
MBC-120DB | 2 | 0 | 375 pcs, Ubah |
Ganti Bahan @muted | Simpan @muted | Selesai Produksi @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Hasil (pcs)" | Whole number from 0 to the quantity. Starts empty | type → calculate each Terpakai | `…:write` | AC1, AC8, AC9 |
| "Jumlah Kardus" | Whole number of 0 or more. Starts empty | type | `…:write` | AC17, AC54 |
| Oil: "Terpakai" | Field for ml, or a calculation with `+` and `*`. The result stands below it. Starts empty. Hidden in a Sisa racik | type | `…:write` | AC12, AC13, AC50, AC53 |
| Oil: "Kebutuhan Resep", "Setara Racikan" | The Kebutuhan in ml. The litres of mix, empty before an entry | – | `…:write` | AC51 |
| Oil: "Bibit Hari Ini" | Received, returned, used in other results, used here, and the rest. A rest below 0 is marked | – | `…:write` | AC14, AC15, AC53 |
| "Rusak Vendor", "Rusak Produksi" | Number per line. Empty counts as 0 | type → calculate the Terpakai | `…:write` | AC1, AC9 |
| "Terpakai" | The calculated number with its unit | – | `…:write` | AC9, AC37 |
| "Ubah" at Terpakai | A field and "Alasan" (required). "Pakai Hitungan Sistem" goes back to the calculated number | type | `…:write` | AC10 |
| "Terpakai" in a Rework | A field that starts empty, without a reason | type | `…:write` | AC31 |
| "Tambah Bahan" in a Rework | Combobox with the lines of the recipe that the request does not have | pick → new line | `…:write` | AC31 |
| "Pcs dengan {SKU pengganti}" | Below the replaced line, for each approved BA: a field with "maksimal 109 pcs". Starts empty | type → calculate both lines | `…:write` | AC37 |
| "Catatan" | Optional text per line | type | `…:write` | AC9 |
| "Ganti Bahan" | – | open → the side panel | `…:write` | AC34 |
| "Simpan" | All entries and the version. Empty fields are allowed | save → `PUT` (ARC). The page stays open | `…:write` | AC1, AC14, AC41 |
| "Selesai Produksi" | All entries of the page, the version, and an idempotency key | `ConfirmDialog` → finish (ARC), then open the request | `…:write` | AC17, AC18, AC19, AC20, AC21, AC22, AC23, AC38, AC41, AC42 |
| "Urungkan Mulai Produksi" | Reason (required), version | `ConfirmDialog` → undo (ARC), then open the request | `…:write` | AC7 |

An item with "Tidak dilacak stok" has no line (AC16). The form has no field for a rejected finished product (AC11).
In each number field, a point separates thousands and a comma separates decimals (BR7). So `1.000` is 1,000.
After a refused finish, the entries stay, and each short item shows its message at its line (AC21).
Leaving the page with an unsaved entry asks "Buang perubahan?".

#### Confirmation "Selesai Produksi"

```wireframe
Selesaikan produksi PP-202612-00001?
PP120E-NO1, hasil 373 dari 400 pcs, 11 kardus. Stok Gudang Produksi langsung berkurang.
Hasil kurang 27 pcs dari rencana. Permintaan ini tidak menunggu sisanya.
Stok permintaan lain berkurang:
PP-202612-00002 (23 Des) | SPRY-G120 3 pcs @table
Batal @muted | Selesai Produksi @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Facts | FG, output, quantity, cartons | – | `…:write` | AC19 |
| Line "Hasil kurang …" | Shows when the output is below the quantity | – | `…:write` | AC33 |
| Line for the output 0 | "Hasil 0 pcs. Setelah ini hasil tidak bisa dibuka lagi." Shows in place of the line above | – | `…:write` | AC25 |
| List "Stok permintaan lain berkurang" | For each request that loses stock: number, date, item, quantity. Hidden when none does | load → (ARC) when the dialog opens | `…:write` | AC24, AC52 |
| "Selesai Produksi" | as in the form | finish (ARC) | `…:write` | AC19, AC24, AC25, AC52 |

The list is a view of that moment. The history shows the final result.
The dialogs "Buka Lagi" and "Setujui" show the same list when another request loses stock (AC29, AC39).

### Replacement form

Side panel "Ganti Bahan". Task: the staff of GP asks for another material when one is short or bad.

```wireframe
Ganti Bahan
PP-202612-00003, DW110E-GOR-T 300 pcs @muted
Bahan yang Diganti: DP-GGMFK
Bahan Pengganti: DP-UJI
Untuk Berapa Pcs: 109
Alasan
Foto (opsional)
Penggantian berlaku setelah disetujui orang lain.
Batal @muted | Ajukan BA @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Bahan yang Diganti" | The lines of the request, without oil, alcohol, and items with "Tidak dilacak stok". The lines of one option stand as one choice | pick | `…:write` | AC34, AC39, AC40 |
| "Bahan Pengganti" | For a set: first the other options of the recipe, each with all its items. Then a server search on SKU and name for one item | pick | `…:write` | AC34, AC39, AC40 |
| "Untuk Berapa Pcs" | Whole number from 1 to the pieces that no other BA covers. Helper text: "Paling banyak {n} pcs." | type | `…:write` | AC34, AC39 |
| "Alasan" | Required text | type | `…:write` | AC34 |
| "Foto (opsional)" | Files by the rules of the shared upload | pick | `…:write` | AC34 |
| "Ajukan BA" | The fields, the version, and an idempotency key | save → `POST` (ARC). The panel closes, and the request shows the BA | `…:write` | AC34, AC39 |

A set with an option of several items has no single replaced line for a free item. The user then picks one line of that option.

### Receive list

Route `/production/result`. Task: the staff of Gudang FG finds the outputs to count, several times a day. Floorplan: list report.

```wireframe
Sidebar @sidebar | Terima Hasil Produksi (1)
Perlu Tindakan Saya (1) | Semua (30)
Cari nomor, SKU, atau nama produk | Status: Semua | Tanggal Produksi
Hasil produksi (30) | Muat Ulang @muted | Kolom @muted
Nomor | Produk | Hasil | Kardus | Tanggal Produksi | Selesai Pada | Dari | Status @table
< 1 2 > @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Sidebar item "Terima Hasil Produksi" | Badge with the count of the first tab. No badge at 0, while it loads, or after a failure | open → the first tab when the count is above 0, otherwise "Semua"; `GET` count (ARC) | `…:read` | AC45 |
| Tab "Perlu Tindakan Saya (n)" | The outputs with "Menunggu Gudang FG" that this user can receive. Not the ones that this user typed | `GET` list (ARC) | `…:read` | AC28, AC45 |
| Tab "Semua (n)" | "Menunggu Gudang FG", "Hitungan Beda", and "Selesai" with an output above 0 | `GET` list (ARC) | `…:read` | AC25, AC44 |
| Table row | Number of the request (first, bold), FG SKU and name, output, cartons, production date, time of the finish, GP name, status pill | open → the receive form | `…:read` | AC44, AC45 |
| Search | Number, FG SKU, FG name | filter → `GET` list (ARC) | `…:read` | AC44 |
| "Status", "Tanggal Produksi" | The 3 statuses; first and last date | filter → `GET` list (ARC) | `…:read` | AC44 |
| Pager | page, page size, total | change page → `GET` list (ARC) | `…:read` | AC44 |

Default order: "Perlu Tindakan Saya" starts with the oldest finish. "Semua" starts with the latest finish.
The list has no column with a material, and no link to the request page (AB7).

### Receive form

Route `/production/result/$slug`. Task: the staff of Gudang FG counts one output and enters the count. Floorplan: object page in edit mode, and in display mode after the receipt.

```wireframe
Kembali ke Terima Hasil Produksi @muted | PP-202612-00001 | Menunggu Gudang FG
PP120E-NO1 | 22 Des 2026 | Gudang Produksi → Gudang FG | 11 kardus
Hitung barangnya dulu, lalu isi jumlahnya. @muted
Hasil dari Gudang Produksi: 373 pcs
Jumlah Dihitung (pcs)
Terima Hasil @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Facts | FG, production date, both Warehouses, output, cartons, time of the finish | `GET` output (ARC). The answer has no material and no reject | `…:read` | AC26 |
| "Jumlah Dihitung (pcs)" | Whole number of 0 or more. It starts empty and is required | type | `…:receive`, not a user who typed the result | AC26, AC27, AC28 |
| "Terima Hasil" | The count, the version, and an idempotency key. Shows while the field is empty or equal to the output | save → receive (ARC). The stock of Gudang FG rises at once | same | AC26, AC32, AC41 |
| "Laporkan Hitungan Beda" | The count and the version. Takes the place of "Terima Hasil" when the count differs | `ConfirmDialog` → give back (ARC) | same | AC27, AC41 |
| Text in place of the actions | "Hasil ini harus diterima orang lain, karena Anda ikut mengisinya." | – | `…:receive` | AC28 |
| After the receipt | The count, the name, and the time. No action | – | `…:read` | AC26, AC30 |

## Permission matrix

The recorder and the approver also hold `production:request:read`, because they work on the request page. Each actor holds `…:read`. A user who holds several keys gets the union. "own" means that the named Warehouse is in the scope of the user.

| Action | Reader | Recorder | Replacement approver | Receiver | Admin Produksi |
|---|---|---|---|---|---|
| See the result and the BAs on the request page | allow, own GP | allow, own GP | allow, own GP | deny without access to GP | allow, own GP |
| Start, save, finish, undo, reopen a result | deny | allow, own GP | deny | deny | deny |
| Ask for a BA, cancel a BA that waits | deny | allow, own GP | deny | deny | deny |
| Approve or refuse a BA | deny | deny | allow, own GP, not the user who asked | deny | deny |
| Open the receive list and the receive form | allow, own Gudang FG | deny without access to Gudang FG | deny without access to Gudang FG | allow, own Gudang FG | deny without access to Gudang FG |
| Receive an output, report a different count | deny | deny | deny | allow, own Gudang FG, not a user who typed the result | deny |
| Create a request for the rest | deny | deny | deny | deny | allow, own GP |

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | maxPages | staleTime | Decided |
|---|---|---|---|---|---|
| Receive list, both tabs | paged | 25 | – | `ARC` | user 2026-12-24 (README Q12) |

## List state in the URL (FD04)

| Key | Values | Default |
|---|---|---|
| `view` | `my_tasks` | empty (Semua) |
| `search` | text | empty |
| `status` | one of the 3 statuses | empty (Semua) |
| `date_from`, `date_to` | date | empty |
| `page`, `take` | number | 1, 25 |

A change of the tab, of a filter, or of `take` goes back to page 1.

## Forms

| Form | Fields | Server errors mapped | Status |
|---|---|---|---|
| Result form | output, cartons, use per oil, rejects per line, changed use with its reason, pieces per BA, notes | Value → the field. Short stock → each line. A BA that waits, no "Gudang Utama FG", old version, opname → `Alert` above the form | planned |
| Ganti Bahan | replaced line or set, new item or option, pieces, reason, photo | Value → the field. Old version → `Alert` in the panel | planned |
| Receive form | count | Value → the field. Own result, no source goods of a Rework, old version, opname → `Alert` above the form | planned |
| Urungkan Mulai Produksi, Buka Lagi, Tolak | reason | Empty reason → the field. Old version, opname → `Alert` in the dialog | planned |

## Messages

| Situation | Channel | Indonesian text |
|---|---|---|
| Production started, start undone | toast | "Produksi dimulai", "Mulai produksi diurungkan" |
| Result saved, finished, reopened | toast | "Hasil disimpan", "Produksi selesai. Menunggu Gudang FG.", "Hasil dibuka lagi" |
| Output received, different count | toast | "Hasil diterima", "Hitungan beda dilaporkan" |
| BA asked, approved, refused, cancelled | toast | "BA ganti bahan diajukan", "BA disetujui", "BA ditolak", "BA dibatalkan" |
| Mulai Produksi | `ConfirmDialog` | "Mulai produksi PP-202612-00001?" "Setelah ini, tanggal dan jumlah tidak bisa diubah, dan permintaan tidak bisa dibatalkan." [Batal] [Mulai Produksi] |
| Mulai Produksi with an open new quantity | one more line in the dialog | "Perubahan jumlah menjadi 450 berakhir. Jumlah tetap 400." |
| Mulai Produksi with a shortage | one more line in the dialog | "Bahan masih kurang. Bisa dibuat sekarang {n} dari {m}." |
| Urungkan Mulai Produksi | `ConfirmDialog` with "Alasan" | "Urungkan mulai produksi PP-202612-00001?" "Isian hasil dikosongkan. Stok yang sudah dipesan bisa dipakai lagi untuk permintaan lain." When stock moves at once: "Permintaan ini kehilangan SPRY-G120 20 pcs." [Batal] [Urungkan Mulai Produksi] |
| Buka Lagi | `ConfirmDialog` with "Alasan" | "Buka lagi hasil PP-202612-00001?" "Semua bahan dan kardus kembali ke stok Gudang Produksi sampai produksi diselesaikan lagi." The list of requests that lose stock follows. [Batal] [Buka Lagi] |
| Laporkan Hitungan Beda | `ConfirmDialog` | "Laporkan hitungan beda?" "Gudang Produksi mencatat 373 pcs, Anda menghitung 370 pcs. Gudang Produksi memeriksa dan memperbaikinya." [Batal] [Laporkan Hitungan Beda] |
| Setujui | `ConfirmDialog` | "Setujui BA-PRD-GB-26-12-001?" "DP-GGMFK diganti DP-UJI untuk 109 pcs." The list of requests that lose stock follows. [Batal] [Setujui] |
| Tolak | `ConfirmDialog` with "Alasan" | "Tolak BA-PRD-GB-26-12-001?" "Bahan tidak diganti." [Batal] [Tolak] |
| Batalkan BA | `ConfirmDialog` | "Batalkan BA-PRD-GB-26-12-001?" "Bahan tidak diganti." [Kembali] [Batalkan BA] |
| Hasil | at the field | "Isi hasil produksi.", "Isi bilangan bulat dari 0 sampai 400." |
| Jumlah Kardus | at the field | "Isi jumlah kardus. Isi 0 jika tidak ada.", "Isi bilangan bulat, minimal 0." |
| Oil | at the field | "Isi pemakaian bibit.", "Isi angka lebih dari 0, atau hitungan seperti 8*400.", "Maksimal 2 angka di belakang koma." |
| Rejects | at the field | "Isi 0 atau lebih." |
| Terpakai in a Rework | at the field | "Isi jumlah terpakai. Isi 0 jika tidak dipakai." |
| Changed Terpakai | at the field | "Minimal 20 pcs, sesuai jumlah rusak.", "Alasan wajib diisi." |
| Pieces of a Bahan pengganti | at the field | "Isi jumlah pcs. Isi 0 jika tidak dipakai.", "Isi 0 sampai 109 pcs." |
| Short stock at the finish | at the line, and `Alert` above the form | At the line: "Terpakai 423, stok yang bisa dipakai 420, kurang 3 pcs." Above: "Stok Gudang Produksi kurang. Minta Tambahan di Permintaan Bahan, atau perbaiki stok lewat berita acara." |
| Short oil | at the line | "Terpakai 23.500 ml, bibit hari ini 23.000 ml, kurang 500 ml." |
| Short cartons | at the field | "Stok BUK-P 100, kurang 1." |
| A BA waits | `Alert` above the form | "BA-PRD-GB-26-12-001 masih menunggu persetujuan. Produksi bisa diselesaikan setelah BA diputuskan." |
| No "Gudang Utama FG" | `Alert` above the form | "Gudang Utama FG belum diatur. Atur tandanya di Detail Gudang." |
| Ganti Bahan | at the field | "Pilih bahan yang diganti.", "Pilih bahan pengganti.", "Isi 1 sampai 300 pcs.", "Alasan wajib diisi." |
| An oil or an item without a stock record | at "Bahan Pengganti" | "Bibit, alkohol, dan barang yang tidak dilacak stok tidak bisa jadi pengganti." |
| Jumlah Dihitung | at the field | "Isi jumlah yang dihitung.", "Isi bilangan bulat, minimal 0." |
| Rework without its source goods | `Alert` above the receive form | "Barang asal rework ini belum dicatat, jadi hasilnya belum bisa diterima." |
| Opname at GP | `Alert` above the form | "Gudang Produksi sedang opname (SO-202612-00001). Isian tetap bisa disimpan. Selesaikan produksi setelah opname." |
| Opname at Gudang FG | `Alert` above the receive form | "Gudang FG sedang opname (SO-202612-00001). Terima hasil setelah opname selesai." |
| Old version | `Alert` | "Hasil produksi berubah. Muat ulang, lalu periksa lagi." |
| Lost answer of a save | `Alert` (warning), DS-M07 | "Status penyimpanan belum pasti", with "Kirim Ulang" and "Periksa Data" |

## States

| Screen | Empty | Loading | Error |
|---|---|---|---|
| Receive list, no result | "Belum ada hasil produksi." | table skeleton | "Hasil produksi tidak dapat dimuat", with "Muat Ulang" |
| Tab "Perlu Tindakan Saya", empty | "Tidak ada hasil produksi yang menunggu Anda.", with "Lihat Semua" | – | – |
| Receive list, no match | "Hasil produksi tidak ditemukan. Ubah pencarian atau filter." | – | – |
| Result form, receive form | – | page skeleton | "Hasil produksi tidak dapat dimuat", with "Muat Ulang". Out of scope: "Hasil produksi tidak ditemukan" |
| Result form after the finish | "Hasil ini sudah selesai.", with a link to the request | – | – |
| Part "Bibit Hari Ini" | "Belum ada bibit yang diterima untuk hari ini." | skeleton of one row | "Sisa bibit tidak dapat dimuat", with "Coba Lagi". The save stays possible |
| List of requests that lose stock (confirmation) | hidden | "Memeriksa stok permintaan lain..." The confirm button waits for the answer | "Dampak stok tidak dapat diperiksa", with "Coba Lagi". The confirm button stays disabled |

A route without its permission shows the no-permission page of the app.
