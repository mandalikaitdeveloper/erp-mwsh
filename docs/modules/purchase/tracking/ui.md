# Purchase Order Tracking UI

Status: implemented. [Approved plan](../../../plans/2026-11-18-purchase-order-tracking.md).

## Screen flow

```mermaid
flowchart LR
  A["Purchase menu: Pelacakan PO"] --> B["Pelacakan PO · Aktif / Riwayat"]
  P["PO detail: Lihat Pelacakan"] -->|"ORDERED or PARTIALLY_RECEIVED: active; RECEIVED or CANCELLED: history"| C["PO tracking detail"]
  B -->|"Open PO"| C
  C -->|"Edit progress"| D["Production progress dialog"]
  C -->|"Add or edit shipment"| E["Shipment sheet"]
  D -->|"Save or close"| C
  E -->|"Save or close"| C
  C -->|"Back to list"| B
```

Authorized readers enter from Purchase or from `Lihat Pelacakan` on a trackable PO detail. The PO link opens Aktif for ORDERED and PARTIALLY_RECEIVED, and Riwayat for RECEIVED and CANCELLED. Writers use the same detail page. Preserve the list search and page when returning from detail.

## Pelacakan PO

List report at `/purchase/tracking`. Use server-side pagination for both tabs, as approved at Ready. Keep the tab, category, status, search and paging in the URL. Use the PO number as the first column and detail link. Search by PO number. Apply the category and status filters to the current tab.

Show `Perlu Tindak Lanjut` on Aktif. When the tab changes, clear a status filter that belongs to the previous tab and return to the first page.

```wireframe
Pelacakan PO
[Aktif] [Riwayat]
[Cari nomor PO] [Kategori] [Status] [Reset]
Daftar PO | Jumlah hasil
Nomor PO | Supplier | Kategori | Status PO | Status Pembayaran | Perlu Tindak Lanjut
[Halaman sebelumnya] [Halaman berikutnya]
```

| Element | Shows or sends | Action | Endpoint | Permission | AC |
| --- | --- | --- | --- | --- | --- |
| Menu and list | Authorized PO rows, supplier, category, status, payment state and follow-up flag | Open, switch tab, search, filter or page | `GET /` | Tracking read + category read | AC1, AC7, AC9, AC15–AC17, AC20, AC26–AC27, AC35–AC36, AC39 |
| PO number | PO number and supplier | Open tracking detail | `GET /:poSlug` | Tracking read + category read | AC1, AC20 |

Empty text depends on the state: `Belum ada PO aktif`, `Belum ada riwayat PO`, `Tidak ada PO yang cocok dengan filter`, or `Tidak ada hasil untuk pencarian ini`. On a load failure, show `Daftar PO gagal dimuat` with `Coba lagi`. Show a skeleton in the list region while loading.

## PO tracking detail

Object page at `/purchase/tracking/$poSlug`. The header identifies the PO and carries one primary action, `Tambah Pengiriman`, for a writable active PO. Use the same layout for active, completed and cancelled POs. An authorized writer can correct existing tracking on completed POs from the relevant row. Display `Riwayat tracking belum tersedia` for old POs with no tracking data. Show the live PO and receipt fields in that case.

```wireframe
← Kembali ke Daftar
PO-001 | Status PO | Status Pembayaran             [Tambah Pengiriman]
Supplier · Kategori
[Item PO] [Pengiriman] [Riwayat Perubahan]

Total KG
[Dipesan] [Dikirim] [Sisa Kirim] [Diterima]

Item PO
┌ Card ─────────────────────────────────────────────────────────┐
│ Item | Produksi | Dipesan | Dikirim | Sisa Kirim | Diterima   │
└────────────────────────────────────────────────────────────────┘

Pengiriman
┌ Card ─────────────────────────────────────────────────────────┐
│ Metode | Referensi | Tanggal Kirim | ETA | Tanggal Tiba | Status │
└────────────────────────────────────────────────────────────────┘

Riwayat Perubahan
┌ Card ─────────────────────────────────────────────────────────┐
│ Waktu | Pengguna | Perubahan | Catatan                        │
└────────────────────────────────────────────────────────────────┘
```

Show one KPI group for each unit. Use four tiles per group: `Dipesan`, `Dikirim`, `Sisa Kirim` and `Diterima`.
Keep each table in its section card. Show `Dikirim` with the info tone, `Tiba` with success, and `Terlambat` with warning.
Format dates in the change history as `23 Nov 2026`. Hide the technical `revision` value.

| Element | Shows or sends | Action | Endpoint | Permission | AC |
| --- | --- | --- | --- | --- | --- |
| PO header and items | PO metadata, scoped capabilities, unit and ordered, shipped, remaining, received and excess quantities | Review totals and open production form | `GET /:poSlug` | Tracking read + category read | AC1, AC4–AC5, AC9–AC10, AC14, AC23, AC25, AC37, AC40 |
| Shipments | Shipment items, quantities, transport, reference, confirmation, ETA and arrival | Page older shipments or open a shipment | `GET /:poSlug/shipments` | Tracking read + category read | AC3, AC6, AC11, AC13, AC31, AC38, AC42 |
| Change history | Timestamp, actor, old and new values, reason | Page older changes | `GET /:poSlug/changes` | Tracking read + category read | AC28–AC30, AC38 |
| Production dialog | Status, start date, expected finish, actual finish, blocker, correction reason | `Simpan` | `PUT /:poSlug/items/:poItemSlug/production` | Tracking write + tracking read + category read | AC8, AC18, AC21, AC28–AC29, AC41 |

Each section has its own loading and retry state. A stale save shows `Data sudah berubah. Muat ulang sebelum menyimpan lagi.` Preserve the attempted input until the user reloads or closes the form. Show field validation at the field and successful saves in a toast.

## Shipment sheet

Open a right-side sheet from the PO tracking detail. Do not change the URL. Use one layout for new, edit, correction and read-only modes. Keep the header and footer visible. Scroll the form body. Use `Simpan` in the footer in writable modes and `Tutup` in read-only mode.

Use a select for Metode. Offer `Laut (SEA)`, `Udara (AIR)`, `Darat (Truk ekspedisi)`, `Kurir`, `Diambil sendiri` and `Lainnya`. Show a text input for `Lainnya`. Keep a saved value outside the options as `Lainnya` with its text. Explain Tanggal Kirim and ETA below their fields.

Use the PO Item data for selection. Require the correction reason on a completed PO. ~~Require an over-shipment reason when a write adds or changes confirmed quantity and exceeds net ordered.~~ Since BR31 the sheet shows "Sisa dapat dikirim" per item (`shippable_qty`, this shipment's saved quantity added back when editing) and a 422 `items.<n>.quantity` lands on that quantity field; there is no over-shipment reason. `Tambah Pengiriman` shows only when an item has `shippable_qty` above 0 (BR32). Ask `Buang perubahan?` before closing a changed draft. Block close while saving. Close after a successful save.

```wireframe
Tambah Pengiriman · PO-001
Metode | Referensi
Tanggal Kirim | ETA
Item PO | Kuantitas | Satuan | Sisa dapat dikirim
Catatan (correction mode only)
[Batal] [Simpan]
```

| Element | Shows or sends | Action | Endpoint | Permission | AC |
| --- | --- | --- | --- | --- | --- |
| Shipment | PO metadata, item options, shipment fields, version and capabilities | Open and review in a sheet | `GET /:poSlug` and `GET /:poSlug/shipments/:shipmentSlug` | Tracking read + category read | AC11, AC20, AC32, AC42 |
| New shipment | Transport, reference, dates and selected PO Item quantities | `Simpan` | `POST /:poSlug/shipments` | Tracking write + tracking read + category read | AC2–AC3, AC11–AC12, AC22–AC25, AC33 |
| Existing shipment | Changes to dates, transport, reference and quantities, plus required reason | `Simpan` | `PATCH /:poSlug/shipments/:shipmentSlug` | Tracking write + tracking read + category read | AC8, AC13, AC19, AC28–AC29, AC32, AC34 |

## Permission matrix

All grants refer to the PO's category. The ERP system position follows the existing permission policy.

| Actor | Open tracker, list/detail and history | Add tracking to active PO | Edit active tracking | Correct completed PO tracking | Change cancelled PO tracking | Export tracker |
| --- | --- | --- | --- | --- | --- | --- |
| PO reader alone | deny | deny | deny | deny | deny | deny |
| Matching PO category + tracking reader | allow | deny | deny | deny | deny | deny |
| Matching PO category + tracking reader + Purchasing tracking writer | allow | allow | allow | allow | deny | deny |
| Tracking grants with a different PO category | deny | deny | deny | deny | deny | deny |
| ERP system position | allow | allow | allow | allow | deny | deny |

Hide the menu when the user lacks tracking read or any PO category read. Enforce grants in the route guard and every API request. Use API capability flags for actions whose availability depends on PO state.
