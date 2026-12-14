# Purchase Order Tracking UI

Status: implemented. [Approved plan](../../../plans/2026-11-18-purchase-order-tracking.md).
Mutation outcome states for the shipment sheet: implemented ([plan](../../../plans/2026-11-25-mutation-outcome-states.md),
[ADR 0015](../../../architecture/0015-mutation-outcome-states.md)). `MO-ACn` below refers to the `ACn` rows of that plan.

## Screen flow

```mermaid
flowchart LR
  A["Purchase menu: PO Tracking"] --> B["PO Tracking · Aktif / Riwayat"]
  P["PO detail: Lihat PO Tracking"] -->|"ORDERED or PARTIALLY_RECEIVED: active; RECEIVED or CANCELLED: history"| C["PO tracking detail"]
  B -->|"Open PO"| C
  C -->|"Edit progress"| D["Production progress dialog"]
  C -->|"Add or edit shipment"| E["Shipment sheet"]
  D -->|"Save or close"| C
  E -->|"Save or close"| C
  E -->|"Close while the outcome is uncertain"| F["Tutup tanpa memastikan status?"]
  F -->|"Tutup"| C
  F -->|"Batal"| E
  C -->|"Back to list"| B
```

Authorized readers enter from Purchase or from `Lihat PO Tracking` on a trackable PO detail. The PO link opens Aktif for ORDERED and PARTIALLY_RECEIVED, and Riwayat for RECEIVED and CANCELLED. Writers use the same detail page. Preserve the list search and page when returning from detail.

## PO Tracking

List report at `/purchase/tracking`. Use server-side pagination for both tabs, as approved at Ready. Keep the tab, category, status, search and paging in the URL. Use the PO number as the first column and detail link. Search by PO number. Apply the category and status filters to the current tab.

Show `Perlu Tindak Lanjut` on Aktif. When the tab changes, clear a status filter that belongs to the previous tab and return to the first page.

```wireframe
PO Tracking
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

Object page at `/purchase/tracking/$poSlug`. The header identifies the PO. (Termin-tracking BR38 replaced the header action `Tambah Pengiriman` with the per-item `Kirim`; see `../termin-tracking/ui.md` Amendment S3-C.) Before that amendment the header carried one primary action, `Tambah Pengiriman`, for a writable active PO. Use the same layout for active, completed and cancelled POs. An authorized writer can correct existing tracking on completed POs from the relevant row. Display `Riwayat tracking belum tersedia` for old POs with no tracking data. Show the live PO and receipt fields in that case.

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

**Saved, refresh failed (MO-BR9).** After a confirmed shipment save, the detail refreshes the tracking reads.
When that refresh fails, the Pengiriman section shows a warning `Alert`: `Pengiriman tersimpan. Data terbaru gagal dimuat.`
with `Muat Ulang`. No error toast shows. While this notice shows, the page-level `Data terbaru gagal dimuat. Data yang
tampil bisa sudah berubah.` notice stays hidden: one message for one failure. A successful `Muat Ulang` removes the
notice; a failed one keeps it. The notice belongs to the detail page, not to the sheet that closed.

```wireframe
Pengiriman
┌ Alert (warning) ──────────────────────────────────────────────┐
│ Pengiriman tersimpan. Data terbaru gagal dimuat. [Muat Ulang] │
└───────────────────────────────────────────────────────────────┘
┌ Card ─────────────────────────────────────────────────────────┐
│ Metode | Referensi | Tanggal Kirim | ETA | Tanggal Tiba | Status │
└────────────────────────────────────────────────────────────────┘
```

| Element | Shows or sends | Action | Endpoint | Permission | AC |
| --- | --- | --- | --- | --- | --- |
| Saved, refresh failed notice | The fixed text; the saved shipment is not named | `Muat Ulang` refetches the active tracking reads | `GET /:poSlug`, `GET /:poSlug/shipments`, `GET /:poSlug/changes` | Tracking read + category read | MO-AC12–MO-AC14 |

**Pending save (MO-BR15).** While the shipment sheet has a pending save with an uncertain outcome and the
sheet is closed by a terminal read, the detail shows a warning `Alert` at the top of the page:
`Status penyimpanan pengiriman belum pasti.` with `Buka Form`. `Buka Form` opens the shipment sheet in the uncertain
state, also when `Tambah Pengiriman` is hidden because no `shippable_qty` is left. On the denial screen of a terminal
read, the same `Alert` shows under the denial text, without PO data, with `Periksa Akses`. `Periksa Akses` refetches
the PO detail; the page stays mounted, so the pending save stays. The `Alert` goes away when the save resolves, the
user confirms `Tutup`, or the identity changes. The page holds the save from the moment it is sent, so the `Alert`
also shows while a save is still running after the sheet closed; then `Buka Form` opens the sheet in its saving state
(`Menyimpan...`, no `Kirim Ulang`, no close-and-drop) until the answer arrives. While a pending save exists,
`Tambah Pengiriman` stays hidden and every other shipment opens read-only (`Lihat`, footer `Tutup`).
When the server rejected the first send with a confirmed failure (for example 422) while no sheet was open, the page
`Alert` shows `Penyimpanan pengiriman ditolak. Buka form untuk melihat alasannya.` with `Buka Form` instead; the
opened sheet shows the failure at its fields or at form level and releases the save. The denial screen shows the same
text without PO data, with `Periksa Akses` (user, CODE review r4 follow-up). When the opened sheet cannot load the
shipment data (its load error shows, for example a shipment read 404), it shows
`Penyimpanan pengiriman ditolak. Alasannya tidak dapat ditampilkan karena data pengiriman belum dapat dimuat.` with
`Tutup`, which releases the save so the page does not stay locked (user, CODE review r5). A field rejection on a sheet
that renders read-only shows at form level.

```wireframe
← Kembali ke Daftar
┌ Alert (warning) ──────────────────────────────────────────────┐
│ Status penyimpanan pengiriman belum pasti.     [Buka Form]    │
└───────────────────────────────────────────────────────────────┘
PO-001 | Status PO | Status Pembayaran
...

Denial screen (terminal read):
PO tidak ditemukan atau Anda tidak memiliki akses   [Kembali ke daftar]
┌ Alert (warning) ──────────────────────────────────────────────┐
│ Status penyimpanan pengiriman belum pasti.   [Periksa Akses]  │
└───────────────────────────────────────────────────────────────┘
```

| Element | Shows or sends | Action | Endpoint | Permission | AC |
| --- | --- | --- | --- | --- | --- |
| Pending save notice | The fixed text; no PO data on the denial screen | `Buka Form` opens the sheet; `Periksa Akses` refetches the detail | `GET /:poSlug` | Tracking read + category read | MO-AC21, MO-AC24 |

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

### Uncertain save outcome

Source: plan `2026-11-25-mutation-outcome-states` BR1–BR13 and BR15, ADR 0015. The sheet uses the shared outcome layer for
new and existing shipments.

- **Uncertain.** The save got no readable answer: a lost connection, an aborted request, a 5xx without a domain code,
  an unreadable 2xx body, or a session check that failed after the send. The sheet stays open. The fields become
  read-only. A warning `Alert` at the top of the body shows the title `Status penyimpanan belum pasti`, the body
  `Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.`,
  and `Periksa Data`. The footer shows `Batal` and the primary `Kirim Ulang` in place of `Simpan`.
- **Kirim Ulang** sends the first payload with the first idempotency key. The backend replays a committed save or runs
  the save once. A confirmed success closes the sheet as a normal save. A rejection with an exclusive post-replay code
  unlocks the form and shows the failure as for a first save; every other rejection keeps this state (see "Other
  rejections of Kirim Ulang" below). A new uncertain answer keeps this state. `Menyimpan...` shows while it runs.
- **Periksa Data** refetches the PO detail and the shipment list (`GET /:poSlug`, `GET /:poSlug/shipments`); an edit
  also refetches the shipment. The sheet stays open and read-only. A failed refetch, or one that stays paused offline,
  shows `Data terbaru gagal dimuat. Coba lagi.` in the `Alert` and keeps both actions.
- **Identity changed.** When the session identity changes after the send, the `Alert` body becomes
  `Sesi berubah. Muat ulang halaman.` and `Kirim Ulang` leaves the footer. A replay under another identity would run
  as a new save (the key is scoped per actor).
- **Access lost.** When `Kirim Ulang` gets 401, 403, or 404, the `Alert` body shows the answer (`PO tidak ditemukan atau
  Anda tidak memiliki akses` for 403 and 404) and `Kirim Ulang` leaves the footer.
- **Other rejections of Kirim Ulang.** Only a tracking code that the command alone raises after its replay check
  (for example `STALE_VERSION`) unlocks the form, as a failed first save does. The generic 422 `VALIDATION_ERROR` does
  not unlock it: the route validator raises the same code before the replay check. A 429 shows the server message and
  keeps `Kirim Ulang`. Any other rejection shows its message in the `Alert` and keeps the uncertain state.
- **Terminal read while uncertain.** When a read of the detail gets 401, 403, or 404, the detail hides the PO and the
  sheet as today. The PO tracking detail keeps the pending save in memory and shows the pending-save `Alert` (above)
  on the denial screen, without PO data, with `Periksa Akses`. A navigation away, a page reload, or an identity change
  drops the pending save.
- **Close.** `Batal`, the close button, and Escape ask `Tutup tanpa memastikan status?` with
  `Periksa daftar pengiriman sebelum menyimpan lagi agar tidak ganda.` and `[Batal] [Tutup]`. `Tutup` closes the sheet
  and drops the pending save. The next open starts a new draft with a new key. This dialog replaces `Buang perubahan?`
  while the outcome is uncertain.
- **Saved, refresh failed.** A confirmed save closes the sheet with the success toast even when the refresh fails.
  The detail page shows the notice of the PO tracking detail section above.

```wireframe
Tambah Pengiriman · PO-001
┌ Alert (warning) ─────────────────────────────────────┐
│ Status penyimpanan belum pasti                       │
│ Server belum memberi jawaban yang dapat dibaca.      │
│ Pilih Kirim Ulang untuk memastikan. Data tidak akan  │
│ tersimpan dua kali.                                  │
│ [Periksa Data]                                       │
└──────────────────────────────────────────────────────┘
Metode | Referensi                     (read-only)
Tanggal Kirim | ETA                    (read-only)
Item PO | Kuantitas | Satuan | Sisa dapat dikirim (read-only)
[Batal] [Kirim Ulang]
```

| Element | Shows or sends | Action | Endpoint | Permission | AC |
| --- | --- | --- | --- | --- | --- |
| Uncertain notice | Fixed title and body, or the identity, access, or 429 text | `Periksa Data` | `GET /:poSlug` and `GET /:poSlug/shipments`; an edit also `GET /:poSlug/shipments/:shipmentSlug` | Tracking read + category read | MO-AC1–MO-AC3, MO-AC9–MO-AC10, MO-AC17 |
| Resend | The first payload and the first `idempotency_key`, unchanged | `Kirim Ulang` | `POST /:poSlug/shipments` or `PATCH /:poSlug/shipments/:shipmentSlug` | Tracking write + tracking read + category read | MO-AC6–MO-AC7, MO-AC11, MO-AC20, MO-AC23 |
| Restored sheet | The pending payload and key held by the PO tracking detail | `Buka Form` in the pending save notice | — | Tracking write + tracking read + category read | MO-AC21–MO-AC22, MO-AC24 |
| Close confirmation | `Tutup tanpa memastikan status?` | `Tutup` or `Batal` | — | — | MO-AC8 |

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

## Change 2026-12-11 (termin-tracking S2, S3; planned)

[termin-tracking](../termin-tracking/README.md) changes this module: the list `/purchase/tracking` gets the tabs `Produksi`
(one row per outstanding PO item, BR23–BR24) and `Riwayat` (the per-PO history); a new list `/purchase/delivery` (BR25);
production days and transit days replace the finish date and ETA inputs (BR17, BR26); the first payment starts production
(BR15). The termin-tracking `ui.md`, `api.md`, `data.md`, and `flow.md` (sections S2 and S3) are the design. This module's
rules BR22 (manual ETA) and BR29 (production dates) apply with days as the input.

## Change 2026-12-13 (bugfix: tracking and delivery pages split)

One page, one task. This change replaces the shipment parts of `## PO tracking detail` above and the per-item `Kirim` of
`../termin-tracking/ui.md` → Amendment S3-C. The API and the permission keys do not change.

### Screen flow

```
/purchase/tracking  --PO number-->  /purchase/tracking/$poSlug            (production, remark, journal)
                                          |  button "PO Delivery" per item
                                          v
/purchase/delivery  --PO number-->  /purchase/delivery/$poSlug[?item=...] (shipments, journal)
```

- `/purchase/tracking/$poSlug` (PO Tracking). Header, KPI tiles, `Item PO` table, `Keterangan`, `Riwayat Perubahan`.
  Columns: `Item PO`, `Dipesan`, `Progres`, `Produksi Supplier` (with the edit button), `Pengiriman`.
  The `Pengiriman` column holds one button `PO Delivery` per item. It opens PO Delivery for the same PO. When the user may
  send a shipment for that item (tracking write, document keys, editable PO, finished item with shippable quantity), the
  link carries `item=<slug>` and the shipment form opens for that item once. Otherwise the page only opens.
  The page has no shipment list and no shipment form.
- `/purchase/delivery/$poSlug` (PO Delivery). Same header and tiles. Sections: `Item PO`, `Pengiriman`,
  `Riwayat Perubahan`. Columns of `Item PO`: `Item PO`, `Dipesan`, `Progres`, `Pengiriman` (the button `Kirim`, same rules as
  before). The page has no production edit and no `Keterangan`. The journal shows the same entries as on PO Tracking.
- The back link of each page returns to its own list with the tab and filters of the visit. The PO number of a PO Delivery
  row opens `/purchase/delivery/$poSlug`. An old link with `from=delivery` opens PO Tracking, drops the origin keys, and returns to PO Tracking.
- Route guard and permissions of PO Delivery detail: the same as the tracking URLs (tracking read plus a category read).

### Category filter

Both lists use the control of the PO list (`Kategori PO`, one radio choice): `Fragrance`, `Impor`, `Lokal`. There is no
`Semua kategori`. A URL without a category, or with a category the user may not read, uses the first readable category.
A user who may read one category sees its name as text. The category is a view, not a filter: `Reset` keeps it and a
list with only a category shows the normal empty text. The control is one shared component, `PurchaseOrderCategoryRadio`.

## Change 2026-12-14 (implemented: inline production status, item layout, sidebar icons)

Plan: [2026-12-14-purchase-tracking-inline-production](../../../plans/2026-12-14-purchase-tracking-inline-production.md)
(IP-BR1–IP-BR11, IP-AC1–IP-AC15). This change replaces the `Item PO` columns of the 2026-12-13 change and the stage field of the
dialog `Progres Produksi Supplier`. The API, the shared contract, and the permission keys do not change.

### Item table

Floorplan: the `Item PO` section of the object page. One table with five columns, the action column last
([SAP Fiori Responsive Table](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/responsive-table), DS-G02 to DS-G04).

```
┌ Item PO ─────────────────────────────────────────────────────────────────────────────────────┐
│ Item PO              Dipesan   Progres        Produksi Supplier              Aksi            │
│ BOX 10ML MAGNET      1.000 pcs ▓▓▓░░░ 60%     [Diproduksi supplier] ✎        [Tandai Selesai] [PO Delivery] │
│ PB10M-DB                                      ETA 21 Des · Aktual 14 Des –                    │
│                                               Kendala: menunggu bahan                          │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

| Column | Content | Rule |
|---|---|---|
| `Item PO` | Name in bold above the code. First column, always visible | DS-G02 |
| `Dipesan` | Net ordered quantity, right aligned. A cancelled quantity shows in a small second line | DS-G03 |
| `Progres` | The progress bar of the item | — |
| `Produksi Supplier` | Line 1: stage pill, `Cek Produksi`, finish status pill. One text line: start, days, ETA, actual dates. A blocker line when set. The edit icon (`Ubah progres <item>`) sits at the right of the cell. No production: `Belum ada progres` | IP-BR8 |
| `Aksi` | At most two buttons: the status button, then `PO Delivery` | IP-BR1, DS-G04 |

On a narrow screen the table scrolls sideways inside its card, as every `DataTable` does. The Fiori pop-in is not built (plan ASSUMPTION A3).

### Status button (the first button of `Aksi`)

| Item state | Button | Result |
|---|---|---|
| No started production, EDIT mode | `Atur Produksi` | Opens the dialog (IP-BR4) |
| Started, not finished, EDIT mode | `Tandai Selesai` | Saves at once, toast `Produksi <item> ditandai selesai.` (IP-BR2, IP-BR3) |
| Finished, EDIT mode | `Batalkan Selesai` | `ConfirmDialog` `Batalkan status selesai <item>?` with the text `Item tidak bisa dikirim sampai ditandai selesai lagi.` Then saves (IP-BR3) |
| CORRECTION mode (completed PO), record exists | No status button | The edit icon opens the dialog with the correction note (IP-BR5) |
| No tracking write key, or read-only mode (cancelled PO) | No status button, no edit icon | `PO Delivery` only (IP-BR11, IP-AC15) |

While a status request is pending, the button of that row is disabled and shows `Menyimpan...` (IP-BR7). A stale revision
shows the existing refresh notice. An unknown outcome shows the existing notice and not a failure. A server refusal
(for example `Tanggal mulai produksi belum tiba`) shows as an `Alert` above the table.

### Dialog `Progres Produksi Supplier`

The field `Tahap produksi supplier` is removed (IP-BR6). The dialog keeps `Lama Produksi (hari)`, `Estimasi Selesai`
(text), `Selesai Aktual` (text, with `Tandai Selesai` and `Batalkan Selesai`), `Catatan kendala supplier`, and
`Catatan koreksi`. The stage of a save: `READY_TO_SHIP` for a finished item; otherwise `WAITING` when the days are empty and
`IN_PRODUCTION` when they are set (IP-BR6, IP-AC14). The server sets the stage on `finished`.

### PO Delivery

This replaces the column list of PO Delivery in the 2026-12-13 change (`Item PO`, `Dipesan`, `Progres`, `Pengiriman`). The
first three columns stay the same as the table above. The last column is now named `Aksi` and holds the button `Kirim`.
The BR38 rules of `Kirim` (finished item, shippable quantity, editable PO, document keys) stay unchanged. The page has no
production cell, no production edit, and no status button (IP-BR9). A row shows at most one button.

### Action set per row

| View | Row state | `Aksi` buttons | In the production cell |
|---|---|---|---|
| PO Tracking | EDIT, no started production | `Atur Produksi`, `PO Delivery` | none |
| PO Tracking | EDIT, started | `Tandai Selesai`, `PO Delivery` | edit icon |
| PO Tracking | EDIT, finished | `Batalkan Selesai`, `PO Delivery` | edit icon |
| PO Tracking | CORRECTION, record exists | `PO Delivery` | edit icon (correction note required) |
| PO Tracking | read-only | `PO Delivery` | none |
| PO Delivery | shippable item | `Kirim` | – |

### Save and errors

The inline action uses the same save hook as the dialog (IP-BR7). One request per row at a time. A stale revision
(409 `STALE_VERSION`) reads the detail again and shows the `Alert` `Data item berubah. Periksa baris lalu ulangi.`
A network error or a server error shows the `Alert` `Hasil belum pasti. Periksa baris item.` with the button `Muat ulang`.
The retry sends the same payload and key.

### Sidebar

`PO Delivery` uses `Truck`. `PO Tracking` uses `Gauge`. No other sidebar entry uses these two icons (IP-BR10).

### Elements

| Element | Data | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| `Tandai Selesai` / `Batalkan Selesai` | `item.production` (revision, days, blocker) | Saves `finished: true \| false` | `PUT /api/app/purchase/tracking/:poSlug/items/:poItemSlug/production` (existing) | tracking write + category | IP-AC1, IP-AC2, IP-AC6, IP-AC7, IP-AC12 |
| `Atur Produksi`, edit icon | `item.production` | Opens the dialog | same | tracking write + category | IP-AC3, IP-AC4, IP-AC5, IP-AC13, IP-AC14 |
| `PO Delivery` | `detail.slug`, item slug | Opens `/purchase/delivery/$poSlug` | — | tracking read + category | IP-AC8, IP-AC10, IP-AC15 |
| Sidebar entries | — | Navigate | — | tracking read | IP-AC11 |

### Permission matrix (delta)

| Actor | Status button | Edit icon | `PO Delivery` |
|---|---|---|---|
| Tracking reader only | deny | deny | allow |
| Tracking writer, active PO | allow | allow | allow |
| Tracking writer, completed PO | deny | allow (correction note) | allow |
| Tracking writer, cancelled PO | deny | deny | allow |
