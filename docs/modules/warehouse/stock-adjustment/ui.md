# Warehouse — stock adjustment with a Berita Acara — UI

Design rules: `docs/DESIGN.md`. Rules and criteria: [README.md](README.md).
Feature code (proposed): `apps/web/src/features/warehouse/stock/adjustment/`.
Routes (proposed): `apps/web/src/app/(application)/warehouse/stock/adjustment/`.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-warehouse-stock-adjustment.md`.

Status of every item in this file: planned. This file holds the requirements of `SA`. `ARC` adds the endpoints; "(ARC)" marks each one.
In this file, "BA" is a BA Penyesuaian Stok.

## Screen flow

```mermaid
flowchart LR
  menu["Sidebar: BA Penyesuaian Stok"] --> list["List of BAs"]
  list -->|"Buat BA"| new["New BA page"]
  new -->|"Buat BA (save)"| doc["BA document"]
  list -->|"row"| doc
  doc -->|"Ubah"| edit["Edit BA page"]
  edit -->|"Simpan"| doc
  doc -->|"Setujui, Kembalikan, Batalkan BA"| dlg{{"Confirmation"}}
  dlg --> doc
  doc -->|"Buat BA Pembalik"| rev{{"Side panel"}}
  rev -->|"new waiting BA"| doc
  doc -->|"Cetak"| prn["A4 print"]
  stock["Stok FG, Stok RM"] -->|"Dokumen"| list
  bell["Bell of Purchasing"] -->|"BA number"| doc
```

Entry per role:
- The BA reader, the BA maker, and the BA approver enter at the sidebar item. It stands in the group "Gudang", after "Stock Opname". The menu "Dokumen" of Stok FG and Stok RM is a second entry.
- Purchasing enters at the bell.
- The Warehouse editor enters at "Daftar Gudang" or "Detail Gudang", as today.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/warehouse/stock/adjustment` | List of the BAs of the user's Warehouses | `warehouse:stock-adjustment:read` | Buat BA (`…:write`) | planned |
| `/warehouse/stock/adjustment/new` | Create one BA | `…:read` and `…:write` | Buat BA (`…:write`) | planned |
| `/warehouse/stock/adjustment/$slug` | One BA: lines, proof, decision, reversal, print | `…:read` | by status, see "Actions per status" | planned |
| `/warehouse/stock/adjustment/$slug/edit` | Change a BA that is not approved | `…:read` and `…:write` | Simpan (`…:write`) | planned |
| "Tambah Gudang", "Ubah Data Gudang" (existing) | New field "Kode Gudang" | existing | existing | planned |
| `/warehouse/stock/fg`, `/warehouse/stock/rm` (existing) | "Adjust" is removed. The menu "Dokumen" links to the list of BAs | existing | open the list (`…:read`); the other actions stay | planned |
| `/warehouse/stock/{fg,rm}/$itemId/kartu-stok` (existing) | The BA number and the type stand in "Keterangan" | existing | – | planned |
| Bell "Notifikasi" (existing) | New row "Selisih vendor" | `purchase:tracking:read` | open the PO, open the BA | planned |

The slug `stock` is reserved already (`warehouse.service.ts:190`). So the new route hides no Warehouse.

## Screen design decisions (frontend-design, 2026-12-22)

| Screen | Decision | Rules |
|---|---|---|
| All BA screens | One route group for FG and RM, because one BA can hold both. The words are "BA", "Jenis", "Barang", and "Bukti" | README BR4, Terms |
| List | List report. "Buat BA" stands beside the title and is the one primary action. Filters: search, "Gudang", "Jenis", "Status". No CSV and no list print: the scope has none | DS-F01, F02, B01; README Q12 |
| List, tabs | "Perlu Tindakan Saya (n)" and "Semua", as in "Stock Opname". The menu item opens the first tab when its count is above 0, otherwise "Semua" | README BR36; ux-flow `ui.md` (slice 2) |
| List, column "Jenis" | A BA pembalik shows the muted text "BA pembalik" below its type. Without it, a reader takes it for a normal BA | README BR23 |
| New and edit | Object page, not a side panel, because the form has line items. The footer has "Batal" and one primary action. The unsaved-change guard applies | DS-F03, F04, B02, O05, W01 |
| New, Gudang and Jenis | The two fields stand first. They decide the line shape and Tersedia. A change after the first line asks before it clears the lines | DS-M03; README BR2 |
| New, proof | No upload on this page, because the BA has no number yet. The document page asks for the proof directly after the save, as "Pemusnahan" does | README BR20; item-stock `ui.md` S7e |
| Lines of type V | The PO stands in the row: a select "Sumber PO", and one field below it that follows the choice. There is no dialog on top of the form | DS-O02, O03; README BR9, BR10 |
| Document | Object page in display mode. "Kembalikan" and "Setujui" stand in the footer, because the approver reads the lines and the photos first. The other actions stand in the header | DS-B02, B03; floorplans.md (review, then decide) |
| Decision of the own BA | The pair is hidden for a user who created or changed the BA. One muted line gives the reason | DS-O03; README BR21 |
| BA pembalik | Side panel with 2 fields, because the lines are copied and cannot change. It creates a new waiting BA | DS-F04; README BR23, BR24 |
| Warehouse form | "Kode Gudang" makes 7 fields. The change touches an old create and edit dialog, so the form moves to a side panel and follows DS-M07 | DS-F04, DS-M07 (Known Deviations of `docs/DESIGN.md`); README BR15 |
| Bell row | This row holds several links, so the row itself is not one button. "Tandai Dibaca" serves an account that has no link in the row | README BR34, BR35 |
| Stok FG, Stok RM | The link stands in the menu "Dokumen", beside the other stock documents. A user who looks for "Adjust" finds the BA there | README BR37 |
| Status pill | "Menunggu Persetujuan" `warning`, "Perlu Perbaikan" `destructive`, "Disetujui" `success`, "Dibatalkan" neutral. The text always shows | DS-C08; actions-and-messages.md |

Applied without a question: these decisions follow `docs/DESIGN.md` or the pattern of "Pemusnahan". These are user decisions: the list mode (Q12), the tab and its badge (Q22), the proof files (Q23, Q24), and the link in "Dokumen" (Q25).

## Elements

### List `/warehouse/stock/adjustment`

Task: a maker, an approver, or a reader finds a BA and opens it, several times a day. Floorplan: list report.

```wireframe
Sidebar @sidebar | BA Penyesuaian Stok (2) | Buat BA @primary
Perlu Tindakan Saya (2) | Semua (61)
Cari nomor BA, nomor kertas, SKU, atau nama | Gudang: Semua | Jenis: Semua | Status: Semua
BA penyesuaian stok (61) | Muat Ulang @muted | Kolom @muted
Nomor BA | Jenis | Gudang | Tanggal BA | Jumlah Baris | Nomor BA Kertas | Dibuat Oleh | Status @table
< 1 2 3 > @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Sidebar item "BA Penyesuaian Stok" | Badge with the count of the first tab. No badge at 0, while it loads, or after a failure | open → the list; `GET` count (ARC) | `…:read` | AC54, AC55 |
| Tab "Perlu Tindakan Saya (n)" | The waiting BAs that the user may approve, and the returned BAs that the user created | `GET` list (ARC) | `…:read` | AC54, AC55 |
| Tab "Semua (n)" | All BAs of the user's Warehouses | `GET` list (ARC) | `…:read` | AC44 |
| "Buat BA" | – | open → `/warehouse/stock/adjustment/new` | `…:write` (hidden otherwise) | AC2 |
| Table row | BA number (first, bold), type with "BA pembalik", Warehouse name, document date, line count, paper number or "—", maker name, status pill | open → the document; `GET` list (ARC) | `…:read` | AC44 |
| Search | BA number, paper number, item SKU, item name | filter → `GET` list (ARC) | `…:read` | AC44 |
| "Gudang", "Jenis", "Status" | The user's STANDARD Warehouses; the 6 types; the 4 statuses | filter → `GET` list (ARC) | `…:read` | AC44 |
| Pager | page, page size, total | change page → `GET` list (ARC) | `…:read` | – |

Default order: newest save first. A BA of a Warehouse outside the user's scope is not in the list (AB4).

### New BA `/warehouse/stock/adjustment/new`

Task: a maker writes one BA with the goods in front of the maker. Floorplan: object page in create mode.

```wireframe
Kembali ke BA Penyesuaian Stok @muted | Buat BA
Gudang | Jenis | Tanggal BA
Nomor BA Kertas (opsional) | Penerima Sampel (jenis Sampel QC) | Catatan
Barang (2) | Tambah Baris @muted
Rows by line shape: "Baris selisih" or "Baris tukar" @table
Batal @muted | Buat BA @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Gudang" | Live STANDARD Warehouses of the user | pick; lookup (ARC) | `…:write` | AC1 |
| "Jenis" | Selisih Vendor, Display Tester, Barang Tercampur, Pemisahan SKU, Sampel QC, Lain-lain | pick | `…:write` | AC2 |
| "Stok" and "Asal" | Only for Barang Tercampur: "Stok Bagus" or "Gudang Return". The elements stand in `docs/modules/production/rework/ui.md` (branch `feature/production-rework`) | pick | `…:write` | Rework AC7, AC8 |
| "Tanggal BA" | Document date. Default today (WIB). The calendar disables the days outside BR13. An `Alert` (warning) shows for a date on or before the posting day of the last opname | pick | `…:write` | AC17, Opname Return AC29 |
| "Nomor BA Kertas" | Optional text | type | `…:write` | AC44 |
| "Penerima Sampel" | Shows for type Sampel QC only. Required | type | `…:write` | AC14 |
| "Catatan" | Required for type Lain-lain, optional for the other types | type | `…:write` | AC15 |
| Text at the footer | "Nomor BA dibuat saat disimpan. Stok berubah setelah BA disetujui." | – | `…:write` | AC2, AC22 |
| "Tambah Baris" | Adds one empty line. Hidden at 100 lines | form state | `…:write` | AC4 |
| "Buat BA" | All fields, the lines, and one idempotency key per open page | save → `POST` (ARC), then open the document | `…:write` | AC2, AC4, AC18, AC21, AC22, AC36 |
| "Batal" | – | back to the list; asks "Buang perubahan?" after a change | `…:write` | – |

#### Baris selisih (types V, SQ, LL)

```wireframe
Barang | Arah | Jumlah | PO (jenis Selisih Vendor) | Keluarkan @table
GB-2 Botol 2 ml | Keluar | 3 PCS, Tersedia: 500 | Kode Lot: LOT-A, PO-1 | Keluarkan @muted
PB2E-UNS Botol 2 ml | Masuk | 7 PCS | PO tidak diketahui: stok lama tanpa label | Keluarkan @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Barang" | Combobox with server search: SKU and name of live FG and RM items. An item with "Tidak dilacak stok" is not in it (A8) | pick; lookup (ARC) | `…:write` | AC4, AC10 |
| "Arah" | "Masuk" or "Keluar". For type Sampel QC it is the text "Keluar" | pick | `…:write` | AC14, AC43 |
| "Jumlah" | Quantity with the item unit. A line Keluar shows "Tersedia: n" of the chosen Warehouse | type | `…:write` | AC4, AC21 |
| "Sumber PO" (type V) | "Kode lot", "Pilih PO", "PO tidak diketahui" | pick; shows one of the next three fields | `…:write` | AC11 |
| "Kode Lot" | The lot code of the Label QC. The answer is the PO number only, without the supplier (AB7) | type or scan, Enter → lookup (ARC) | `…:write` | AC12, AC13 |
| "PO" | Combobox of the PO numbers that hold this item, newest first | pick; lookup (ARC) | `…:write` | AC13, AC43 |
| "Alasan" (PO tidak diketahui) | Required text | type | `…:write` | AC11 |
| "Keluarkan" | – | removes the unsaved line | `…:write` | – |

A change of "Barang" clears the PO of the line, because a PO belongs to its item.

#### Baris tukar (types DT, TC, PS)

```wireframe
Barang Asal | Barang Tujuan | Jumlah | Keluarkan @table
MBMFK-SP Botol | DP-SPMFK Display | 21 PCS, Tersedia: 100 | Keluarkan @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Barang Asal" | Combobox as "Barang" | pick; lookup (ARC) | `…:write` | AC5, AC6, AC9 |
| "Barang Tujuan" | Combobox as "Barang", limited to the unit of "Barang Asal". Disabled until "Barang Asal" has a value | pick; lookup (ARC) | `…:write` | AC6, AC7, AC9 |
| "Jumlah" | One quantity for both items, with the unit and "Tersedia: n" of the source | type | `…:write` | AC5, AC21 |
| "Keluarkan" | – | removes the unsaved line | `…:write` | – |

"Barang Tujuan" also offers the source item. A pick of it gives the message of AC6, so the user sees why it is wrong.

### Edit BA `/warehouse/stock/adjustment/$slug/edit`

Floorplan: object page in edit mode. It has the elements of the new page, with these differences:

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Title | "Ubah " and the BA number | – | `…:write` | AC3 |
| "Gudang", "Jenis" | Plain text | – | `…:write` | AC3 |
| Return note | Alert with the note, the name, and the time of the last return, while the status is "Perlu Perbaikan" | – | `…:write` | AC23, AC53 |
| "Tersedia: n" | Tersedia plus the quantity that this BA reserves already | – | `…:write` | AC40 |
| Lines of a BA pembalik | Plain text. "Tambah Baris" and "Keluarkan" are hidden. "Tanggal BA" and "Alasan" stay open | – | `…:write` | AC39 |
| "Simpan" | All fields, the lines, and the version. It also works without a change | save → `PUT` (ARC), then open the document. The status becomes "Menunggu Persetujuan" | `…:write` | AC23, AC40, AC53 |

An approved or cancelled BA has no edit page. The route shows "BA ini tidak bisa diubah" and a link to the document.

### BA document `/warehouse/stock/adjustment/$slug`

Task: an approver compares the lines with the photos and decides. Floorplan: object page in display mode.

```wireframe
Kembali @muted | BA-PRD-DT-26-12-001 | Menunggu Persetujuan | Cetak @muted | Ubah @muted | Batalkan BA @muted
Alert: Belum ada foto bukti @muted
Gudang | Jenis | Tanggal BA | Nomor BA Kertas | Penerima Sampel
Barang Asal | Barang Tujuan | Jumlah @table
Bukti (2) | foto-1.jpg | foto-2.jpg | Unggah Bukti @muted
Dibuat Oleh, waktu | Disetujui Oleh, waktu
Kembalikan @muted | Setujui @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | BA number, status pill | `GET` detail (ARC) | `…:read` | AC2, AC23 |
| Key facts | Warehouse name, type, document date, paper number, sample recipient (type SQ) | – | `…:read` | AC16 |
| Link to the other BA | On a BA pembalik: "BA pembalik dari BA-…" and the reason. On the original: "Dibalik oleh BA-…" with its status | open → that BA | `…:read` | AC29, AC30 |
| Return note | Alert with the note, the name, and the time, while the status is "Perlu Perbaikan". A maker also sees how to submit the BA again | – | `…:read` | AC23, AC53 |
| Cancel reason | Reason, name, and time, while the status is "Dibatalkan" | – | `…:read` | AC24 |
| Warning on an opname | `Alert` (warning) until the approval, for a late BA or a BA pembalik after an opname | – | `…:read` | Opname Return AC29, AC39 |
| Lines | Selisih: SKU, name, direction, quantity, unit, PO number or "PO tidak diketahui" with its reason. Tukar: source SKU and name, target SKU and name, quantity, unit | – | `…:read` | AC5, AC8, AC11 |
| "Catatan" | Note or "—" | – | `…:read` | AC15 |
| "Bukti (n)" | Photos as thumbnails, PDFs by title, each with a download | open or download → link (ARC) | `…:read` | AC25 |
| "Unggah Bukti" | One file per upload: JPG, PNG, WEBP, or PDF, with the size limit of the item stock documents | upload → `POST` (ARC) | `…:write`, not approved or cancelled | AC25, AC51 |
| "Hapus" at a proof file | File title | `ConfirmDialog` → `DELETE` (ARC) | `…:write`, not approved or cancelled | AC51 |
| "Dibuat Oleh", "Disetujui Oleh" | Name and time of the maker and of the approver | – | `…:read` | AC5, AC16 |
| "Cetak" | – | print, see "BA print" | `…:read` | AC47, AC49 |
| "Ubah" | – | open → the edit page | `…:write` | AC23, AC40 |
| "Batalkan BA" | Reason (required), version | `ConfirmDialog` → cancel (ARC) | `…:write` | AC24 |
| "Kembalikan" | Note (required), version | `ConfirmDialog` → return (ARC) | `…:approve`, not the maker or an editor of the BA | AC23, AC40 |
| "Setujui" | Version, idempotency key. The dialog names the BA and the number of lines | `ConfirmDialog` → approve (ARC) | `…:approve`, not the maker or an editor of the BA | AC5, AC8, AC25, AC26, AC38 |
| Text in place of the pair | "BA ini harus disetujui orang lain." for an approver who created or changed the BA | – | `…:approve` | AC26, AC52 |
| "Buat BA Pembalik" | – | open → the side panel | `…:write` | AC29, AC30, AC31, AC38 |

The confirmation of "Setujui" shows the text of AC25 when no photo is present, and its confirm button is disabled. The server refuses it too.

#### Actions per status

| Status | "Ubah", "Batalkan BA", proof upload and removal | "Kembalikan", "Setujui" | "Buat BA Pembalik" | "Cetak" |
|---|---|---|---|---|
| Menunggu Persetujuan | yes | yes | no | yes, "BELUM DISETUJUI" |
| Perlu Perbaikan | yes | no | no | yes, "BELUM DISETUJUI" |
| Disetujui | no | no | yes, when the BA is no BA pembalik and has no BA pembalik that waits or is approved | yes |
| Dibatalkan | no | no | no | yes, "DIBATALKAN" |

### Side panel "Buat BA Pembalik"

```wireframe
Buat BA Pembalik
BA asal: BA-PRD-DT-26-12-001, Display Tester, 1 baris @muted
Tanggal BA
Alasan
Batal @muted | Buat BA Pembalik @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Original BA | Number, type, line count. An `Alert` (warning) shows when it posted before the last opname | – | `…:write` | AC29, Opname Return AC39 |
| "Tanggal BA" | Document date, default today (WIB) | pick | `…:write` | AC29 |
| "Alasan" | Required text | type | `…:write` | AC29 |
| "Buat BA Pembalik" | Original BA, date, reason, idempotency key | create → `POST` (ARC), then open the new BA | `…:write` | AC29, AC30, AC31, AC38, AC42 |

The new BA needs its own proof on its document page (README BR24).

### BA print

A4 portrait, from the shared print builder (`apps/web/src/lib/utils/print-report.ts:347`). It uses one request for all photo links (ARC).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Head | "Berita Acara Penyesuaian Stok", BA number, status, watermark | – | `…:read` | AC47, AC49 |
| Facts | Type, Warehouse, document date, approval time, paper number, sample recipient, the number of the other BA | – | `…:read` | AC47, AC49 |
| Lines | The columns of the document, with the PO or "PO tidak diketahui" and its reason | – | `…:read` | AC47 |
| "Catatan" or "Alasan" | Note, or the reason of a BA pembalik | – | `…:read` | AC47 |
| "Foto Bukti" | Each photo with its number and title | photo links (ARC) | `…:read` | AC47, AC48 |
| "Lampiran" | The title of each PDF | – | `…:read` | AC47 |
| Signature boxes | "Dibuat oleh" and "Disetujui oleh", each with name and time. The second box is empty before the approval | – | `…:read` | AC47 |

### Warehouse form (existing, changed)

```wireframe
Ubah Data Gudang
Nama Gudang
Tipe Gudang | Peran Stok
Kode Gudang
Alamat | Latitude | Longitude
Batal @muted | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Kode Gudang" | 2 to 5 capital letters. Shows and is required for the stock role "Standard". Description: "Dipakai di nomor BA, misalnya PRD." | save → the Warehouse create and update (exist) | `warehouse:create`, `warehouse:update` | AC19, AC20, AC50 |
| "Kode Gudang", locked | Plain text with "Kode terkunci karena sudah dipakai di nomor BA." | – | `warehouse:update` | AC20 |
| Detail Gudang, section "Data Gudang" | The code beside the name | – | existing | AC50 |

### Stok FG and Stok RM (existing, changed)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Row action "Adjust Stok" (FG), "Adjust" (RM), and their side panel | Removed. In the FG row, "Ubah Kondisi" stays as a direct button. The RM row has no action column. The replacement is "Buat BA" at the sidebar item "BA Penyesuaian Stok" | – | – | AC32 |
| Menu "Dokumen", item "BA Penyesuaian Stok" | Stands after "Pemusnahan". In Stok RM the menu now also shows for a user who has this item only | open → `/warehouse/stock/adjustment` | `…:read` | AC56 |
| "Dipesan", "Tersedia" | They include the quantities of the BAs that are not approved or cancelled | – | existing | AC22 |

### Kartu Stok (existing, changed)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Keterangan" of a BA movement | BA number and type, for example "BA-PRD-DT-26-12-001 · Display Tester" | The number opens the BA for a holder of `…:read`. For another user it is plain text | existing | AC16, AC37 |

### Bell row "Selisih vendor" (existing popover, new row)

```wireframe
Selisih vendor pada BA-PRD-V-26-12-001 | Tandai Dibaca @muted
GB-2 −3 PCS · PO-1
PB2E-UNS +7 PCS · PO tidak diketahui: stok lama tanpa label
22 Des 2026, 14.05 @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| BA number | Number of the BA | open → the document for a holder of `…:read` and the Warehouse; otherwise plain text | `purchase:tracking:read` | AC33, AC46 |
| Line with a PO | SKU, signed quantity, unit, PO number | PO number → `/purchase/delivery/$poSlug` | `purchase:tracking:read` and the read key of the PO category | AC33, AC41, AC42 |
| Line without a PO | SKU, signed quantity, unit, "PO tidak diketahui", reason | – | `purchase:tracking:read` and one PO category read key | AC33, AC45 |
| "Tampilkan n baris lagi" | Shows after the first 5 lines | opens the other lines in the row | same | – |
| "Tandai Dibaca" | Shows while the row is unread. A click on a link marks the row too | mark read (exists) | `purchase:tracking:read` | – |

The PO detail does not change (AC35).

## Permission matrix

The BA maker and the BA approver also hold the read key. A user who holds several keys gets the union. "own Warehouses" follows access-scope BR1–BR4.

| Action | BA reader | BA maker | BA approver | Purchasing | Warehouse editor |
|---|---|---|---|---|---|
| Open the list and a BA; download proof | allow, own Warehouses | allow, own Warehouses | allow, own Warehouses | deny without the BA read key | deny |
| See "Perlu Tindakan Saya" and its badge | allow (always empty) | allow, own returned BAs | allow, waiting BAs that the user may approve | deny without the BA read key | deny |
| Print a BA | allow, own Warehouses | allow, own Warehouses | allow, own Warehouses | deny without the BA read key | deny |
| Create a BA or a BA pembalik | deny | allow, own Warehouses | deny | deny | deny |
| Change or cancel a BA; upload or remove proof | deny | allow, own Warehouses, before the approval | deny | deny | deny |
| Return or approve a BA | deny | deny | allow, own Warehouses, not a BA that the user created or changed | deny | deny |
| Receive the bell row of a V BA | deny | deny | deny | allow, by PO category | deny |
| Set the Kode gudang | deny | deny | deny | deny | allow |
| "Adjust" at a Warehouse | deny | deny | deny | deny | deny |

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | maxPages | staleTime | Decided |
|---|---|---|---|---|---|
| List of BAs | paged | 25 | – | `ARC` | user 2026-12-22 (README Q12) |

## List state in the URL (FD04)

| Key | Values | Default |
|---|---|---|
| `view` | `my_tasks` | empty (Semua) |
| `search` | text | empty |
| `location` | slug of a Warehouse | empty (Semua) |
| `type` | one of the 6 types | empty (Semua) |
| `status` | one of the 4 statuses | empty (Semua) |
| `page`, `take` | number | 1, 25 |

A change of the tab, of a filter, or of `take` goes back to page 1.

## Forms

| Form | Fields | Server errors mapped | Status |
|---|---|---|---|
| New BA, Edit BA | Warehouse, type, date, paper number, recipient, note, lines | Low stock, PO or lot without the item, double item or pair, unit → the line. Date → "Tanggal BA". Opname and old version → `Alert` above the form | planned |
| Buat BA Pembalik | date, reason | Low stock, a second BA pembalik, opname → `Alert` in the panel. Date → "Tanggal BA" | planned |
| Kembalikan | note | Empty note → the field. Old version → `Alert` in the dialog | planned |
| Batalkan BA | reason | Empty reason → the field. Old version → `Alert` in the dialog | planned |
| Warehouse form | existing fields, code | Format, double code, locked code → "Kode Gudang" | planned |

A long BA form shows an `Alert` summary after a refused save. Each message also stands at its field (DS-O04).

## Messages

| Situation | Channel | Indonesian text |
|---|---|---|
| BA created, changed, approved, returned, cancelled | toast | "BA dibuat", "BA disimpan", "BA disetujui", "BA dikembalikan", "BA dibatalkan" |
| BA pembalik created | toast | "BA pembalik dibuat" |
| Proof uploaded or removed | toast | "Bukti diunggah", "Bukti dihapus" |
| No photo yet, BA not approved | `Alert` (warning) on the document | "Belum ada foto bukti. BA bisa disetujui setelah ada minimal satu foto." |
| BA returned | `Alert` (warning) on the document and the edit page | "Dikembalikan: {catatan}" For a maker also: "Perbaiki BA lewat Ubah, lalu Simpan untuk mengajukannya lagi." |
| Approval without a photo | `Alert` in the dialog | "Unggah minimal satu foto bukti sebelum menyetujui" |
| Setujui | `ConfirmDialog` | "Setujui BA-PRD-DT-26-12-001?" "1 baris. Stok Gudang Produksi berubah sekarang. BA yang disetujui tidak bisa diubah." [Batal] [Setujui] |
| Kembalikan | `ConfirmDialog` with "Catatan" | "Kembalikan BA-PRD-DT-26-12-001?" "Pembuat BA memperbaiki BA ini. Stok tetap dipesan." [Batal] [Kembalikan] |
| Batalkan BA | `ConfirmDialog` with "Alasan" | "Batalkan BA-PRD-DT-26-12-001?" "Stok yang dipesan dilepas. BA yang dibatalkan tidak bisa dibuka lagi." [Kembali] [Batalkan BA] |
| Remove a proof file | `ConfirmDialog` | "Hapus bukti foto-1.jpg?" [Batal] [Hapus] |
| Gudang or Jenis changes after the first line | `ConfirmDialog` | "Kosongkan baris barang?" "Baris barang mengikuti Gudang dan Jenis." [Batal] [Kosongkan] |
| Low stock | at the line | "Stok HTMPIN-GOR tidak cukup. Tersedia: 0." |
| Same item on both sides | at the line | "Barang asal dan tujuan harus berbeda" |
| Different units | at the line | "Satuan barang asal dan tujuan harus sama." |
| Item as source and as target | at the line | "HTMEX-IRR tidak boleh menjadi asal dan tujuan dalam satu BA." |
| Same pair twice | at the line | "Pasangan barang ini sudah ada di baris lain." |
| Same item twice (SQ, LL) | at the line | "Barang tidak boleh ganda" |
| Same item and PO twice (V) | at the line | "GB-2 dengan PO ini sudah ada di baris lain." |
| Two directions of one item (V) | at the line | "GB-2 harus searah di semua baris." |
| No PO and no mark | at the line | "Isi PO atau pilih PO tidak diketahui." |
| Lot not found | at the line | "Kode lot tidak ditemukan. Periksa label, lalu coba lagi." |
| Lot or PO without the item | at the line | "LOT-A tidak memuat MBMFK-SP. Pilih lot atau PO lain." |
| Required field is empty | at the field | "Catatan wajib diisi.", "Alasan wajib diisi.", "Penerima sampel wajib diisi." |
| Quantity | at the line | "Jumlah harus lebih dari 0.", "Jumlah harus bilangan bulat.", "Maksimal 2 angka desimal." |
| No line | above the lines | "Tambah minimal satu baris." |
| Date outside BR13 | at the field | "Pilih tanggal dari 1 Jun 2026 sampai 22 Des 2026." |
| Warehouse under opname | `Alert` | "Gudang ini sedang stock opname SO-202612-00001. BA bisa disimpan setelah opname selesai." |
| Late BA, BA pembalik after an opname | `Alert` (warning) | The two texts stand in `docs/modules/warehouse/stock-opname-return/ui.md` (branch `feature/stock-opname-return`) |
| Old version | `Alert` | "BA berubah. Muat ulang, lalu periksa lagi." |
| Second BA pembalik | `Alert` in the panel | "BA ini sudah punya BA pembalik: BA-PRD-DT-26-12-002." |
| Photos not complete at the print | `errorAtom` toast | "Foto BA tidak lengkap. Muat ulang halaman, lalu cetak lagi." |
| Kode gudang | at the field | "Kode gudang wajib diisi.", "Isi 2 sampai 5 huruf kapital.", "Kode GRM sudah dipakai gudang lain." |
| Lost answer of a save | `Alert` (warning), DS-M07 | "Status penyimpanan belum pasti", with "Kirim Ulang" and "Periksa Data" |

The file messages of the upload are the texts of today (`item-stock-file.ts`).

## States

| Screen | Empty | Loading | Error |
|---|---|---|---|
| List, no BA | "Belum ada BA penyesuaian stok", with "Buat BA" for a maker | table skeleton | "BA penyesuaian stok tidak dapat dimuat", with "Muat Ulang" |
| Tab "Perlu Tindakan Saya", empty | "Tidak ada BA yang menunggu tindakan Anda." | – | – |
| List, no result | "BA tidak ditemukan. Ubah pencarian atau filter." | – | – |
| Document, edit page | – | page skeleton | "BA tidak dapat dimuat", with "Muat Ulang". A BA out of scope: "BA tidak ditemukan" |
| Lines of the new page | "Belum ada barang. Pilih Tambah Baris." | – | – |
| "PO" combobox | "Tidak ada PO untuk barang ini. Pilih PO tidak diketahui." | "Memuat PO..." | "PO tidak dapat dimuat", with "Muat Ulang" |
| "Bukti" | "Belum ada bukti" | thumbnail skeleton | "Bukti tidak dapat dimuat", with "Muat Ulang" |
