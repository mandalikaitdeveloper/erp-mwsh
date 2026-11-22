# Warehouse transfer — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/warehouse/transfer/`. Routes:
`apps/web/src/app/(application)/warehouse/transfer/`. QA report (black box per AC): [`docs/qa/2026-11-22-warehouse-transfer.md`](../../../qa/2026-11-22-warehouse-transfer.md).

The UI name of the document is "Transfer Stok" (user, DQ3: "gunakan kalimat yang baik").
Every item below has the status `implemented` (plan `docs/plans/2026-11-21-warehouse-transfer.md`).

## Screen flow

Entry points: Detail Gudang for the Warehouse staff (user, DQ3), and the menu "Transfer Stok"
in the Gudang group of the sidebar for the heads and the approvers (user, DQ5). The sidebar
item "Gudang" becomes a group with "Daftar Gudang" (`/warehouse`) and "Transfer Stok"
(`/warehouse/transfer`).

```mermaid
flowchart LR
  wh["/warehouse/$slug Detail Gudang"] -->|"Buat Transfer Stok"| form["/warehouse/transfer/new"]
  wh -->|"row"| detail["/warehouse/transfer/$slug"]
  list["/warehouse/transfer list"] -->|"Buat Transfer Stok"| form
  list -->|"row"| detail
  form -->|"Simpan Draft, Simpan dan Ajukan"| detail
  detail -->|"Ubah"| form
  detail -->|"Setujui, Tolak, Batalkan, Kirim"| decide{{"Decision dialogs"}}
  decide --> detail
  detail -->|"Siapkan"| prepare["/warehouse/transfer/$slug/prepare"]
  prepare -->|"Simpan Persiapan, Simpan dan Ajukan"| detail
  detail -->|"Catat Penerimaan"| receive["/warehouse/transfer/$slug/receive"]
  receive -->|"Simpan Penerimaan"| detail
  detail -->|"Selesaikan Selisih"| resolve{{"Selisih dialog"}}
  resolve --> detail
  settings["/system-settings"] -->|"switch"| settings
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/warehouse/$slug` (existing; new section) | Transfers of one Warehouse | `warehouse:transfer:read` | create (`warehouse:transfer:write`) | implemented |
| `/warehouse/transfer` | List of all transfers | `warehouse:transfer:read` | create (`warehouse:transfer:write`) | implemented |
| `/warehouse/transfer/new`, `/warehouse/transfer/$slug/edit` | Create and edit a draft | `warehouse:transfer:write` (the reads of this screen accept it, `api.md`) | save, submit (`warehouse:transfer:write`) | implemented |
| `/warehouse/transfer/$slug` | Detail and decisions | any transfer key (`api.md`) | see Elements | implemented |
| `/warehouse/transfer/$slug/prepare` | Prepared quantity per line | `warehouse:transfer:prepare` | save, request send (`warehouse:transfer:prepare`) | implemented |
| `/warehouse/transfer/$slug/receive` | Receipt check per line | `warehouse:transfer:receive` | save (`warehouse:transfer:receive`) | implemented |
| `/system-settings` (existing; new card) | Approval switches | `system:settings:manage` (the existing route guard) | change (`system:settings:manage`) | implemented |

## Elements

### Detail Gudang `/warehouse/$slug` — section "Transfer Stok"

Floorplan: object page (existing). The section is a table inside a section, with two tabs. The
section and the button show only for a Warehouse with the `STANDARD` stock role that is not in
the trash.

```wireframe
Detail Gudang: Gudang RM Utama @primary
Informasi gudang (existing)
Transfer Stok | Buat Transfer Stok @primary
Keluar (n) | Masuk (n)
Nomor | Jenis | Gudang lawan | Status | Tanggal @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tabs Keluar, Masuk | count per tab | filter → `GET /api/app/warehouse/transfer?source_warehouse` or `?destination_warehouse` | `warehouse:transfer:read` | AC34 |
| Table row | `document_number`, `entity_type`, other Warehouse name, `status`, `created_at` | open → `/warehouse/transfer/$slug` | `warehouse:transfer:read` | AC34 |
| Buat Transfer Stok | – | → `/warehouse/transfer/new?source=<warehouse slug>` | `warehouse:transfer:write` | AC34 |

### List `/warehouse/transfer`

Floorplan: list report. Status tabs and their statuses: Semua (all), Draft (`DRAFT`), Disiapkan
(`PACKING_LIST`, `PREPARED`), Menunggu Persetujuan (`PENDING_SEND_APPROVAL`), Siap Kirim
(`READY_TO_SEND`), Dalam Perjalanan (`IN_TRANSIT`), Selesai (`COMPLETED`), Dibatalkan (`CANCELLED`). `api.md` → List query names the
wire values.

```wireframe
Sidebar @sidebar | Transfer Stok @primary | Buat Transfer Stok @primary
Semua | Draft | Disiapkan | Menunggu Persetujuan | Siap Kirim | Dalam Perjalanan | Selesai | Dibatalkan
Cari nomor | Jenis | Gudang asal | Gudang tujuan | Reset @muted
Nomor | Jenis | Gudang asal | Gudang tujuan | Status | Selisih terbuka | Tanggal @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `document_number`, `entity_type`, source and destination Warehouse names, `status`, open difference flag, `created_at` | open → `/warehouse/transfer/$slug` | `warehouse:transfer:read` | AC35 |
| Tabs, search, filters | count per tab | filter → `GET /api/app/warehouse/transfer?status_group&search&entity_type&source_warehouse&destination_warehouse` | `warehouse:transfer:read` | AC35 |
| Warehouse filters | Warehouse `slug`, `name` | options → `GET /api/app/warehouse/transfer/warehouse-options` | `warehouse:transfer:read` | AC35 |
| Buat Transfer Stok | – | → `/warehouse/transfer/new` | `warehouse:transfer:write` | AC26 |

### Form `/warehouse/transfer/new` and `/warehouse/transfer/$slug/edit`

Floorplan: object page in create or edit mode. A page, not a dialog: the form has line items
(DS-F04). Footer: Simpan Draft, Simpan dan Ajukan (primary), Batal.

```wireframe
Transfer Stok Baru @primary
Jenis barang (RM / FG) | Gudang asal | Gudang tujuan
Catatan
Barang | Tambah Barang @muted
Barang | Kondisi | Stok tersedia | Jumlah | Hapus @table
Batal @muted | Simpan Draft @muted | Simpan dan Ajukan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Gudang asal, Gudang tujuan | Warehouse `slug`, `name`, `type` | options → `GET /api/app/warehouse/transfer/warehouse-options` (the form filters by `type`) | `warehouse:transfer:write` | AC2, AC3 |
| Barang picker | item `code`, `name`, GOOD and REJECT quantity at the source | search → `GET /api/app/warehouse/transfer/item-options?entity_type&source_warehouse&search` | `warehouse:transfer:write` | AC1, AC5 |
| Line table | item, `stock_condition`, available quantity, `requested_qty` | – | `warehouse:transfer:write` | AC1, AC4, AC5 |
| Simpan Draft | – | `POST /api/app/warehouse/transfer` or `PUT /api/app/warehouse/transfer/:slug` | `warehouse:transfer:write` | AC26 |
| Simpan dan Ajukan | – | save, then `POST /api/app/warehouse/transfer/:slug/submit` (the draft becomes a packing list) | `warehouse:transfer:write` | AC10 |

### Detail `/warehouse/transfer/$slug`

Floorplan: object page in display mode. Sections: Barang, Penerimaan, Selisih, Riwayat. One
primary action per status; the others are text buttons. "Cetak" is a menu.

```wireframe
Kembali @muted | Transfer Stok: TRF-202611-00001 | Dalam Perjalanan | Cetak @muted | Catat Penerimaan @primary
Gudang asal | Gudang tujuan | Jenis | Dibuat oleh | Tanggal kirim
Barang | Penerimaan | Selisih | Riwayat
Barang | Kondisi | Diminta | Disiapkan | Dikirim | Diterima | Kembali | Hilang | Selisih @table
Penerimaan: nomor | Dicek oleh | Status | Setujui | Tolak @table
Selisih: barang | Jenis | Jumlah | Alasan | Status | Aksi @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header and key facts | `document_number`, `status`, Warehouses, `entity_type`, maker, step actors and times | read → `GET /api/app/warehouse/transfer/:slug` | any transfer key | AC13 |
| Barang table | item, `stock_condition`, `requested_qty`, `prepared_qty`, `sent_qty`, `received_qty`, `returned_qty`, `lost_qty`, open difference, waiting quantity | – | any transfer key | AC13, AC24 |
| Ubah (draft) | – | → `/warehouse/transfer/$slug/edit` | `warehouse:transfer:write` | AC1–AC3, AC26 |
| Ajukan (draft) | – | `POST …/:slug/submit` | `warehouse:transfer:write` | AC10 |
| Setujui, Tolak (waiting for the send approval) | prepared quantities, preparer, reject reason | `POST …/:slug/approve`, `POST …/:slug/reject` | `warehouse:transfer:approve-send` | AC8, AC9, AC11, AC38 |
| Batalkan (before send) | cancel reason | `POST …/:slug/cancel` | `warehouse:transfer:write` | AC6, AC7 |
| Siapkan (packing list), Ubah Persiapan (prepared, also after a reject) | – | → `/warehouse/transfer/$slug/prepare` | `warehouse:transfer:prepare` | AC11, AC12 |
| Ajukan Persetujuan (prepared) | prepared quantity total | `POST …/:slug/request-send` | `warehouse:transfer:prepare` | AC8, AC10, AC14 |
| Kirim (ready to send) | prepared quantity total | `POST …/:slug/send` | `warehouse:transfer:send` | AC13, AC15, AC31 |
| Catat Penerimaan (in transit) | – | → `/warehouse/transfer/$slug/receive` | `warehouse:transfer:receive` | AC16 |
| Penerimaan rows: Setujui, Tolak | receipt number, checker, quantities, `status`, reject reason | `POST …/:slug/receipts/:receipt/approve`, `…/reject` | `warehouse:transfer:approve-receive` | AC17, AC18 |
| Penerimaan rows: Cetak Bukti Penerimaan (accepted) | – | `GET …/:slug/print?kind=RECEIPT_PROOF&receipt` | `warehouse:transfer:read` | AC30 |
| Selesaikan Selisih (free difference above 0) | – | → Selisih dialog | `warehouse:transfer:receive` | AC21, AC22 |
| Selisih rows: Konfirmasi Kembali | kind, quantity, reason, `status` | `POST …/:slug/resolutions/:id/confirm` | `warehouse:transfer:send` | AC21 |
| Selisih rows: Setujui, Tolak (loss) | kind, quantity, reason, `status` | `POST …/:slug/resolutions/:id/approve`, `…/reject` | `warehouse:transfer:approve-loss` | AC22, AC23 |
| Selisih rows: Batalkan (waiting) | – | `POST …/:slug/resolutions/:id/cancel` | `warehouse:transfer:receive` | AC36 |
| Riwayat | action, actor, time, reason | – | any transfer key | AC11 |
| Cetak menu | Packing List, Surat Jalan Transfer, Berita Acara Selisih, each from its step (BR22) | `GET …/:slug/print?kind` | `warehouse:transfer:read` | AC29, AC30 |

### Prepare `/warehouse/transfer/$slug/prepare`

Floorplan: object page in edit mode. Footer: Simpan Persiapan, Simpan dan Ajukan (primary), Batal.
A rejected approval shows its reason in an `Alert` above the table.

```wireframe
Siapkan Barang: TRF-202611-00001 @primary
Gudang asal | Gudang tujuan
Barang | Kondisi | Jumlah packing list | Jumlah disiapkan @table
Batal @muted | Simpan Persiapan @muted | Simpan dan Ajukan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line table | item, `stock_condition`, `requested_qty`, input `prepared_qty` | read → `GET …/:slug` | `warehouse:transfer:prepare` | AC12 |
| Simpan Persiapan | – | `POST …/:slug/prepare` | `warehouse:transfer:prepare` | AC12 |
| Alert (after a reject) | reject reason, approver, time | read → `GET …/:slug` | `warehouse:transfer:prepare` | AC11 |
| Simpan dan Ajukan (prepare page) | – | `POST …/:slug/request-send` with the prepared quantities (one transaction) | `warehouse:transfer:prepare` | AC8, AC10, AC14 |

### Receive `/warehouse/transfer/$slug/receive`

Floorplan: object page in edit mode. Footer: Simpan Penerimaan (primary), Batal.

```wireframe
Catat Penerimaan: TRF-202611-00001 @primary
Gudang asal | Gudang tujuan | Tanggal kirim
Barang | Kondisi | Dikirim | Sudah diterima | Sisa | Jumlah diterima @table
Batal @muted | Simpan Penerimaan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line table | item, `stock_condition`, `sent_qty`, `received_qty`, free difference ("Sisa"), input received quantity | read → `GET …/:slug` | `warehouse:transfer:receive` | AC16 |
| Simpan Penerimaan | – | `POST …/:slug/receipts` | `warehouse:transfer:receive` | AC16, AC19, AC20 |

### Selisih dialog

A dialog: 4 fields, one group, no line items (DS-F04).

```wireframe
Selesaikan Selisih
Barang (sisa selisih)
Penyelesaian: Kembali ke gudang asal / Hilang
Jumlah | Alasan
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Form | line with its free difference, kind, quantity, reason | `POST …/:slug/resolutions` | `warehouse:transfer:receive` | AC21–AC23 |

### Pengaturan System `/system-settings` — card "Persetujuan Transfer Stok"

Floorplan: existing settings page (`ApprovalPolicyPage` of the PO feature). One new card below
the PO card.

```wireframe
Pengaturan System @primary
Persetujuan PO (existing)
Persetujuan Transfer Stok
Persetujuan sebelum kirim | on/off
Persetujuan saat penerimaan | on/off
Riwayat perubahan @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Two switches, reason | `send_approval_enabled`, `receive_approval_enabled`, `revision`, input `reason` | read → `GET /api/app/warehouse/transfer/settings/approval-policy`, change → `PUT` the same path with the read `revision` | `system:settings:manage` | AC27, AC28, AC39 |
| Riwayat perubahan | actor, time, old and new values, reason | same read | same | AC27 |

## Permission matrix

Example roles of `README.md` → Actors and permissions. The administrator assigns the keys to
Roles in the RBAC editor.

| Action (permission) | Staf gudang | Anak gudang asal | Kepala gudang asal | Staf gudang tujuan | Kepala gudang tujuan | Penyetuju kehilangan | Admin sistem |
|---|---|---|---|---|---|---|---|
| read list, detail, print (`warehouse:transfer:read`) | allow | allow | allow | allow | allow | allow | allow |
| create, edit, submit, cancel (`warehouse:transfer:write`) | allow | deny | allow | deny | deny | deny | deny |
| approve or reject the prepared quantities (`warehouse:transfer:approve-send`) | deny | deny | allow | deny | deny | deny | deny |
| prepare, request send (`warehouse:transfer:prepare`) | deny | allow | deny | deny | deny | deny | deny |
| send, confirm a return (`warehouse:transfer:send`) | deny | allow | allow | deny | deny | deny | deny |
| receipt check, record or cancel a difference outcome (`warehouse:transfer:receive`) | deny | deny | deny | allow | deny | deny | deny |
| approve or reject a receipt (`warehouse:transfer:approve-receive`) | deny | deny | deny | deny | allow | deny | deny |
| approve or reject a loss (`warehouse:transfer:approve-loss`) | deny | deny | deny | deny | deny | allow | deny |
| change the approval switches (`system:settings:manage`) | deny | deny | deny | deny | deny | deny | allow |

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| `/warehouse/transfer` | paged | 20 | – | 30 s | 2026-11-21, by user (R4-Q4) |
| Detail Gudang section | paged | 10 | – | 30 s | 2026-11-21, same decision (R4-Q4) |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `status_group` | status tabs | all |
| `search` | search input (document number) | empty |
| `entity_type` | select Jenis | all |
| `source_warehouse`, `destination_warehouse` | selects | all |
| `page`, `take` | pager | 1, 20 |
| `source` (form only) | preselected Gudang asal | empty |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| transfer draft | `entity_type`, `source_warehouse_slug`, `destination_warehouse_slug`, `notes`, `items` | 400 → field, 409 `STALE_VERSION` → page message, 422 → fields | implemented |
| prepare | `items` with `prepared_qty` | 400 → line field, 409 → page message | implemented |
| receipt check | `items` with the received quantity | 400 → line field, 409 → page message | implemented |
| difference outcome | line, `kind`, `qty`, `reason` | 400 → field, 409 → dialog message | implemented |
| decision dialogs (reject, cancel) | `reason` | 409 → dialog message | implemented |
| approval policy | the two switches, `reason`, `expected_revision` | 409 `STOCK_TRANSFER_POLICY_STALE` → card message "Pengaturan sudah berubah. Muat ulang halaman.", 422 → field | implemented |

## States

Standard states of `docs/DESIGN.md`. Differences:

- Detail Gudang section, empty: "Belum ada transfer keluar dari gudang ini." and "Belum ada
  transfer masuk ke gudang ini."
- List, empty first use: "Belum ada transfer stok. Buat transfer dari halaman Detail Gudang
  atau tombol Buat Transfer Stok."
- Kirim, Batalkan, and a loss decision confirm with a dialog that names the document and the
  quantity. Other actions show a toast.
- `STOCK_INSUFFICIENT` at Kirim shows an `Alert` on the detail page with the error message; it lists short lines only when the API sends `details` (the stock ledger sends none today, and `inventory` does not change).
- An action that the status does not allow is hidden, not disabled.
