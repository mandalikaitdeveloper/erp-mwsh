# Purchase — Shipment arrival in one form — UI

Status: implemented (`docs/plans/2026-12-11-qc-arrival-single-form.md`, branch `feature/qc-arrival-single-form`)
Rules: [README](README.md) BR1–BR23. Changed screens only; the frame of each screen stays as in
[tracking ui](../tracking/ui.md) and [arrival-document ui](../../qc/arrival-document/ui.md).

## Tasks

- Purchasing records a supplier shipment with its packing list items and documents in one sheet,
  a few times per PO (C7). The sheet replaces `Tambah Pengiriman` + `Tandai Tiba`.
- Purchasing writes one remark per PO about its state and issues, several times per week.
- The warehouse receives goods at `Terima Fisik`; the documents are already there.
- Purchasing and QC see goods on the way, the ETA, the ATA, and the delay.

## Screen flow

```mermaid
flowchart LR
  list["PO Tracking list (ETA, ATA, Keterangan)"] -->|"open PO"| detail["PO Tracking object page"]
  detail -->|"Tambah Pengiriman / Ubah"| sheet{{"Shipment sheet: items + documents"}}
  sheet -->|"Simpan with ≥1 document"| qcdoc["QC incoming: Dalam Perjalanan"]
  detail -->|"Ubah Keterangan"| remark{{"Keterangan dialog"}}
  qclist["QC Incoming list"] -->|"open"| qcdoc
  qcdoc -->|"Terima Fisik"| receive{{"Terima Fisik dialog"}}
  receive -->|"Terima"| arrived["Shipment: Tiba (ATA)"]
```

Entry per role: Purchasing → PO Tracking list. Warehouse (QC) → QC Incoming list.

## Shipment sheet (PO Tracking detail)

Floorplan: right sheet (existing `tracking-shipment-sheet.tsx`, DS-F04: one object, short form,
opened from its owner page). One layout for new, edit, correction, and read-only. One primary
action `Simpan`. The form body scrolls in four groups.

```wireframe
Tambah Pengiriman · POI20261205001 @primary
Pengiriman @muted
Metode * | Referensi
Tanggal Kirim (wajib jika ada dokumen) | ETA
Item @muted
Item PO | Kuantitas * | Satuan | Sisa dapat dikirim | Tujuan @table
Dokumen dan tujuan @muted
Packing List (min. 1 dokumen untuk dikirim ke QC) @primary
[ Tarik file ke sini atau Pilih file ] @muted
packing-list.pdf [Jenis: Packing List v] (x)
Tersimpan: sj-0123.pdf · Surat Jalan (lihat) (hapus)
Nomor SJ | Tanggal SJ
Gudang tujuan (wajib jika ada dokumen)
Catatan (wajib jika Tanggal Kirim atau ETA diubah)
Batal | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Pengiriman group | `transport_method`, `reference`, `shipped_on`, `eta_date` | sent in `payload` → `POST /api/app/purchase/tracking/:poSlug/shipments` or `PATCH .../shipments/:shipmentSlug` (multipart) | `purchase:tracking:write` | AC1, AC3 |
| Item table | PO Item name and unit, `quantity`, `shippable_qty` (this shipment's saved quantity added back on edit), `destination_warehouse_slug` per item (only for a Kertas Tester item with an active pair; else hidden and equal to the shipment destination) | same | same | AC1, AC7, AC8 |
| Dokumen area (new files) | file name, size, `Jenis` (`Surat Jalan` / `Packing List`, default `Packing List`), remove before save | files sent as `sj_files` / `packing_list_files` by `Jenis` → same endpoint | + `qc:incoming:create` + PO category `receive` | AC2, AC4, AC5 |
| Dokumen tersimpan | active attachments of the linked incoming: `file_name`, `document_type`, preview link; delete hidden on the last active SJ or Packing List file and after `Terima Fisik` | delete → `DELETE /api/app/qc/attachment/INCOMING/:incomingSlug/:attachmentSlug` with a Catatan (ConfirmDialog) | `qc:incoming:create` | AC11 |
| Nomor SJ, Tanggal SJ | `sj_number`, `sj_date`; optional | sent in `payload` | as Dokumen area | AC19 |
| Gudang tujuan | active STANDARD RAW_MATERIAL warehouses | lookup `GET /api/app/purchase/tracking/destination-warehouses` (unchanged); sent as `destination_warehouse_slug` | `purchase:tracking:write` + `qc:incoming:create` | AC2 |
| Catatan | `note`; required when an existing `shipped_on` or `eta_date` changes, or on a completed PO (correction) | sent in `payload` | `purchase:tracking:write` | AC15–AC17 |
| Hint under Dokumen | "Simpan dengan minimal 1 dokumen untuk mengirim pengiriman ini ke QC." Before the first document only. After the incoming exists: "Dokumen QC <code> · Dalam Perjalanan" with a link | link → `/qc/incoming/$slug` | `qc:incoming:read` for the link | AC2 |
| Locked state after `Terima Fisik` | items, quantities, dates, destination, SJ data, and documents read-only; note "Sudah diterima QC. Hanya Metode, Referensi, dan Catatan yang dapat diubah." | – | – | AC9, AC10 |
| Field errors | 422 `details` per field: `shipped_on`, `destination_warehouse_slug`, `note`, `items.<n>.quantity`, files → Dokumen area | – | – | AC3, AC4, AC15 |
| Toast after save | "Pengiriman disimpan." · with a new incoming: "Pengiriman disimpan. Dokumen QC <code> dibuat." | – | – | AC1, AC2 |

Without `qc:incoming:create` or the PO category `receive` grant, the Dokumen and tujuan group shows
"Anda tidak memiliki akses untuk mengirim dokumen ke QC." and no upload control (AC5, AC6). The
uncertain save outcome of the [tracking ui](../tracking/ui.md#uncertain-save-outcome) stays; the
resend sends the same files and the same key.

## PO Tracking object page `/purchase/tracking/$poSlug`

Floorplan: object page (unchanged). New anchor section `Keterangan` after the header. Shipment
cards change their steps and actions.

```wireframe
< Kembali | PO POI2026… · Dipesan · Belum Dibayar @primary | Tambah Pengiriman @primary
Item PO | Keterangan | Pengiriman | Riwayat Perubahan @muted
Keterangan: Supplier minta DP 30% sebelum kirim · diubah Rina, 14 Des 2026 | Ubah Keterangan
Kartu SH-01 · Ref · Kirim 12 Des · ETA 20 Des · Terlambat 3 hari @primary
Dibuat ✓ Dikirim ✓ Di QC ✓ Tiba ○ | Dokumen QC QCI-… | Ubah
Catatan: Kapal ditunda supplier @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Section Keterangan | `remark.text` ("Belum ada keterangan." when empty), `remark.updated_by`, `remark.updated_at` | `GET /api/app/purchase/tracking/:poSlug` | `purchase:tracking:read` | AC28 |
| Ubah Keterangan | opens the Keterangan dialog; hidden without write or on a cancelled PO | – | `purchase:tracking:write` | AC31, AC32 |
| Shipment card steps | Dibuat → Dikirim (`shipped_on`) → Di QC (incoming exists) → Tiba (`arrived_on` = ATA from `Terima Fisik`) | `GET .../shipments` | `purchase:tracking:read` | AC2, AC21 |
| Shipment card dates | `shipped_on`, `eta_date`, `arrived_on` (ATA), pill "Terlambat N hari" (`overdue_days`) | same | same | AC23 |
| Shipment card note | latest `note` | same | same | AC16 |
| Shipment card action | `Ubah` (or `Lihat` when read-only); no `Tandai Tiba` | opens the shipment sheet | `purchase:tracking:write` for `Ubah` | AC13 |
| History timeline | shipment date changes with old → new and the note; remark changes with old → new text | `GET .../changes` | `purchase:tracking:read` | AC16, AC29 |

## Keterangan dialog

Floorplan: dialog (DS-F04: one field). Primary `Simpan`.

```wireframe
Ubah Keterangan · POI20261205001 @primary
Keterangan (maks. 1.000 karakter) [textarea]   0/1000 @muted
Catatan koreksi * (PO selesai saja)
Batal | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Keterangan | `remark` (empty text clears it) | `PATCH /api/app/purchase/tracking/:poSlug/remark` | `purchase:tracking:write` | AC28–AC30 |
| Catatan koreksi | `note`; shown and required on a completed PO | same | same | AC33 |
| Conflict | 409 stale version → `Alert` "Keterangan sudah diubah pengguna lain. Muat ulang untuk melihat versi terbaru." | – | – | X8 |

## PO Tracking list `/purchase/tracking`

Floorplan: list report (unchanged, list mode unchanged). Three new columns after `Status Pembayaran`.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column ETA | `eta_date`: earliest ETA of open shipments; "-" | `GET /api/app/purchase/tracking` | `purchase:tracking:read` | AC25 |
| Column ATA | `ata_date`: latest `arrived_on`; "-" | same | same | AC21, AC25 |
| Column Keterangan | `remark` in one line, truncated; click opens a `Popover` with the full text (no `title` tooltip, DS-N04) | same | same | AC34 |
| Perlu Tindak Lanjut | "Terlambat N hari" (unchanged flag, now open until `Terima Fisik`) | same | same | AC23 |

## QC Incoming list and detail

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| List status | "Dalam Perjalanan" for `AWAITING_RECEIPT` with a shipment; other statuses unchanged | `GET /api/app/qc/incoming` | `qc:incoming:read` | AC24 |
| List column ETA | `shipment.eta_date`; pill "Terlambat N hari" (`shipment.overdue_days`) | same | same | AC24 |
| Detail actions | no `Batal` for an incoming with a shipment; `Terima Fisik` unchanged | `GET /api/app/qc/incoming/:slug` | – | AC14 |
| Detail hint | removed (user decision 2026-12-19): QC does not need the PO Tracking hint; AC12 and AC14 hold through the API and the missing `Batal` action | – | – | AC12 |

## `Terima Fisik` dialog (QC Incoming detail)

Floorplan: dialog (unchanged). The Surat Jalan group lists every stored document.

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Dokumen tersimpan | all active attachments: `file_name`, `document_type`, preview | `GET /api/app/qc/incoming/:slug` | `qc:incoming:read` | AC18, AC19 |
| Nomor SJ *, Tanggal SJ *, Tambah file Surat Jalan | prefilled from the shipment; required as arrival-document BR3 | `POST /api/app/qc/incoming/:slug/receive` (unchanged) | `qc:incoming:receive` | AC18, AC19 |
| Tanggal terima fisik * | `received_on`; error "Tanggal terima tidak boleh sebelum tanggal kirim <date>." | same | same | AC20 |

## Permission matrix

| Action (permission) | Purchasing | Warehouse (QC) | Planner |
|---|---|---|---|
| Shipment save without documents (`purchase:tracking:write`) | allow | deny | deny |
| Shipment save with documents (+ `qc:incoming:create` + PO category `receive`) | allow | deny | deny |
| Delete a stored document before receive (`qc:incoming:create`) | allow | deny | deny |
| Edit `Keterangan` (`purchase:tracking:write`) | allow | deny | deny |
| Read PO Tracking list and detail (`purchase:tracking:read`) | allow | deny | deny |
| `Terima Fisik` (`qc:incoming:receive`) | deny | allow | deny |
| QC `Batal` of an incoming with a shipment | deny | deny | deny |
| `Tandai Tiba` | deny (removed) | deny | deny |

## List loading mode

No new list. PO Tracking list and QC Incoming list keep their present mode.

## States

| Region | Empty | Loading | Error | Busy |
|---|---|---|---|---|
| Section Keterangan | "Belum ada keterangan." | skeleton of the page | page error state | – |
| Keterangan dialog | empty textarea | – | field error or `Alert` | `Menyimpan...`, close blocked |
| Dokumen tersimpan (sheet) | hidden before the first document | – (comes with the shipment) | – (the sheet error state) | the delete ConfirmDialog shows `Memproses...` |
| Shipment sheet | as today | as today | as today (uncertain outcome kept) | `Menyimpan...` |

## Change 2026-12-14 (implemented: Packing List as the main document)

Plan: [2026-12-14-purchase-shipment-packing-list](../../../plans/2026-12-14-purchase-shipment-packing-list.md). Wording and order only. No rule, API, or permission changes.

- The document area of the shipment sheet is titled `Packing List (min. 1 dokumen untuk dikirim ke QC)`. This replaces the title `Dokumen (min. 1 untuk dikirim ke QC)` of the wireframe above.
- The kind menu of a file lists `Packing List`, then `Surat Jalan`. A new file defaults to `Packing List`.
- A line above `Nomor SJ` and `Tanggal SJ` says `Surat Jalan opsional. Gudang dapat mengunggah SJ saat Terima Fisik.`
- The hint before the first document reads `Simpan dengan minimal 1 dokumen (Packing List) untuk mengirim pengiriman ini ke QC.`
- A save still needs one active document of any kind (termin-tracking BR36). `Terima Fisik` still needs the SJ number, date, and file (arrival-document BR3, BR14).

## Change 2026-12-27 (PU4 tracking-simplify; planned (docs/plans/2026-12-28-purchase-tracking-delivery.md))

Design: [tracking-simplify ui.md](../tracking-simplify/ui.md) → Shipment sheet, PO Delivery detail. Changed items of this file:

| Item | Change | Status |
|---|---|---|
| Document area | Title `Packing List * (min. 1 file)`. No `Jenis` select: every new file is a Packing List. A save before `Terima Fisik` needs at least one active Packing List; error at `documents`: `Unggah minimal 1 file Packing List.` | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| `Nomor SJ`, `Tanggal SJ` | Leave the form, and the line `Surat Jalan opsional...` goes with them. `Terima Fisik` is unchanged. | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| Stored legacy SJ files | Read-only line `Surat Jalan (data lama)`; delete hidden. | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| `Referensi` | Label `No. Referensi / BL` on the form and the shipment card. | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| `Catatan` | Hint: the note of a ship date or transit days change is the ETA revision reason. | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| Shipment card | Packing List files with `Lihat` and `Unduh`; pill `PL Belum Ada` on a legacy shipment before `Terima Fisik`. | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| PO Tracking list (this file's section) | The PU4 tab `PO Terbuka` keeps the `Keterangan` column (BR23) and shows `ETA Terbaru` (PU4 BR23) in place of `ETA`; tab `Riwayat` keeps `ETA`, `ATA`, and `Keterangan`. | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
