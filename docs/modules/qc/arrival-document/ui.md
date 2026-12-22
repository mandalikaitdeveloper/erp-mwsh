# QC Incoming — arrival document and forecast Open PO — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/purchase/tracking/`,
`apps/web/src/features/qc/incoming/`, `apps/web/src/features/forecast/`, shared layout
`apps/web/src/components/`. QA report: `docs/qa/2026-12-10-po-arrival-document-open-po.md`.

This change adds no screen and no route. It changes two dialogs, the SJ display of QC Incoming,
two Discontinue tables, the visible screen name "PO Tracking", and the sticky layers of the
object page. The floorplans stay as they are (`frontend-design`): object page for the details,
dialog for `Tandai Tiba` (right sheet, unchanged) and `Terima Fisik`.

## Screen flow

```mermaid
flowchart LR
  menu["Menu: PO Tracking"] --> list["PO Tracking list"]
  po["PO detail: Lihat PO Tracking"] --> detail["PO Tracking detail"]
  list -->|"row"| detail
  detail -->|"Tandai Tiba"| arrival{{"Tandai Tiba sheet"}}
  arrival -->|"Simpan"| detail
  arrival -.->|"QC incoming created"| qc["QC Incoming detail"]
  qcList["QC Incoming list"] -->|"row"| qc
  qc -->|"Terima Fisik"| receive{{"Terima Fisik dialog"}}
  receive -->|"Simpan"| qc
  rm["Forecast RM Recommendation"] ---|"Open PO excludes received"| rm
  disc["Forecast Discontinue: material and loss"] ---|"new Di QC column"| disc
```

Entry points: Purchasing enters from the menu "PO Tracking" or the PO detail link. The
warehouse (QC) enters from the QC Incoming list. The planner enters from Forecast.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/tracking` | PO Tracking list (renamed text) | `purchase:tracking:read` | – | implemented (text) |
| `/purchase/tracking/$poSlug` | PO Tracking detail (renamed text, sticky layer fix) | `purchase:tracking:read` | `Tandai Tiba` (`purchase:tracking:write` + `qc:incoming:create`) | implemented |
| `/purchase/po/$slug` | PO detail: link text, sticky layer fix | PO read | – | implemented (text, layer) |
| `/qc/incoming` | QC Incoming list: empty SJ shows "-" | `qc:incoming:read` | – | implemented |
| `/qc/incoming/$slug` | QC Incoming detail: empty SJ, `Terima Fisik` with SJ data | `qc:incoming:read` | `Terima Fisik` (`qc:incoming:receive`); file delete (`qc:incoming:create`) | implemented |
| `/forecast/rm` | RM Recommendation: Open PO value only | `forecast:rm:read` | – | implemented (values) |
| `/forecast/discontinue` | Discontinue material and loss: column "Di QC" | `forecast:rm:read` | – | implemented |
| warehouse transfer detail | Sticky layer fix only | warehouse transfer read | – | implemented (layer) |

## Elements

### `Tandai Tiba` sheet (PO Tracking detail)

Floorplan: right sheet, unchanged frame (FS12). Only the document area and the SJ fields change.

```wireframe
Tandai Tiba — <shipment> @primary
Tanggal tiba * | Gudang QC *
Nomor SJ | Tanggal SJ
Dokumen kedatangan * (min. 1 Surat Jalan atau Packing List) @primary
[ Tarik file ke sini atau Pilih file ] @muted
file-1.pdf  [Jenis: Packing List v]  (x)
file-2.jpg  [Jenis: Surat Jalan v]   (x)
Item dan jumlah (read only) @table
Catatan
Batal | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Nomor SJ, Tanggal SJ | `sj_number`, `sj_date`; prefill from shipment `reference`, `shipped_on`; not required | sent in `payload` → `POST /api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` | `purchase:tracking:write` + `qc:incoming:create` | AC5, AC6 |
| Dokumen kedatangan (one area) | file name, size, `Jenis` per file (`Surat Jalan` / `Packing List`, default `Packing List`), remove | files sent as `sj_files` or `packing_list_files` by `Jenis` → same endpoint | same | AC1–AC4 |
| Field error under the area | "Lampirkan minimal 1 file Surat Jalan atau Packing List" | client check, and server code `QC_ARRIVAL_DOCUMENT_REQUIRED` mapped to the area | – | AC3 |
| Toast after save | "PO Tracking" title; "<shipment> ditandai tiba. Dokumen QC <code> dibuat." | – | – | AC1, AC22 |

The area keeps the limits of arrival-sj-document BR9: 5 files, 50 MB each, 100 MB total, PDF, JPEG,
PNG, WebP. The `Jenis` control is the shadcn `Select` (DS-N01).

### `Terima Fisik` dialog (QC Incoming detail)

Floorplan: dialog (existing `incoming-receive-dialog.tsx`). A new group "Surat Jalan" sits above the
item rows.

```wireframe
Terima Fisik — <incoming code> @primary
Tanggal terima fisik *
Surat Jalan @primary
Nomor SJ * | Tanggal SJ *
File SJ tersimpan: sj-0123.pdf (lihat) @muted
[ Tambah file Surat Jalan ] (wajib jika belum ada file SJ) @muted
Item, jumlah diterima, batch @table
Batal | Terima ke Gudang QC @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Nomor SJ *, Tanggal SJ * | incoming `sj_number`, `sj_date` prefilled when present; editable | sent in `payload` → `POST /api/app/qc/incoming/:slug/receive` (multipart) | `qc:incoming:receive` | AC7, AC9, AC10, AC11 |
| File SJ tersimpan | active attachments with `document_type = SURAT_JALAN`: name, preview link | read from `GET /api/app/qc/incoming/:slug` | `qc:incoming:read` | AC11 |
| `Terima Fisik` since 2026-12-17 | the Packing List and the Surat Jalan (number, date, file) are required | [final-decision ui.md](../final-decision/ui.md) → Terima Fisik dialog | `qc:incoming:receive` | final-decision AC32, AC33 |
| Tambah file Surat Jalan | 0–5 new files, type Surat Jalan; required when no SJ file is stored | sent as `sj_files` → receive endpoint | `qc:incoming:receive` | AC7, AC8, AC12 |
| Field errors | SJ number, SJ date, SJ file; server code `QC_SJ_DOCUMENT_REQUIRED` maps to the file field | – | – | AC8, AC9, AC10 |

### QC Incoming detail and list

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Detail field "Surat Jalan" | `sj_number` and `sj_date`; "-" when empty (before `Terima Fisik`) | `GET /api/app/qc/incoming/:slug` | `qc:incoming:read` | AC5, AC7 |
| List column SJ | `sj_number`, `sj_date`; "-" when empty; sort by SJ date puts empty last | `GET /api/app/qc/incoming` | `qc:incoming:read` | AC5 |
| Section Lampiran → delete | delete hidden on the last active Surat Jalan or Packing List file before the receive | `DELETE /api/app/qc/attachment/INCOMING/:slug/:attachment_slug` | `qc:incoming:create` | AC13, AC14 |
| Page hint and empty state | "Kedatangan dicatat dari pengiriman di PO Tracking." | – | – | AC22 |

### Forecast RM Recommendation

No layout change. `Open PO` (total and per month) shows the forecast Open PO of BR6. The
existing "Di QC" column keeps its value. The planner sees a higher Recommendation where goods
wait in QC before the count.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Open PO, Open PO per month | `open_po_quantity`, `open_po_monthly` (forecast Open PO) | `GET /api/app/forecast/rm` | `forecast:rm:read` | AC15–AC18 |

### Forecast Discontinue: material view and loss check

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| New column "Di QC" between Stok and Open PO | `in_qc` | `GET /api/app/forecast/discontinue/materials`, `GET /api/app/forecast/discontinue/fg/:fg_slug/loss` | `forecast:rm:read` | AC20 |
| Rekomendasi (material view) | `recommendation` = need − stock − Di QC − Open PO, min 0 | `GET /api/app/forecast/discontinue/materials` | `forecast:rm:read` | AC20 |
| Perlu dibeli, Sisa (loss dialog) | `need_to_buy` = need − stock − Di QC − Open PO, min 0; `remaining` = stock + Di QC − need, min 0 | `GET /api/app/forecast/discontinue/fg/:fg_slug/loss` | `forecast:rm:read` | AC27 |
| CSV report of the material view | report column key `in_qc`, label "Di QC", after `stock` | `POST /api/app/forecast/discontinue/materials/report/csv` | same | AC20 |

### PO Tracking name (BR10)

| Place | Old text | New text | AC |
|---|---|---|---|
| Sidebar menu, page title, `h1`, browser title | Pelacakan PO | PO Tracking | AC22 |
| Section navigation label (a11y) | Bagian Pelacakan PO | Bagian PO Tracking | AC22 |
| Loading, denied, and error states | Memuat Pelacakan PO… / Akses Pelacakan PO tidak tersedia / Gagal memuat Pelacakan PO | Memuat PO Tracking… / Akses PO Tracking tidak tersedia / Gagal memuat PO Tracking | AC22 |
| Toast titles | Pelacakan PO | PO Tracking | AC22 |
| PO detail link | Lihat Pelacakan | Lihat PO Tracking | AC23 |
| Permission scope label, breadcrumb, descriptions | Purchase Order — Pelacakan; Pelacakan PO | Purchase Order — PO Tracking; PO Tracking | AC22 |
| QC Incoming hint and empty state | … di Pelacakan PO | … di PO Tracking | AC22 |
| Server messages (shown in toasts and alerts) | "Data pelacakan sudah berubah…", "…perubahan pelacakan", "…koreksi pelacakan PO…", "Body pelacakan…", "…di Pelacakan PO (Tandai Tiba)" | "Data PO Tracking sudah berubah…", "…perubahan PO Tracking", "…koreksi PO Tracking yang sudah selesai", "Body PO Tracking…", "…di PO Tracking (Tandai Tiba)" | AC24 |

### Sticky layers of the object page (BR11)

The object page header (`ObjectPageHeader`) stays the top layer of the page content. A table
under it scrolls behind it; its own sticky head stays inside the table box.

| Element | Behavior | AC |
|---|---|---|
| `DataTable` box | creates its own stacking context, so its head and pinned columns layer only inside the table | AC25, AC26 |
| `ObjectPageHeader` | stays fully visible above every table while the page scrolls | AC25, AC26 |

## Permission matrix

| Action (permission) | Purchasing | Warehouse (QC) | Planner |
|---|---|---|---|
| read PO Tracking (`purchase:tracking:read`) | allow | deny | deny |
| `Tandai Tiba` (`purchase:tracking:write` + `qc:incoming:create`) | allow | deny | deny |
| read QC Incoming (`qc:incoming:read`) | allow | allow | deny |
| `Terima Fisik` with SJ data and SJ file (`qc:incoming:receive`) | deny | allow | deny |
| delete an arrival file before the receive (`qc:incoming:create`) | allow | deny | deny |
| read RM Recommendation and Discontinue (`forecast:rm:read`) | deny | deny | allow |

The matrix shows the usual role setup. A role that holds a key gets its action; the backend
`requirePerm` and the PO category grant stay the authority.

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

## List loading mode

No new list. The QC Incoming list, the PO Tracking list, and the Discontinue tables keep their
modes.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| `Tandai Tiba` | `arrived_on`, `qc_warehouse_slug`, `sj_number` (optional), `sj_date` (optional), `notes`, files with `Jenis` | 422 → fields; `QC_ARRIVAL_DOCUMENT_REQUIRED` and file codes → document area | implemented |
| `Terima Fisik` | `received_on`, `sj_number`, `sj_date`, `items`, new SJ files | 422 → fields; `QC_SJ_DOCUMENT_REQUIRED` → SJ file; SJ date code → `sj_date`; file codes → SJ file | implemented |

## States

- `Tandai Tiba`: the save button shows busy while the upload runs (unchanged). A failed save
  keeps the chosen files and their `Jenis`.
- `Terima Fisik`: when the incoming has a stored SJ file, the file field is optional and says so.
- QC Incoming detail before the receive: the SJ field shows "- · -" and no hint (user, 2026-12-19).
- Forecast screens: no new state.

## Part B — destination warehouse and the PO Tracking object page

Decisions: README → Clarifications (part B), Q10 = A/A/A/A on the design board.

### Screen flow (part B)

```mermaid
flowchart LR
  list["PO Tracking list"] --> detail["PO Tracking object page"]
  detail -->|"anchor"| items["Section Item PO"]
  detail -->|"anchor"| ships["Section Pengiriman (cards)"]
  detail -->|"anchor"| hist["Section Riwayat (timeline)"]
  ships -->|"Tandai Tiba"| arrival{{"Tandai Tiba: Gudang tujuan"}}
  arrival -->|"Tandai Tiba"| qc["QC Incoming detail"]
  qc -->|"Terima Fisik"| receive{{"Terima Fisik: tujuan per item"}}
  receive -->|"Terima"| qc
```

### PO Tracking object page `/purchase/tracking/$poSlug` (BR22)

Floorplan: object page (`frontend-design`), Fiori object page with anchor navigation.

```wireframe
< Kembali | PO POI2026… · Dipesan · Belum Dibayar @primary | Tambah Pengiriman @primary
Supplier · Kategori · Tanggal PO | KPI Dipesan | KPI Dikirim | KPI Dalam QC | KPI Diterima | KPI Open
Item PO | Pengiriman | Riwayat Perubahan @muted
Item | Dipesan | Progres (Diterima / Dalam QC / Dikirim / Open) | Produksi supplier | Aksi @table
Kartu SH-01 · Ref · Tgl | Dibuat ✓ Dikirim ✓ Tiba ○ Diterima QC ○ | Tandai Tiba @primary
Timeline: Semua | Item | Pengiriman @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header title and statuses | `po_number`, PO status, payment status, supplier, category | `GET /api/app/purchase/tracking/:poSlug` | `purchase:tracking:read` | AC39 |
| Header KPIs | Σ `ordered_qty`, Σ `shipped_qty`, Σ `in_qc_qty`, Σ `received_qty`, Σ `open_qty` of the items (per unit group when units differ: the KPI shows the item count with each value instead of a sum) | same | same | AC39 |
| Anchor navigation | Item PO, Pengiriman, Riwayat Perubahan (sticky with the header, BR11) | – | – | AC39 |
| Item table | item name and code, `ordered_qty`, one stacked bar of received / in QC / shipped (in transit) / not shipped yet ("Belum dikirim") with the numbers under the bar, the supplier production stage (as before; no percent field exists), row action "Ubah progres" | same; production dialog as today | `purchase:tracking:write` for the action | AC39 |
| Shipment cards | reference, ship date, items and quantities, steps Dibuat → Dikirim → Tiba → Diterima QC, the QC document code when it exists, the primary action of the step (Tandai Tiba, Ubah) | `GET .../shipments` (as today) | `purchase:tracking:write` for actions | AC39 |
| History timeline | time, user, the change as a sentence, expandable detail; filter Semua / Item / Pengiriman | `GET .../changes` (as today) | `purchase:tracking:read` | AC39 |

Data for the KPIs and the bar comes from the existing detail and item quantities (receipt flow BR15); no new read endpoint.

### `Tandai Tiba` sheet (part B change)

```wireframe
Tandai Tiba — <shipment> @primary
Tanggal tiba * | Gudang tujuan * (gudang RM)
Item | Qty | Tujuan (Kertas Tester: boleh gudang FG) @table
Nomor SJ | Tanggal SJ
Dokumen kedatangan * @primary
Batal | Tandai Tiba @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Gudang tujuan * | active STANDARD warehouses of type RAW_MATERIAL | `GET /api/app/purchase/tracking/destination-warehouses` | `purchase:tracking:write` + `qc:incoming:create` | AC29 |
| Item rows: Tujuan | the destination of each item (default: Gudang tujuan); a Kertas Tester item with an active pair offers the FG warehouses too | same lookup (`kind` FG for those items) | same | AC30, AC31 |
| (removed) Gudang QC | – | – | – | BR12 |

### `Terima Fisik` dialog (part B change)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item rows: Tujuan | the stored destination per item, editable (same allowed set as `Tandai Tiba`); options from `GET /api/app/qc/incoming/destination-warehouses` | sent in `payload.items[].destination_warehouse_slug` → `POST /api/app/qc/incoming/:slug/receive` | `qc:incoming:receive` | AC32 |
| Note under the title | "Barang langsung masuk stok gudang tujuan saat diterima." (new flow); the old text for an old-flow incoming | – | – | AC33, AC37 |

### Other screens (part B)

| Screen | Change | AC |
|---|---|---|
| QC Incoming detail, lots | Shows the destination per lot; no "Penyerahan RM" action for a new-flow incoming | AC33, AC37 |
| Penyerahan RM (`/qc/handover`) | The source picker lists only old-flow lots | AC37 |
| QC count and decision dialogs | Unchanged layout; a refusal `STOCK_INSUFFICIENT` shows "Stok gudang tujuan tidak mencukupi. Jalankan stok opname dulu." | AC36 |

### Permission matrix (part B additions)

| Action (permission) | Purchasing | Warehouse (QC) | Planner |
|---|---|---|---|
| destination lookup (`purchase:tracking:write` + `qc:incoming:create`) | allow | deny | deny |
| change the destination at `Terima Fisik` (`qc:incoming:receive`; lookup `GET /qc/incoming/destination-warehouses`) | deny | allow | deny |
