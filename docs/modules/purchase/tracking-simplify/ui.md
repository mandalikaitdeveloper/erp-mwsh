# Purchase — PO Tracking simplify (PU4) — UI

Status: implemented. Rules: [README](README.md) BR1–BR24, AC1–AC35.
Changed screens only. The frame of each screen stays as in [tracking ui](../tracking/ui.md),
[termin-tracking ui](../termin-tracking/ui.md) (Slice S3), and [shipment-arrival ui](../shipment-arrival/ui.md).
UI text is Indonesian (DS-W). Docs text is English.

## Tasks

- Purchasing opens PO Tracking several times per day. It finds the late POs, the POs with goods on
  the way, and the POs with quantity in QC, from one list (request §13.1).
- Purchasing revises a PO ETA with a reason when the supplier moves the date, a few times per PO.
- Purchasing records a delivery with its Packing List and its BL number, a few times per PO.
- Purchasing reads the QC result of a PO (GOOD, HOLD, REJECT, Belum diputuskan) without QC Incoming.

## Screen design decisions

| Screen | Floorplan | Create/edit container | Primary action | Message channels | Rule IDs |
|---|---|---|---|---|---|
| `/purchase/tracking` tab `PO Terbuka` (new) | list report: title, tabs, filter row, KPI cards, table | none | none (cards are filters, DS-F02) | empty texts per case (DS-G06); load failure `Alert` in the list region | DS-F01, DS-F02, DS-G01–DS-G04, DS-G06, DS-W02 |
| `/purchase/tracking` tab `Riwayat` (changed) | list report (unchanged) | none | none | unchanged | DS-F02, DS-G06 |
| `/purchase/tracking/$poSlug` (changed) | object page (unchanged); new sections `ETA` and `Pengiriman dan QC` | `Ubah ETA` side panel (`Sheet`): 2 fields, one group (DS-F04) | none in the header; `Ubah ETA` is a section action (outline) | toast after save; field error at the field; uncertain outcome `Alert` in the sheet (DS-M07); REJECT follow-up `Alert` (info) in the section | DS-F03, DS-F04, DS-B01, DS-B02, DS-M01, DS-M02, DS-M07, DS-O01, DS-O04, DS-O05, DS-W01, DS-W03 |
| `/purchase/delivery/$poSlug` (changed) | object page (unchanged); shipment cards show the BL number and the Packing List files | shipment sheet (existing, DS-M07 reference) | none (unchanged) | unchanged | DS-F03, DS-G04 |
| Shipment sheet (changed) | side panel (existing) | `Sheet` (existing DS-F04 deviation: line items; Known Deviation kept) | `Simpan` (existing) | field error at `documents`; uncertain outcome (existing) | DS-O01, DS-O04, DS-M07, DS-W01 |
| `/purchase/delivery` (changed) | list report (unchanged) | none | none | unchanged | DS-G01, DS-W02 |

The `Ubah ETA` form has 2 fields in one group and no line items, so it is a side panel, not a
dialog (DS-F04). The existing shipment sheet keeps its container; it is not a new deviation.

## Screen flow

```mermaid
flowchart LR
  menu["Menu: PO Tracking"] --> open["/purchase/tracking tab PO Terbuka (cards)"]
  open -->|"card Selesai"| hist["tab Riwayat (Selesai)"]
  open -->|"tab Produksi"| prod["tab Produksi (unchanged)"]
  open -->|"PO number or Tindakan"| detail["/purchase/tracking/$poSlug"]
  hist -->|"PO number"| detail
  detail -->|"Ubah ETA"| eta{{"Ubah ETA side panel"}}
  eta -->|"Simpan"| detail
  detail -->|"PO Delivery"| ddetail["/purchase/delivery/$poSlug"]
  ddetail -->|"Kirim / Ubah"| sheet{{"Shipment sheet: Packing List, No. Referensi / BL"}}
  sheet -->|"Simpan"| ddetail
  detail -->|"Buka PO (REJECT follow-up)"| po["/purchase/po/$slug"]
```

Entry per role. Purchasing: menu PO Tracking → tab `PO Terbuka` (new default tab). The menu PO
Delivery stays (BR24) and keeps its own flow (termin-tracking S3). Warehouse and QC: no change
(`Terima Fisik` stays in QC Incoming, BR10). Back from the tracking detail returns to the tab, card,
category, and search of the visit (termin-tracking S3 rule).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/tracking` | Tabs `PO Terbuka` (new, first), `Produksi` (unchanged), `Riwayat` (new membership) | `purchase:tracking:read` + any PO category read | none on the list | implemented |
| `/purchase/tracking/$poSlug` | Tracking detail: new header status and indicators, sections `ETA` and `Pengiriman dan QC` | `purchase:tracking:read` + the PO category read | `Ubah ETA` (`purchase:tracking:write`) | implemented |
| `/purchase/delivery/$poSlug` | PO Delivery detail: BL number and Packing List files on each shipment card | same | `Kirim`, `Ubah` (existing keys) | implemented |
| `/purchase/delivery` | PO Delivery list: column and search label `No. Referensi / BL` | same | none | implemented |

## PO Tracking → tab `PO Terbuka`

Floorplan: list report (DS-F02). Order top to bottom: title `PO Tracking`, tabs, filter row, seven
cards, table. No primary action. List mode: infinite with auto-load, page size 50 (BR24, user Q8).
Tab, category, card, and search live in the URL; the page does not (DS-G01, FD04). One PO category at
a time with `PurchaseOrderCategoryRadio` (tracking 2026-12-13 change). A URL without `tab` opens this tab.

```wireframe
PO Tracking @primary
[PO Terbuka] [Produksi] [Riwayat]
[Cari nomor PO / No. Referensi / BL] (Kategori PO: (•) Impor ( ) Lokal ( ) Fragrance) [Reset]
[Total PO Terbuka 3] [Menunggu Pengiriman 0] [Dalam Perjalanan 1] [ETA Mendekati 1] [Terlambat 1] [Diterima Sebagian 1] [Selesai 1] @kpi
PO Terbuka · Terlambat | 1 hasil
Nomor PO | Supplier | Sumber | Prioritas | Tanggal PO | ETA 1 | ETA 2 | ETA 3 | Total Item | Dipesan | Dikirim | Diterima | Outstanding | Progres Pengiriman | Status Tracking | Indikator | Keterangan | Tindakan @table
PO-Y | Supplier B | Forecast | Prioritas | 02/01/2027 | 18/01/2027 Tiba 18/01/2027 | Belum dikirim 18/01/2027 | - | 1 | 10.000 pcs | 9.000 pcs | 5.000 pcs | 5.000 pcs | ▓▓▓▓▓░ Dalam perjalanan 4.000 · Belum dikirim 1.000 | Diterima Sebagian | [Terlambat 2 hari] [Menunggu QC] | Supplier minta DP… | [Follow-up Supplier]
(sentinel: the next 50 rows load on scroll)
```

Cards. Each card shows its label and its count (BR4). A click sets the card filter and the list
shows its rows; a second click on the active card clears it. The active card has the selected
style and `aria-pressed="true"`. `Total PO Terbuka` clears the card filter. `Selesai` opens tab
`Riwayat` with the status filter `Selesai`. A card with count 0 stays clickable and shows the
empty text of a filter. Card counts follow the category and the search; they do not follow the
card filter (design choice D1).

Columns. `Nomor PO` is the first column, bold, and opens the tracking detail (DS-G02). Numbers align
right (DS-G03). A PO with two units shows one line per unit in each quantity cell (tracking BR8).
`Sumber` and `Prioritas` show the PU1 fields; until the PU1 contract lock, `Sumber` shows the
existing PO source and `Prioritas` shows "-" (README → Dependencies). `ETA 1`–`ETA 3` show the ETA per shipment (changed by [shipment-eta-list](../shipment-eta-list/README.md) BR1–BR6; cell rules in its
`ui.md`). A column without a shipment and without the PO ETA of the `Belum dikirim` quantity shows "-".

Status pill colors: `Ordered` neutral, `Menunggu Pengiriman` info, `Dalam Perjalanan` info,
`Diterima Sebagian` warning, `Diterima Seluruhnya` success. Indicator pills (BR6), in this order:
`Terlambat N hari` (destructive), `ETA Mendekati` (warning), `PL Belum Ada` (warning), `Menunggu QC`
(info), `Masalah Pengiriman` (destructive), `Sesuai Jadwal` (success). Status and indicators stay in
two columns (request §13.4).

`Tindakan` holds one direct button per row (DS-G04: one row action). The server sends `next_action`
(design choice D3); the web maps it:

| `next_action` | Button | Opens |
|---|---|---|
| `FOLLOW_UP_SUPPLIER` (Overdue) | `Follow-up Supplier` | tracking detail, section `ETA` |
| `COMPLETE_PACKING_LIST` (Missing PL) | `Lengkapi PL` | `/purchase/delivery/$poSlug` |
| `DECIDE_REJECT_FOLLOWUP` (pending REJECT follow-up) | `Putuskan REJECT` | `/purchase/po/$slug` (REJECT follow-up card) |
| `CREATE_DELIVERY` (Menunggu Pengiriman, or Belum dikirim > 0 with finished production) | `Buat Pengiriman` | `/purchase/delivery/$poSlug` |
| `MONITOR_QC` (Pending QC, no other action) | `Pantau QC` | tracking detail, section `Pengiriman dan QC` |
| `MONITOR` (no other action) | `Lihat` | tracking detail |

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tabs | sends `tab`: URL `open` (default) → API `active`; `production` → `/production-items`; `history` → API `history` | `GET /api/app/purchase/tracking` | `purchase:tracking:read` + category read | AC30 |
| Search | sends `search` (PO number or shipment reference, trimmed, ≤ 100) | same | same | AC19 |
| `Kategori PO` | sends `category` | same | same | AC9 |
| Cards | `summary.cards.open`, `.waiting_shipment`, `.in_transit`, `.upcoming_eta`, `.overdue`, `.partially_received`, `.completed`; a click sends `tracking_status` or `indicator` | same | same | AC8, AC9 |
| `Nomor PO`, `Supplier`, `Tanggal PO` | `po_number`, `supplier.name`, `po_date`; `Nomor PO` opens `/purchase/tracking/$poSlug` | `GET /:poSlug` | same | AC1 |
| `Sumber`, `Prioritas` | `source`, `priority` (PU1) | - | same | AC35 (headers; values after PU1) |
| Column headers (whole table) | the 16 headers in the order of the wireframe | - | same | AC35 |
| `ETA 1`, `ETA 2`, `ETA 3` | `shipment_etas[]`, `shipment_count`, `unshipped_eta` (changed by [shipment-eta-list](../shipment-eta-list/README.md); `latest_eta_date` still drives the indicators) | - | same | AC10, AC12; shipment-eta-list AC1–AC6 |
| `Total Item`, `Dipesan`, `Dikirim`, `Diterima`, `Outstanding` | `item_count`, `totals[]` (`unit`, `ordered_qty`, `shipped_qty`, `received_qty`, `supplier_open_qty`) | - | same | AC1 |
| `Progres Pengiriman` | bar and text from `totals[].in_transit_qty`, `totals[].remaining_to_ship_qty`, `totals[].received_qty` | - | same | AC1, AC7 |
| `Status Tracking` | `tracking_status` label | - | same | AC4–AC7, AC29 |
| `Indikator` | `indicators[]` labels; `overdue_days` for `Terlambat N hari` | - | same | AC3, AC10, AC18, AC22, AC23 |
| `Keterangan` | `remark.text` in one line; a click opens a `Popover` with the full text (existing `RemarkCell`, shipment-arrival BR23) | - | same | shipment-arrival AC34 |
| `Tindakan` | `next_action` → button of the table above | navigation only | same; the target page checks its own key | AC8 |

Empty texts: `Belum ada PO terbuka.` (no row in the category); `Tidak ada PO yang cocok dengan
filter.` (card or category filter); `Tidak ada hasil untuk pencarian ini.` (search). Load failure:
`Daftar PO gagal dimuat.` with `Coba lagi`. Loading: skeleton rows in the table region and
skeleton cards (DS-M04).

## PO Tracking → tab `Riwayat`

The existing per-PO history list (`GET /?tab=history`), infinite (termin-tracking BR28). Membership
changes (BR1): `Selesai` and `Dibatalkan` POs only. A `Diterima Seluruhnya` PO that is not `Selesai`
is in `PO Terbuka`. The status filter offers `Selesai` and `Dibatalkan` (URL `status=completed` or
`status=cancelled`; the API gets `tracking_status`). A new column `Status Tracking` replaces
`Status PO`. Other columns and empty texts stay.

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Status filter | sends `tracking_status` = `COMPLETED` or `CANCELLED` | `GET /api/app/purchase/tracking?tab=history` | tracking read + category read | AC5, AC8 |
| `Status Tracking` | `tracking_status` label: `Selesai` (success), `Dibatalkan` (neutral) | same | same | AC5 |

## PO tracking detail `/purchase/tracking/$poSlug`

Floorplan: object page (unchanged frame: header, KPI tiles, sections `Item PO`, `Keterangan`,
`Riwayat Perubahan`). This slice adds the tracking status and indicators to the header, and two
sections after `Item PO`: `ETA` and `Pengiriman dan QC`. The header keeps no primary action
(DS-B01). The page has no shipment list (tracking 2026-12-13 change).

```wireframe
< Kembali ke Daftar
PO-A · Dipesan · Belum Dibayar · [Dalam Perjalanan] [Terlambat 2 hari] @primary
Supplier A · Impor
Item PO | ETA | Pengiriman dan QC | Keterangan | Riwayat Perubahan @muted

ETA                                                                  [Ubah ETA]
ETA Awal 10/01/2027 | ETA PO 18/01/2027 | ETA Terbaru 18/01/2027 | Selisih dari ETA Awal 8 hari lebih lambat
Riwayat ETA @muted
Revisi | ETA | Sumber | Alasan | Pengguna | Waktu @table
Awal | 10/01/2027 | PO | - | - | 02/01/2027
Revisi 1 | 15/01/2027 (dari 10/01/2027) | PO Tracking | Kendala produksi | rina | 05/01/2027 10:12
Revisi 2 | 18/01/2027 (dari 15/01/2027) | PO Tracking | Keterlambatan pengiriman | rina | 09/01/2027 08:30
ETA pengiriman | 25/01/2027 | Pengiriman BL-2027-0001 | - | rina | 11/01/2027 09:00
[Muat lebih banyak]

Pengiriman dan QC
┌ Alert (info) ──────────────────────────────────────────────────────────┐
│ 1 tindak lanjut REJECT menunggu keputusan Purchasing.        [Buka PO] │
└────────────────────────────────────────────────────────────────────────┘
Item | Dipesan | Belum Dikirim | Dalam Perjalanan | Diterima | Outstanding | Belum Diputuskan | HOLD | GOOD | REJECT | Belum Terpenuhi Baik @table
Botol 30 ml | 10.000 pcs | 2.000 | 1.000 | 7.000 | 3.000 | 0 | 500 | 6.000 | 500 | 4.000
Total pcs | 10.000 | 2.000 | 1.000 | 7.000 | 3.000 | 0 | 500 | 6.000 | 500 | 4.000
```

`Selisih dari ETA Awal` shows "Sesuai ETA Awal", "N hari lebih lambat", or "N hari lebih cepat";
it compares the latest ETA with the first ETA (BR7). The history lists entries oldest first. An entry
of a shipment names the shipment by its `No. Referensi / BL`, else `Tanpa referensi`. An entry from a
PO amend shows the source `Amend PO`. Only revisions get a number (`Revisi n`); the first ETA is
`Awal`; a first shipment ETA is `ETA pengiriman` without a number (BR8: a first set is not a revision).

`Ubah ETA` shows when `eta.can_revise` is true (BR22: tracking write, status `ORDERED` or
`PARTIALLY_RECEIVED`, Belum dikirim > 0). Otherwise the button is hidden (DS-O03); the section shows
`ETA PO tidak dapat diubah: semua kuantitas sudah dikirim.` when Belum dikirim = 0 on an open PO.

Permissions are split. Every ETA value (key facts, `Riwayat ETA`, `ETA saat ini` in the panel) is a
read: `purchase:tracking:read` + the PO category read. Only the revision action (`Ubah ETA`, `Simpan`,
`PUT /:poSlug/eta`) needs `purchase:tracking:write` as well.

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header status and indicators | `tracking_status`, `indicators[]`, `overdue_days` | `GET /api/app/purchase/tracking/:poSlug` | tracking read + category read | AC4–AC7 |
| ETA key facts | `eta.initial_eta_date`, `eta.po_eta_date`, `eta.latest_eta_date`, `eta.initial_delay_days` | same | same | AC11, AC12, AC26, AC28 |
| `Ubah ETA` (section action, outline) | opens the side panel; shown when `eta.can_revise` | - | `purchase:tracking:write` | AC11, AC27 |
| Riwayat ETA | `items[]`: `kind`, `revision_no`, `eta_date`, `previous_eta_date`, `source`, `shipment_reference`, `reason`, `actor_email`, `created_at`; `Muat lebih banyak` loads the next page | `GET /:poSlug/eta-history` | tracking read + category read | AC11, AC24, AC26, AC28 |
| Pengiriman dan QC table | per item: `net_ordered_qty`, `remaining_to_ship_qty`, `in_transit_qty`, `received_qty`, `supplier_open_qty`, `qc.undecided_qty`, `qc.hold_qty`, `qc.good_qty`, `qc.reject_qty`, `qc.good_shortfall_qty`; one total row per unit from `totals[]` | `GET /:poSlug` | same | AC2, AC3, AC21 |
| REJECT follow-up `Alert` | `pending_reject_followup_count`; `Buka PO` opens `/purchase/po/$slug`; hidden at 0 | same | same (the PO detail checks the `order` key) | AC6, AC23, AC34 |
| `PO Delivery` link (existing, per item) | unchanged | - | tracking read | - |

States of the new sections: `ETA` loads with the page (skeleton of the page). `Riwayat ETA` has its
own region: skeleton, `Riwayat ETA gagal dimuat.` with `Coba lagi`, empty `Belum ada ETA.` (a PO
without any ETA). `Pengiriman dan QC` comes with the detail.

The cancellation explanation groups the displayed ordered and cancelled quantities by unit.
This display-only sum never supplies a command or determines whether a shipment can proceed.
The API supplies each net quantity, the per-unit totals and all QC figures.

## `Ubah ETA` side panel

Floorplan: side panel (`Sheet` from the right, DS-F04). One layout. Footer `Batal` and `Simpan`
(DS-W01: an edit uses `Simpan`). No URL change. Labels sit above the fields (DS-O01).

```wireframe
Ubah ETA · PO-A @primary
ETA saat ini: 15/01/2027 @muted
ETA PO baru *  [ 18/01/2027 📅 ]
Alasan *  [ Keterlambatan pengiriman              ]   24/500 @muted
Riwayat ETA lama tetap tersimpan. ETA Awal 10/01/2027 tidak berubah. @muted
Batal | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `ETA saat ini` | `eta.po_eta_date` from the detail read; "Belum ada" when null | `GET /api/app/purchase/tracking/:poSlug` (read only) | `purchase:tracking:read` + category read (the panel itself opens only with `purchase:tracking:write`) | AC11 |
| `Lead time (hari)` | sends `lead_time_days` (integer 0–365; the panel shows `ETA PO baru: <PO date + days>`; changed by [shipment-eta-list](../shipment-eta-list/README.md) BR7, BR8) | `PUT /api/app/purchase/tracking/:poSlug/eta` | `purchase:tracking:write` + tracking read + category read | AC11, AC27 |
| `Alasan` | sends `reason` (1–500); required unless `eta.po_eta_date` is null (first set, BR8, BR19) | same | same | AC13 |
| Hidden | sends `idempotency_key` (new per panel open, kept for `Kirim Ulang`), `expected_version` (`eta.version`, 0 when no ETA row) | same | same | AB2 |
| `Simpan` | toast `ETA PO diubah.` (DS-W03), closes the panel, refetches the detail and the ETA history | same | same | AC11 |

Field messages: `Isi alasan perubahan ETA.` (missing reason, 422 at `reason`); the 422 messages at `lead_time_days` of [shipment-eta-list](../shipment-eta-list/README.md) `ui.md`. A 409 `ETA_NOT_REVISABLE` shows the server message in an `Alert`
at the top of the panel and keeps the fields (BR22). A 409 `STALE_VERSION` shows `ETA sudah diubah
pengguna lain. Muat ulang untuk melihat ETA terbaru.` with `Muat Ulang`. A lost answer uses DS-M07
(`Status penyimpanan belum pasti`, `Kirim Ulang` with the first key). A changed panel asks
`Buang perubahan?` before it closes (DS-O05).

## PO Delivery detail `/purchase/delivery/$poSlug`

Floorplan: object page (unchanged). The shipment cards change.

```wireframe
Kartu SH-01 · No. Referensi / BL: BL-2027-0001 · Kirim 05/01/2027 · ETA 19/01/2027 @primary
Dibuat ✓ Dikirim ✓ Di QC ✓ Tiba ○ | Dokumen QC QCI-… | Ubah
Packing List: packing-list.pdf [Lihat] [Unduh] @muted
Kartu SH-00 · Tanpa referensi · [PL Belum Ada] @primary
Surat Jalan (data lama): sj-0099.pdf [Lihat] [Unduh] @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Card reference | `reference` with the label `No. Referensi / BL`; `Tanpa referensi` when null | `GET /api/app/purchase/tracking/:poSlug/shipments` | tracking read + category read | AC19, AC20 |
| Packing List files | `documents[]` with `document_type` `PACKING_LIST`: `file_name`, `Lihat` (opens `url` in a new tab), `Unduh` (downloads `url`) | same (presigned `url`, existing) | same | AC33 |
| Legacy SJ files | `documents[]` with the Surat Jalan type, label `Surat Jalan (data lama)` | same | same | AC18 |
| `PL Belum Ada` pill | `missing_packing_list` (shipment before `Terima Fisik` without an active Packing List) | same | same | AC18 |

## Shipment sheet (changed)

Floorplan: side panel (existing). Changes only (BR10, BR11, BR13):

```wireframe
Tambah Pengiriman · PO-A @primary
Pengiriman @muted
Metode * | No. Referensi / BL
Tanggal Kirim * | Lama Pengiriman (hari) | ETA (dihitung)
Item @muted
Item PO | Kuantitas * | Satuan | Sisa dapat dikirim | Tujuan @table
Packing List * (min. 1 file) @primary
[ (format hint) · Pilih file ] (dashed drop zone: drag a file here, or press Pilih file) @muted
packing-list.pdf (x)
Tersimpan: sj-0099.pdf · Surat Jalan (data lama) (lihat)
Gudang tujuan *
Catatan (wajib jika Tanggal Kirim atau Lama Pengiriman diubah; menjadi alasan revisi ETA)
Batal | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `No. Referensi / BL` | `reference` (≤ 100, optional); hint `Isi nomor BL bila ada. Nomor ini bisa dicari di PO Tracking dan PO Delivery.` | `POST /api/app/purchase/tracking/:poSlug/shipments`, `PATCH .../shipments/:shipmentSlug` (multipart `payload`) | `purchase:tracking:write` | AC19, AC20 |
| `Packing List *` | new files sent as `packing_list_files` (1–5 with the stored ones); no `Jenis` select; every new file is a Packing List | same | + `qc:incoming:create` + PO category `receive` | AC15, AC16, AC32 |
| Stored legacy SJ files | read-only line `Surat Jalan (data lama)` with `lihat`; delete hidden | - | - | AC18 |
| Removed | `Nomor SJ`, `Tanggal SJ`, the `Jenis` select, the `Surat Jalan` choice | - | - | AC15 |
| `Catatan` | `note`; the server stores it as the reason of the shipment ETA revision | same | `purchase:tracking:write` | AC24 |
| Field error | 422 at `documents`: `Unggah minimal 1 file Packing List.` | - | - | AC16, AC18, AC32 |
| Locked after `Terima Fisik` | unchanged (shipment-arrival BR6); only Metode, `No. Referensi / BL`, and `Catatan` stay editable | - | - | AC14, AB5 |

## PO Delivery list `/purchase/delivery`

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Search placeholder | `Cari nomor PO / No. Referensi / BL`; sends `search` (unchanged API) | `GET /api/app/purchase/tracking/deliveries` | tracking read + category read | AC31 |
| Column `No. Referensi / BL` | `reference` (header renamed from `Referensi`) | same | same | AC31, AC35 |

## Permission matrix

All grants also need the read key of the PO category (tracking BR6, BR11). A system position passes
every check; it does not change this matrix.

| Action (permission) | Purchasing reader (`purchase:tracking:read`) | Purchasing writer (+ `purchase:tracking:write`) | Writer with QC upload (+ `qc:incoming:create` + category `receive`) | Warehouse (`qc:incoming:receive`) | Other PO category only |
|---|---|---|---|---|---|
| Open tab `PO Terbuka`, cards, `Riwayat` | allow | allow | allow | deny | deny |
| Open tracking detail, ETA history, QC quantities | allow | allow | allow | deny | deny (404) |
| `Ubah ETA` | deny (hidden) | allow (BR22 states) | allow (BR22 states) | deny | deny |
| Save a shipment (needs a Packing List, BR10) | deny | deny (hint, no upload control) | allow | deny | deny |
| Preview and download Packing List | allow | allow | allow | deny | deny |
| `Putuskan REJECT` target (PO detail) | link only | link only | link only | deny | deny |
| `Terima Fisik` (unchanged) | deny | deny | deny | allow | deny |

## List loading mode

| List | Mode | Page size | Reason |
|---|---|---|---|
| Tab `PO Terbuka` (new) | infinite, auto-load on scroll | 50 | user Q8 (BR24); same as `Produksi` and PO Delivery (termin-tracking BR28) |
| Tab `Riwayat` | infinite (unchanged) | 50 | termin-tracking BR28 |
| `Riwayat ETA` (detail section) | `Muat lebih banyak` button | 50 | a section list on an object page; no URL state |

## List state in URL

| List | URL keys | Notes |
|---|---|---|
| `/purchase/tracking` | `tab` (`open` default, `production`, `history`), `category`, `card` (`waiting_shipment`, `in_transit`, `upcoming_eta`, `overdue`, `partially_received`; tab `open` only), `status` (`completed`, `cancelled`; tab `history` only), `search` | A tab change clears `card` and `status`. An old link with `tab=active` opens `open`. `page` and `take` are stripped (FD04) |

## Forms

| Form | Schema | Fields | Server errors |
|---|---|---|---|
| `Ubah ETA` | `RequestPurchaseTrackingPoEtaDaysSchema` (`@erp/shared`; shipment-eta-list BR7) | `lead_time_days`, `reason`, hidden `idempotency_key`, `expected_version` | 422 `reason`, `lead_time_days`; 409 `ETA_NOT_REVISABLE`, `STALE_VERSION`, `IDEMPOTENCY_CONFLICT` |
| Shipment sheet | existing create and update schemas | drops `delivery_note_number`, `delivery_note_date`, the SJ kind | 422 `documents` (new path) |

## States

| Region | Empty | Loading | Error | Busy |
|---|---|---|---|---|
| Tab `PO Terbuka` table | the three empty texts above | skeleton rows and cards | `Daftar PO gagal dimuat.` + `Coba lagi` | next-page sentinel spinner |
| Cards | count 0 | skeleton cards | hidden with the list error | - |
| Section `ETA` | `Belum ada ETA.` | page skeleton | page error state | - |
| `Riwayat ETA` | `Belum ada ETA.` | skeleton lines | `Riwayat ETA gagal dimuat.` + `Coba lagi` | `Memuat...` on `Muat lebih banyak` |
| `Ubah ETA` panel | - | - | field error, `Alert` (409), DS-M07 uncertain state | `Menyimpan...`, close blocked |
| Section `Pengiriman dan QC` | `Belum ada item.` (never on a valid PO) | page skeleton | page error state | - |
