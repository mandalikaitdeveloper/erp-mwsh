# Payment by amount, Open PO estimate, PO Tracking and PO Delivery — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/purchase/po/`. Route:
`apps/web/src/app/(application)/purchase/po/$slug`. QA report: `docs/qa/<YYYY-MM-DD>-termin-tracking-s1.md`.

Scope of this file: slice S1 (BR1–BR13, implemented), slice S2 (BR14–BR20, BR29, BR30, planned) and slice S3
(BR21–BR28, planned) below. Slice S4 (BR31, BR32) has its screens in [notification/ui.md](../../notification/ui.md).

## Screen flow

```mermaid
flowchart LR
  detail["/purchase/po/$slug PO detail"] -->|"Catat Pembayaran"| pay{{"Catat Pembayaran dialog"}}
  pay -->|"Catat Pembayaran"| detail
  detail -->|"Batalkan Pembayaran (history row)"| cancel{{"Batalkan Pembayaran dialog"}}
  cancel -->|"Batalkan Pembayaran"| detail
  detail -->|"Ubah Termin (amend)"| amend{{"Amend payment terms"}}
  amend -->|"Simpan"| detail
```

Entry point: Purchasing or finance opens a PO from the PO list or the approval inbox.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po/$slug` | PO detail, card `Termin Pembayaran` | `purchase:po:<category>:read` | record payment, cancel payment (`purchase:po:<category>:pay`) | implemented |

## Elements

### PO detail → card `Termin Pembayaran`

Floorplan: object page section (the existing card). Task: Purchasing records each supplier transfer
as it appears in the bank, a few times per PO. The card has one header action. It is not the page
primary action (DS-B01): the button is `outline`.

```wireframe
Termin Pembayaran                                   [Catat Pembayaran] @outline
Total Termin Rp 3.000.000 | Dibayar Rp 600.000 | Sisa Rp 2.400.000 @muted
Termin 1  30%  Jatuh tempo 01/03/2027  Rp 600.000  Lunas  (Rencana Rp 1.000.000) @row
Termin 2  40%  Jatuh tempo 01/04/2027  Rp 1.400.000  Belum Dibayar  Disesuaikan @row
Termin 3  30%  Jatuh tempo 01/05/2027  Rp 1.000.000  Belum Dibayar @row
  Dokumen (n)  [Tambah dokumen] @muted
Riwayat Pembayaran @section
05/03/2027  Rp 600.000  Catatan  a@x  Aktif  [Batalkan Pembayaran] @row
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Catat Pembayaran` | - | → `Catat Pembayaran` dialog. Shown when the PO status is payable (BR11) and `payment_summary.remaining_amount` > 0 | `purchase:po:<category>:pay` | AC1, AC11 |
| Summary line | `payment_summary.total_amount`, `paid_amount`, `remaining_amount`, PO `currency` | - | `purchase:po:<category>:read` | AC1, AC7 |
| Term row | `index`, `percent_of_total`, `due_date`, `amount`, `paid_amount`, `planned_amount`, `status`; label `Lunas` (status `PAID`), `Dibayar Sebagian` (`UNPAID` and `paid_amount` > 0), `Belum Dibayar`; chip `Disesuaikan` when `amount` ≠ `planned_amount`; text `Rencana <planned_amount>` when they differ | - | `purchase:po:<category>:read` | AC1–AC4 |
| Term documents | existing (`documents`) | existing upload and delete | existing `*Document` keys | - |
| `Riwayat Pembayaran` row | `paid_on`, `amount`, `amount_idr` (non-IDR PO only), `note`, `created_by`, `status` (`Aktif` / `Dibatalkan`), `cancel_note`, `cancelled_by`, `cancelled_at`; legacy rows show `Termin n` | - | `purchase:po:<category>:read` | AC8, AC13 |
| `Batalkan Pembayaran` (row) | - | → `Batalkan Pembayaran` dialog. Shown on `Aktif` rows of a payable PO | `purchase:po:<category>:pay` | AC8 |
| Empty history | "Belum ada pembayaran." | - | read | - |

Removed: the `Bayar` and `Batalkan Pembayaran` buttons on each term row, and `PayTermDialog`
(`term-documents/pay-term-dialog.tsx`), `UnpayTermDialog` (`actions/unpay-term-dialog.tsx`).

### Dialog `Catat Pembayaran`

Dialog test (DS-F04): 3–4 fields, one object, no line items → dialog. The wireframe shows a partial
payment of 2.000 out of the 2.400 remaining (state of the card wireframe above).

```wireframe
Catat Pembayaran @title
Sisa pembayaran PO Rp 2.400.000 @muted
Nominal [ 2.000.000 ] [Bayar Lunas] @field
Tanggal Bayar [ 05/03/2027 ] @field
Catatan [ ............ ] @field
Pratinjau alokasi @section
Termin 2  Rp 1.400.000 -> Lunas @row
Termin 3  Rp 600.000 -> Dibayar Sebagian, sisa Rp 400.000 @row
Dokumen (opsional): Jenis | Judul | file @muted
[Batal] [Catat Pembayaran] @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Nominal` | sends `amount`; 2 decimals; above 0 | field error 422 at `amount` | pay | AC5, AC6 |
| `Bayar Lunas` | fills `amount` = `payment_summary.remaining_amount` | - | pay | AC7 |
| `Tanggal Bayar` | sends `paid_on`; default today (Asia/Jakarta); editable; not after today and not before the day the PO was created (A12) | field error 422 at `paid_on` | pay | AC1 |
| `Catatan` | sends `note` (optional, 0–500 characters) | - | pay | - |
| `Pratinjau alokasi` | per term touched: amount paid, new state, moved remainder; computed with the shared allocation function of `@erp/shared` on the loaded terms. Read-only; the server result decides | - | pay | AC1–AC4 |
| `Dokumen` (optional) | existing type, title, file; uploaded after the save to `recorded_payment.first_term_slug` of the response (Amendment 1) | existing `POST` term document | `*Document` key | - |
| `Catat Pembayaran` | sends `amount`, `paid_on`, `note`, `expected_version`, `idempotency_key` (one per dialog open) | `POST /api/app/purchase/po/:slug/payments` | pay | AC1–AC7, AB2 |
| `Batal` | - | closes the dialog | - | - |

Messages: success toast "Pembayaran dicatat". Busy text "Menyimpan...". 422 maps to the fields. 409
stale version: "PO sudah berubah. Muat ulang lalu catat lagi." and the detail refetches. Uncertain
outcome (DS-M07): title "Status penyimpanan belum pasti", text "Server belum memberi jawaban yang dapat
dibaca. Pilih Kirim Ulang untuk memastikan. Pembayaran tidak akan tercatat dua kali.", action `Kirim Ulang`
(same `idempotency_key` and payload). Close while uncertain asks "Tutup tanpa memastikan status?" —
"Periksa Riwayat Pembayaran sebelum mencatat lagi agar tidak ganda." with `Kembali` and `Tutup`.
Document upload failure after a saved payment: "Pembayaran sudah dicatat, tetapi dokumen gagal diunggah: <pesan>" with "Coba unggah lagi".

### Dialog `Batalkan Pembayaran`

```wireframe
Batalkan pembayaran Rp 600.000 tanggal 05/03/2027? @title
Termin dihitung ulang dari pembayaran yang tersisa. @muted
Catatan [ wajib ] @field
[Kembali] [Batalkan Pembayaran] @destructive
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Title | `amount`, `paid_on` of the row | - | pay | AC8 |
| `Catatan` | sends `note` (required, 1–500 characters) | field error 422 at `note` | pay | AC9 |
| `Batalkan Pembayaran` | sends `note`, `expected_version`, `idempotency_key` (one per dialog open; `Kirim Ulang` keeps it, DS-M07) | `POST /api/app/purchase/po/:slug/payments/:payment_slug/cancel` | pay | AC8 |

Success toast "Pembayaran dibatalkan".

### Dialog `Ubah Termin` (amend, existing)

| Element | Change | AC |
|---|---|---|
| Term row | Locked (amount, due date, position) when `paid_amount` > 0, not only when `status` is `PAID` | AC15 |
| `Termin Pembayaran` message (A13) | "Tagihan supplier baru lebih kecil dari nominal yang sudah dibayar." when the new payable is below the paid total, or "Termin terakhir yang belum dibayar harus lebih dari 0." when the absorbing term is 0 or below; `Simpan Perubahan` sends nothing while either shows | AC15 |

## Permission matrix

`<category>` is the PO category: `purchase:po:fragrance:pay`, `purchase:po:import:pay`, or
`purchase:po:local:pay` with the matching `...:read` key (`packages/shared/src/rbac/permissions.ts`).
The buttons show only for the key of the PO's own category (`<Can>`); the backend checks the same key.

| Action (permission) | Purchasing / finance (pay + read) | PO reader (read only) |
|---|---|---|
| See terms, summary, and payment history (`purchase:po:<category>:read`) | allow | allow |
| Record a payment (`purchase:po:<category>:pay`) | allow | deny |
| Cancel a payment (`purchase:po:<category>:pay`) | allow | deny |
| Upload a term document (`purchase:po:<category>:document`, existing) | allow when held | deny |

## List loading mode

No list screen in S1. The payment history is part of the PO detail response (no paging; a PO has few
payments).

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Catat Pembayaran | `amount`, `paid_on`, `note`, `expected_version`, `idempotency_key` | 422 → `amount`, `paid_on`, `note`; 409 → dialog message and refetch | implemented |
| Batalkan Pembayaran | `note`, `expected_version` | 422 → `note`; 409 → dialog message and refetch | implemented |

## States

- Card: the existing detail loading and error states apply.
- No terms: "Belum ada termin pembayaran." (existing). No payments: "Belum ada pembayaran.".
- PO not payable (draft, approval, cancelled): no `Catat Pembayaran` and no `Batalkan Pembayaran`.
- Fully paid PO: no `Catat Pembayaran`; history rows keep `Batalkan Pembayaran`.

## Slice S2 — Production start and Open PO estimate (implemented)

Feature code: `apps/web/src/features/purchase/po/` (list column, banner) and
`apps/web/src/features/purchase/tracking/` (production dialog, badge). No new route.

### Screen flow (S2)

```mermaid
flowchart LR
  list["/purchase/po?scope=open tab Terbuka"] -->|"Open PO"| detail["/purchase/po/$slug PO detail"]
  detail -->|"Catat Pembayaran"| pay{{"Catat Pembayaran dialog"}}
  pay -->|"saved"| banner["PO detail + banner Pembayaran tercatat"]
  banner -->|"Buka PO Tracking"| tdetail["/purchase/tracking/$poSlug"]
  tdetail -->|"Ubah Progres"| prod{{"Production dialog: start + days"}}
  prod -->|"Simpan"| tdetail
```

Entry point: Purchasing opens the tab `Terbuka`, or records a payment on the PO detail.

### PO list → tab `Terbuka`, column `Estimasi Selesai`

Floorplan: list report (existing). The document view of the tab `Terbuka` gains one column after
`Tanggal PO`. The item view keeps its `Estimasi Tiba` column. The other tabs do not show the column.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Estimasi Selesai` | `estimated_completion_date` (`dd/MM/yyyy`); "LT belum diisi" (muted) when it is null. The narrow-screen card of the same tab shows the same value (live QA S2 Q4) | `GET /api/app/purchase/po?scope=open` (existing list, additive field) | `purchase:po:<category>:read` | AC16, AC17 |

### PO detail → banner after a payment save (BR29)

Floorplan: object page (existing). The banner is a section status message (DS-M01 → `Alert`, variant `default`).
It shows inside the card `Termin Pembayaran`, under the card header and above the summary line, where the user saved the payment
(live QA S2 Q3: the page-top slot was out of view after the save).

```wireframe
┌ Alert ─────────────────────────────────────────────────────────────┐
│ Pembayaran tercatat. Cek PO Tracking produksi.  [Buka PO Tracking] [Tutup] │
└────────────────────────────────────────────────────────────────────┘
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Banner text | fixed text | - | `purchase:tracking:write` + `purchase:tracking:read` + `purchase:po:<category>:read` | AC35 |
| `Buka PO Tracking` | - | link to `/purchase/tracking/$poSlug` (the PO `slug`) | same | AC35 |
| `Tutup` | - | hides the banner | same | - |

Rules: the banner shows after a confirmed payment save in this page visit (the `Catat Pembayaran` success path),
only when the PO status is `ORDERED` or `PARTIALLY_RECEIVED`. It is page state: a reload or a new visit does not
show it. A replay of the same save shows it once. A user without the three keys sees no banner.

### PO tracking detail → item table and production dialog (BR15–BR18, BR30)

Floorplan: object page (existing `/purchase/tracking/$poSlug`). The `Produksi` cell of the item table shows the stage,
`Mulai <planned_start_date> · <production_days> hari · ETA <planned_finish_date>`, and the badge `Cek Produksi`
(warning tone) while `check_required` is true.

The production dialog stays a dialog (DS-F04: 7 fields, one group). It replaces the date input
`Estimasi Selesai` with a days input and a read-only estimate.

```wireframe
Progres Produksi Supplier — <RM name> @title
Dimulai otomatis dari pembayaran 05/03/2027. Periksa lalu simpan. @alert
Tahap Produksi [ Diproduksi supplier v ] @field
Mulai Produksi [ 05/03/2027 ] @field
Lama Produksi (hari) [ 31 ] @field
Estimasi Selesai  04/04/2027 @readonly
Mulai Aktual [ 05/03/2027 ] @field
Selesai Aktual [ ........ ] @field
Catatan Kendala [ ............ ] @field
Alasan Koreksi [ ............ ] (completed PO only) @field
[Batal] [Simpan] @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Auto-start note | shows while `check_required` is true: "Dimulai otomatis dari pembayaran <actual_start_date>. Periksa lalu simpan." | - | tracking write | AC36 |
| `Tahap Produksi` | `stage` (existing) | - | tracking write | - |
| `Mulai Produksi` | `planned_start_date` (existing field) | - | tracking write | AC21 |
| `Lama Produksi (hari)` | sends `production_days`; whole number 1–999; empty allowed | field error 422 at `production_days` | tracking write | AC21, AC22 |
| `Estimasi Selesai` | `planned_start_date` + `production_days`, computed in the form; read-only text, no date input; "-" when one is empty | - | tracking write | AC21 |
| `Mulai Aktual`, `Selesai Aktual` | `actual_start_date`, `actual_finish_date` (existing); `Selesai Aktual` is the production ATA (BR18) | - | tracking write | - |
| `Catatan Kendala`, `Alasan Koreksi` | `blocker_note`, `reason` (existing) | - | tracking write | - |
| `Simpan` | sends `idempotency_key`, `expected_revision`, `stage`, `planned_start_date`, `production_days`, `actual_start_date`, `actual_finish_date`, `blocker_note`, `reason`; clears `check_required` | `PUT /api/app/purchase/tracking/:poSlug/items/:poItemSlug/production` (changed) | tracking write + tracking read + category read | AC21, AC22, AC36 |

Messages: the existing production dialog messages stay (toast "Produksi disimpan", stale 409, field 422).
`Lama Produksi (hari)` error text: "Isi bilangan bulat 1 sampai 999.". `Lama Produksi (hari)` without `Mulai Produksi`:
"Isi Mulai Produksi terlebih dahulu." at `production_days`.

The change history card shows the auto-start row as "Produksi dimulai otomatis dari pembayaran" (operation
`AUTO_START`), actor = the payment actor.

### Permission matrix (S2)

| Action (permission) | Purchasing (tracking write + read + category read) | PO reader (category read only) |
|---|---|---|
| See `Estimasi Selesai` (`purchase:po:<category>:read`) | allow | allow |
| See the payment banner (tracking write + tracking read + category read) | allow | deny |
| See the `Cek Produksi` badge (tracking read + category read) | allow | deny |
| Save production with days (tracking write + tracking read + category read) | allow | deny |

## Slice S3 — PO Tracking (Production) and PO Delivery (implemented)

Feature code: `apps/web/src/features/purchase/tracking/` (both lists; delivery is a tracking read). Routes:
`apps/web/src/app/(application)/purchase/tracking/index.tsx` (changed) and
`apps/web/src/app/(application)/purchase/delivery/index.tsx` (new, thin).

### Screen flow (S3)

```mermaid
flowchart LR
  menu1["Menu: PO Tracking"] --> prodlist["/purchase/tracking tab Produksi"]
  prodlist -->|"tab Riwayat"| hist["/purchase/tracking tab Riwayat"]
  prodlist -->|"Ubah Progres (row)"| prod{{"Production dialog"}}
  prod -->|"Simpan"| prodlist
  prodlist -->|"PO number"| tdetail["/purchase/tracking/$poSlug"]
  hist -->|"PO number"| tdetail
  menu2["Menu: PO Delivery"] --> dlist["/purchase/delivery tab Dalam Perjalanan / Semua"]
  dlist -->|"PO number"| tdetail
  tdetail -->|"Ubah (shipment card)"| sheet{{"Shipment sheet: ship date + transit days"}}
  sheet -->|"Simpan"| tdetail
```

Entry point: Purchasing opens `PO Tracking` or `PO Delivery` from the Purchase menu. The PO detail link
`Lihat PO Tracking` keeps opening the tracking detail. Back from the tracking detail returns to the list and tab the
user came from; a direct entry returns to tab `Produksi` for an active PO and `Riwayat` otherwise.

### Screens (S3)

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/tracking` | PO Tracking: tab `Produksi` (per PO item, BR23) and tab `Riwayat` (per PO, existing history) | `purchase:tracking:read` + any PO category read | `Ubah Progres` (tracking write) | implemented (change) |
| `/purchase/delivery` | PO Delivery: one row per shipment, tabs `Dalam Perjalanan` and `Semua` | `purchase:tracking:read` + any PO category read | none (open the tracking detail) | implemented (new) |
| `/purchase/tracking/$poSlug` | PO tracking detail (existing); shipment sheet with transit days | same | existing | implemented (change) |

### PO Tracking → tab `Produksi`

Floorplan: list report (DS-F02): title, tabs, filter row, KPI tiles, table. No primary action.
List mode: infinite with auto-load (BR28), page size 50 (AC34). Search, category, and tab live in the URL; the page
does not (FD04).

```wireframe
PO Tracking
[Produksi] [Riwayat]
[Cari nomor PO / kode RM / nama RM] [Kategori] [Reset]
[PO Outstanding 2] [Item Outstanding 3] [Qty Outstanding 350 pcs · 2 L] [Supplier Outstanding 2] @kpi
Item Outstanding | 3 hasil
Nomor PO | Tanggal PO | Supplier | Kode RM | Nama RM | Qty Order | Qty Dikirim | Outstanding | Tahap | Status Timeline | Sisa Hari | [⋯]
PO-0012 | 01/03/2027 | Supplier A | RM-01 | Bahan A | 900 pcs | 600 pcs | -300 pcs | Diproduksi supplier [Cek Produksi] | Perlu Follow Up | 15 | [Ubah Progres]
(sentinel: next 50 rows load on scroll)
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Search | sends `search` (PO number, RM code, or RM name; trimmed, ≤ 100) | `GET /api/app/purchase/tracking/production-items` | tracking read + category read | AC26 |
| `Kategori` | sends `category` | same | same | AB4 |
| KPI tiles | `summary.po_count`, `summary.item_count`, `summary.outstanding_by_unit[]` (`unit`, `qty`, a positive value per unit), `summary.supplier_count`; over the filtered rows, not the loaded page | same | same | AC29 |
| `Nomor PO` (first column, bold) | `po.po_number`; opens `/purchase/tracking/$poSlug` | `GET /:poSlug` (existing) | same | AC26 |
| `Tanggal PO`, `Supplier` | `po.po_date`, `po.supplier.name` | - | same | AC26 |
| `Kode RM`, `Nama RM` | `rm.code`, `rm.name` | - | same | AC26 |
| `Qty Order`, `Qty Dikirim`, `Outstanding` | `net_ordered_qty`, `shipped_qty`, `outstanding_qty` (negative) with `unit`; right-aligned | - | same | AC26, AC27 |
| `Tahap` | `production.stage` label; badge `Cek Produksi` (warning) while `production.check_required` | - | same | AC36 |
| `Status Timeline` | `timeline_status` label: `Selesai` (success), `Terlambat` (warning), `Belum Mulai` (neutral), `Hampir Selesai` (warning), `Perlu Follow Up` (info), `Dalam Produksi` (info); "-" when null. A finished item adds `finish_status`: "Selesai · Tepat waktu" (success), "Selesai · Terlambat N hari" (warning), "Selesai · Lebih cepat N hari" (success) | - | same | AC25, AC46 |
| `Sisa Hari` | `days_left` (negative when late); "-" when null | - | same | AC25 |
| `Ubah Progres` (row button) | opens the production dialog of S2 with the row `production` and `po_item.slug`; shown when `can_edit_production` | `PUT /:poSlug/items/:poItemSlug/production` | tracking write + tracking read + category read | AC36 |

Empty text: "Tidak ada item outstanding." (no rows); "Tidak ada item yang cocok dengan filter." (filter or search).
Load failure: "Daftar item outstanding gagal dimuat." with `Coba lagi`. After a production save the list and the
summary refetch.

### PO Tracking → tab `Riwayat`

The existing per-PO history list (`GET /?tab=history`), unchanged columns. It changes from paged to infinite with
auto-load (BR28), page size 50. The tab `Aktif` per PO is removed from the screen (user 2026-12-11). Empty texts
stay ("Belum ada riwayat PO", "Tidak ada PO yang cocok dengan filter", "Tidak ada hasil untuk pencarian ini").

### PO Delivery

Floorplan: list report (DS-F02). No primary action. List mode: infinite with auto-load, page size 50.

```wireframe
PO Delivery
[Dalam Perjalanan] [Semua]
[Cari nomor PO / referensi] [Kategori] [Reset]
Pengiriman | 12 hasil
Nomor PO | Supplier | Metode | Referensi | Tanggal Kirim | Lama Kirim | ETA | ATA | Ketepatan | Status
PO-0012 | Supplier A | Laut (SEA) | BL-778 | 01/03/2027 | 35 hari | 05/04/2027 | - | 2 hari | Terlambat
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tabs | sends `tab` = `in_transit` (default) or `all` | `GET /api/app/purchase/tracking/deliveries` | tracking read + category read | AC33 |
| Search, `Kategori` | sends `search` (PO number or shipment reference), `category` | same | same | AB4 |
| `Nomor PO` (first column, bold) | `po.po_number`; opens `/purchase/tracking/$poSlug` | `GET /:poSlug` (existing) | same | AC33 |
| `Supplier`, `Metode`, `Referensi` | `po.supplier.name`, `transport_method` label, `reference` | - | same | AC33 |
| `Tanggal Kirim`, `Lama Kirim`, `ETA`, `ATA` | `shipped_on`, `transit_days` ("<n> hari"; "-" when null), `eta_date` ("ETA belum diisi" when null), `arrived_on` | - | same | AC30, AC33 |
| `Ketepatan` | arrived: `arrival_status` with `arrival_deviation_days` → "Tepat waktu" (success), "Terlambat N hari" (warning), "Lebih cepat N hari" (success); shipped without ATA and past the ETA: "Terlambat N hari" from `late_days` (warning); else "-" | - | same | AC33, AC47, AC48 |
| `Status` | `status` label: `Belum Dikirim` (neutral), `Dalam Perjalanan` (info), `Terlambat` (warning), `Tiba` (success) | - | same | AC33 |

Empty text: "Tidak ada pengiriman dalam perjalanan." (tab `Dalam Perjalanan`), "Belum ada pengiriman." (tab `Semua`),
"Tidak ada pengiriman yang cocok dengan filter." Load failure: "Daftar pengiriman gagal dimuat." with `Coba lagi`.

### Shipment sheet → transit days (BR26)

The existing sheet replaces the `ETA` date input with `Lama Pengiriman (hari)` and a read-only `ETA`.

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Tanggal Kirim` | `shipped_on` (existing) | - | tracking write | AC30 |
| `Lama Pengiriman (hari)` | sends `transit_days`; whole number 0–365; empty allowed; needs `Tanggal Kirim` | field error 422 at `transit_days` | tracking write | AC30, AC31 |
| `ETA` | `shipped_on` + `transit_days`, computed in the form; read-only, no date input. A shipment saved before the release with `transit_days` null shows its stored `eta_date` with "(data lama)" | - | tracking write | AC30, AC32 |
| `Simpan` | create and update send `transit_days`, never `eta_date` | `POST /:poSlug/shipments`, `PATCH /:poSlug/shipments/:shipmentSlug` (changed) | tracking write + tracking read + category read | AC30, AC31 |

Error text at `transit_days`: "Isi bilangan bulat 0 sampai 365." and "Isi Tanggal Kirim terlebih dahulu.".

### PO tracking detail → finish and arrival status (BR33, BR34)

The `Produksi` cell of the item table adds the finish status after the ATA ("Selesai Aktual <date> · Terlambat 3 hari"). The shipment
card adds the arrival status next to the ATA. Both use the shared function on the detail data (`planned_finish_date` with
`actual_finish_date`; `eta_date` with `arrived_on`); the detail response does not change.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Production finish status | ATA − ETA of the production row; labels as BR33 | - | tracking read + category read | AC46 |
| Shipment arrival status | ATA − ETA of the shipment; labels as BR34 | - | tracking read + category read | AC47 |

### Amendment S3-B — production and shipment without a calendar (BR35)

Supersedes the date inputs of the production dialog (S2) and the shipment sheet (S3) above.

```wireframe
Progres Produksi Supplier — <RM name> @title
Dimulai otomatis dari pembayaran 05/03/2027. Periksa lalu simpan. @alert
Tahap Produksi [ Diproduksi supplier v ] @field
Mulai Produksi  05/03/2027 (dari pembayaran) @readonly
Lama Produksi (hari) [ 30 ] @field
Estimasi Selesai  04/04/2027 @readonly
Selesai Aktual  —        [Tandai Selesai] @action
Catatan Kendala [ ............ ] @field
[Batal] [Simpan] @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Mulai Produksi` | `planned_start_date` as text; "Mulai saat disimpan" when empty | - | tracking write | AC49, AC50 |
| `Lama Produksi (hari)` | sends `production_days` (1–999) | `PUT …/production` | tracking write | AC49 |
| `Estimasi Selesai` | start (or today when empty) + days, text | - | tracking write | AC49 |
| `Tandai Selesai` | shown while `actual_finish_date` is empty and the item is started; sends `finished: true` | `PUT …/production` | tracking write | AC51 |
| `Selesai Aktual` + `Batalkan Selesai` | `actual_finish_date` as text with the BR33 status; `Batalkan Selesai` sends `finished: false` | `PUT …/production` | tracking write | AC51 |
| Shipment `Tanggal Kirim` | date input (`DatePickerForm`), sends `shipped_on`; create default today (Asia/Jakarta); max today, min the PO date; edit: the stored date, editable until `Terima Fisik` (then text); a change needs `Catatan` | `POST`/`PATCH …/shipments` | tracking write | AC59, AC60, AC61 (BR39, implemented in S4-2b T43, T44; supersedes AC53 "no date input") |
| Shipment `Lama Pengiriman (hari)` | sends `transit_days` (0–365); ETA text = ship date + days | `POST`/`PATCH …/shipments` | tracking write | AC53 |

The production dialog has no `Mulai Aktual` field: the actual start equals the start.

### Amendment S3-C — per-item shipment and required documents (BR36–BR38)

Supersedes the header action `Tambah Pengiriman` of `docs/modules/purchase/tracking/ui.md`.

```wireframe
Item PO
| Item | Dipesan | Dikirim | Produksi Supplier                          | @table
| A10M | 5000    | 0       | SIAP KIRIM · Selesai · Tepat waktu [✎][Kirim] |
| B20  | 300     | 0       | DIPRODUKSI SUPPLIER · ETA 11 Jan 2027 [✎]      |
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item row `Kirim` | shown when `actual_finish_date` is set and `shippable_qty` > 0 on a writable active PO, and the user holds the document keys (category `receive` + `qc:incoming:create`, `useTrackingDocumentAccess.canSend`) | opens the shipment sheet with the item at `shippable_qty` | tracking write | AC58 |
| Sheet item table | finished items with `shippable_qty` > 0; an unfinished item is not listed | `POST …/shipments` | tracking write | AC56, AC58 |
| Sheet `Dokumen` | required: at least one file; field error "Lampirkan minimal 1 dokumen untuk dikirim ke QC." before submit and from the 422 | `POST`/`PATCH …/shipments` | tracking write | AC54, AC55 |
| Sheet `Gudang Tujuan` | required (BR36) | same | tracking write | AC54 |

The header keeps no `Tambah Pengiriman`. The `Pengiriman` tab keeps `Ubah` and `Lihat` on saved shipments.

### Menu (S3)

The Purchase menu has two entries with the same gate (`sidebar.config.ts:353-360`): `PO Tracking` →
`/purchase/tracking` and `PO Delivery` → `/purchase/delivery` (BR28).

### Permission matrix (S3)

| Action (permission) | Purchasing (tracking write + read + category read) | Tracking reader (tracking read + category read) | PO reader without tracking read |
|---|---|---|---|
| See PO Tracking tabs and totals | allow | allow | deny |
| See PO Delivery | allow | allow | deny |
| `Ubah Progres` from a row | allow | deny | deny |
| Save a shipment with transit days | allow | deny | deny |

Rows and totals include only PO of the categories the user can read (AB4).

### List loading mode

| Screen | Mode | Page size | Source |
|---|---|---|---|
| PO Tracking tab `Produksi` | infinite, auto-load | 50 | BR28, AC34 |
| PO Tracking tab `Riwayat` | infinite, auto-load | 50 | BR28 |
| PO Delivery (both tabs) | infinite, auto-load | 50 | BR28 |
| PO list tab `Terbuka` | unchanged (infinite) | unchanged | - |

The three new infinite lists are page-based (`withListWindow`, `nextListPage`). They stop at the list window
(`MAX_LIST_WINDOW` = 10 000 rows, 200 pages of 50, `packages/shared/src/lib/boundary.ts:90`, `:146-150`). At the window
end the list shows the existing info text of `isListWindowCapped` (`data-table-pagination.tsx:36`): use search or a
filter to see the other rows. The KPI totals always cover every filtered row.

## Amendment PU5 (planned (`docs/plans/2026-12-28-purchase-payment.md`))

Owner of the design: [purchase/payment ui.md](../payment/ui.md). Changes to S1 screens:

| Element | Change | AC | Status |
|---|---|---|---|
| PO detail → card `Termin Pembayaran` → `Tambah dokumen` | opens the side panel `Tambah Dokumen` instead of the dialog (`term-document-upload-dialog.tsx` is replaced; DS-F04 deviation `docs/DESIGN.md:943`). Fields `Nomor Invoice` and `Tanggal Invoice` show for `Invoice Supplier`; DS-M07 `Kirim Ulang` with one `idempotency_key` per panel open (`docs/DESIGN.md:949`) | payment AC27, AC28 | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| Dialog `Catat Pembayaran` → `Dokumen` | type `Invoice Supplier` shows `Nomor Invoice` and `Tanggal Invoice`; the upload sends `idempotency_key` (one per document draft; "Coba unggah lagi" keeps it). The dialog container and its other fields do not change | payment AC27, AC28 | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| Dialog `Catat Pembayaran` entry | also opened from the Purchase Payment page (tab `Termin`, row button); the page loads the PO detail first | payment AC11, AC19, AC25 | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| Permission matrix | unchanged keys; the upload row now names the side panel | – | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
