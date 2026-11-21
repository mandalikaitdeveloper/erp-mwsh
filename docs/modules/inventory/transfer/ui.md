# Warehouse transfer — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/inventory/transfer/`. Routes:
`apps/web/src/app/(application)/inventory/transfer/`. QA report (black box per AC): PENDING
(`feature-plan`).

The UI name of the document is "Transfer Stok" (user, DQ3: "gunakan kalimat yang baik").
Every item below has the status `planned`.

## Screen flow

Entry points: Detail Gudang for the Warehouse staff (user, DQ3), and the menu "Transfer Stok"
in the Inventory group for the heads and the approvers (user, DQ5).

```mermaid
flowchart LR
  wh["/warehouse/$slug Detail Gudang"] -->|"Buat Transfer Stok"| form["/inventory/transfer/new"]
  wh -->|"row"| detail["/inventory/transfer/$slug"]
  list["/inventory/transfer list"] -->|"Buat Transfer Stok"| form
  list -->|"row"| detail
  form -->|"Simpan Draft, Simpan dan Ajukan"| detail
  detail -->|"Ubah"| form
  detail -->|"Setujui, Tolak, Batalkan, Kirim"| decide{{"Decision dialogs"}}
  decide --> detail
  detail -->|"Siapkan"| prepare["/inventory/transfer/$slug/prepare"]
  prepare -->|"Simpan Persiapan"| detail
  detail -->|"Catat Penerimaan"| receive["/inventory/transfer/$slug/receive"]
  receive -->|"Simpan Penerimaan"| detail
  detail -->|"Selesaikan Selisih"| resolve{{"Selisih dialog"}}
  resolve --> detail
  settings["/system-settings"] -->|"switch"| settings
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/warehouse/$slug` (existing; new section) | Transfers of one Warehouse | `inventory:transfer:read` | create (`inventory:transfer:write`) | planned |
| `/inventory/transfer` | List of all transfers | `inventory:transfer:read` | create (`inventory:transfer:write`) | planned |
| `/inventory/transfer/new`, `/inventory/transfer/$slug/edit` | Create and edit a draft | `inventory:transfer:write` | save, submit (`inventory:transfer:write`) | planned |
| `/inventory/transfer/$slug` | Detail and decisions | `inventory:transfer:read` | see Elements | planned |
| `/inventory/transfer/$slug/prepare` | Prepared quantity per line | `inventory:transfer:prepare` | save (`inventory:transfer:prepare`) | planned |
| `/inventory/transfer/$slug/receive` | Receipt check per line | `inventory:transfer:receive` | save (`inventory:transfer:receive`) | planned |
| `/system-settings` (existing; new card) | Approval switches | `system:settings:manage` or `inventory:transfer:read` | change (`system:settings:manage`) | planned |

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
| Tabs Keluar, Masuk | count per tab | filter → `GET /api/app/inventory/transfer?source_warehouse` or `?destination_warehouse` | `inventory:transfer:read` | AC34 |
| Table row | `document_number`, `entity_type`, other Warehouse name, `status`, `created_at` | open → `/inventory/transfer/$slug` | `inventory:transfer:read` | AC34 |
| Buat Transfer Stok | – | → `/inventory/transfer/new?source=<warehouse slug>` | `inventory:transfer:write` | AC34 |

### List `/inventory/transfer`

Floorplan: list report. Status tabs: Semua, Draft, Menunggu Persetujuan, Disiapkan, Dalam
Perjalanan, Selesai, Dibatalkan.

```wireframe
Sidebar @sidebar | Transfer Stok @primary | Buat Transfer Stok @primary
Semua | Draft | Menunggu Persetujuan | Disiapkan | Dalam Perjalanan | Selesai | Dibatalkan
Cari nomor | Jenis | Gudang asal | Gudang tujuan | Reset @muted
Nomor | Jenis | Gudang asal | Gudang tujuan | Status | Selisih terbuka | Tanggal @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `document_number`, `entity_type`, source and destination Warehouse names, `status`, open difference flag, `created_at` | open → `/inventory/transfer/$slug` | `inventory:transfer:read` | AC35 |
| Tabs, search, filters | count per tab | filter → `GET /api/app/inventory/transfer?status&search&entity_type&source_warehouse&destination_warehouse` | `inventory:transfer:read` | AC35 |
| Warehouse filters | Warehouse `slug`, `name` | options → `GET /api/app/inventory/transfer/warehouse-options` | `inventory:transfer:read` | AC35 |
| Buat Transfer Stok | – | → `/inventory/transfer/new` | `inventory:transfer:write` | AC26 |

### Form `/inventory/transfer/new` and `/inventory/transfer/$slug/edit`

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
| Gudang asal, Gudang tujuan | Warehouse `slug`, `name`, `type` | options → `GET /api/app/inventory/transfer/warehouse-options?entity_type` | `inventory:transfer:write` | AC2, AC3 |
| Barang picker | item `code`, `name`, `unit`, available quantity per condition at the source | search → `GET /api/app/inventory/transfer/item-options?entity_type&source_warehouse&search` | `inventory:transfer:write` | AC1, AC5 |
| Line table | item, `stock_condition`, available quantity, `requested_qty` | – | `inventory:transfer:write` | AC1, AC4, AC5 |
| Simpan Draft | – | `POST /api/app/inventory/transfer` or `PUT /api/app/inventory/transfer/:slug` | `inventory:transfer:write` | AC26 |
| Simpan dan Ajukan | – | save, then `POST /api/app/inventory/transfer/:slug/submit` | `inventory:transfer:write` | AC8, AC10 |

### Detail `/inventory/transfer/$slug`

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
| Header and key facts | `document_number`, `status`, Warehouses, `entity_type`, maker, step actors and times | read → `GET /api/app/inventory/transfer/:slug` | `inventory:transfer:read` | AC13 |
| Barang table | item, `stock_condition`, `requested_qty`, `prepared_qty`, `sent_qty`, `received_qty`, `returned_qty`, `lost_qty`, open difference | – | `inventory:transfer:read` | AC13, AC24 |
| Ubah (draft) | – | → `/inventory/transfer/$slug/edit` | `inventory:transfer:write` | AC11 |
| Ajukan (draft) | – | `POST …/:slug/submit` | `inventory:transfer:write` | AC8, AC10 |
| Setujui, Tolak (waiting for the send approval) | reject reason | `POST …/:slug/approve`, `POST …/:slug/reject` | `inventory:transfer:approve-send` | AC8, AC9, AC11 |
| Batalkan (before send) | cancel reason | `POST …/:slug/cancel` | `inventory:transfer:write` | AC6, AC7 |
| Siapkan (packing list) | – | → `/inventory/transfer/$slug/prepare` | `inventory:transfer:prepare` | AC12 |
| Kirim (prepared) | prepared quantity total | `POST …/:slug/send` | `inventory:transfer:send` | AC13–AC15, AC31 |
| Catat Penerimaan (in transit) | – | → `/inventory/transfer/$slug/receive` | `inventory:transfer:receive` | AC16 |
| Penerimaan rows: Setujui, Tolak | receipt number, checker, quantities, `status`, reject reason | `POST …/:slug/receipts/:receipt/approve`, `…/reject` | `inventory:transfer:approve-receive` | AC17, AC18 |
| Selesaikan Selisih (open difference) | – | → Selisih dialog | `inventory:transfer:receive` | AC21, AC22 |
| Selisih rows: Konfirmasi Kembali | kind, quantity, reason, `status` | `POST …/:slug/resolutions/:id/confirm` | `inventory:transfer:send` | AC21 |
| Selisih rows: Setujui, Tolak (loss) | kind, quantity, reason, `status` | `POST …/:slug/resolutions/:id/approve`, `…/reject` | `inventory:transfer:approve-loss` | AC22, AC23 |
| Selisih rows: Batalkan (waiting) | – | `POST …/:slug/resolutions/:id/cancel` | `inventory:transfer:receive` | AC36 |
| Riwayat | action, actor, time, reason | – | `inventory:transfer:read` | AC11 |
| Cetak menu | Packing List, Surat Jalan Transfer, Bukti Penerimaan, Berita Acara Selisih, each from its step | `GET …/:slug/print?kind` | `inventory:transfer:read` | AC29, AC30 |

### Prepare `/inventory/transfer/$slug/prepare`

Floorplan: object page in edit mode. Footer: Simpan Persiapan (primary), Batal.

```wireframe
Siapkan Barang: TRF-202611-00001 @primary
Gudang asal | Gudang tujuan
Barang | Kondisi | Jumlah packing list | Jumlah disiapkan @table
Batal @muted | Simpan Persiapan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line table | item, `stock_condition`, `requested_qty`, input `prepared_qty` | read → `GET …/:slug` | `inventory:transfer:prepare` | AC12 |
| Simpan Persiapan | – | `POST …/:slug/prepare` | `inventory:transfer:prepare` | AC12, AC14 |

### Receive `/inventory/transfer/$slug/receive`

Floorplan: object page in edit mode. Footer: Simpan Penerimaan (primary), Batal.

```wireframe
Catat Penerimaan: TRF-202611-00001 @primary
Gudang asal | Gudang tujuan | Tanggal kirim
Barang | Kondisi | Dikirim | Sudah diterima | Sisa | Jumlah diterima @table
Catatan pemeriksaan
Batal @muted | Simpan Penerimaan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line table | item, `stock_condition`, `sent_qty`, `received_qty`, open difference, input received quantity | read → `GET …/:slug` | `inventory:transfer:receive` | AC16 |
| Simpan Penerimaan | – | `POST …/:slug/receipts` | `inventory:transfer:receive` | AC16, AC19, AC20 |

### Selisih dialog

A dialog: 4 fields, one group, no line items (DS-F04).

```wireframe
Selesaikan Selisih
Barang (selisih terbuka)
Penyelesaian: Kembali ke gudang asal / Hilang
Jumlah | Alasan
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Form | line with its open difference, kind, quantity, reason | `POST …/:slug/resolutions` | `inventory:transfer:receive` | AC21–AC23 |

### Pengaturan System `/system-settings` — card "Persetujuan Transfer Stok"

Floorplan: existing settings page (`ApprovalPolicyPage` of the PO feature). One new card below
the PO card.

```wireframe
Pengaturan System @primary
Persetujuan PO (existing)
Persetujuan Transfer Stok
Persetujuan sebelum packing list | on/off
Persetujuan saat penerimaan | on/off
Riwayat perubahan @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Two switches | `send_approval_enabled`, `receive_approval_enabled` | read → `GET /api/app/inventory/transfer/settings/approval-policy`, change → `PUT` the same path | read: `system:settings:manage` or `inventory:transfer:read`; change: `system:settings:manage` | AC27, AC28 |
| Riwayat perubahan | actor, time, old and new values | same read | same | AC27 |

## Permission matrix

Example roles of `README.md` → Actors and permissions. The administrator assigns the keys to
Roles in the RBAC editor.

| Action (permission) | Staf gudang | Anak gudang asal | Kepala gudang asal | Staf gudang tujuan | Kepala gudang tujuan | Penyetuju kehilangan | Admin sistem |
|---|---|---|---|---|---|---|---|
| read list, detail, print (`inventory:transfer:read`) | allow | allow | allow | allow | allow | allow | allow |
| create, edit, submit, cancel (`inventory:transfer:write`) | allow | deny | allow | deny | deny | deny | deny |
| approve or reject a draft (`inventory:transfer:approve-send`) | deny | deny | allow | deny | deny | deny | deny |
| prepare (`inventory:transfer:prepare`) | deny | allow | deny | deny | deny | deny | deny |
| send, confirm a return (`inventory:transfer:send`) | deny | allow | allow | deny | deny | deny | deny |
| receipt check, record or cancel a difference outcome (`inventory:transfer:receive`) | deny | deny | deny | allow | deny | deny | deny |
| approve or reject a receipt (`inventory:transfer:approve-receive`) | deny | deny | deny | deny | allow | deny | deny |
| approve or reject a loss (`inventory:transfer:approve-loss`) | deny | deny | deny | deny | deny | allow | deny |
| change the approval switches (`system:settings:manage`) | deny | deny | deny | deny | deny | deny | allow |

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| `/inventory/transfer` | paged | 20 | – | 30 s | 2026-11-21, by user (R4-Q4) |
| Detail Gudang section | paged | 10 | – | 30 s | 2026-11-21, same decision (R4-Q4) |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `status` | status tabs | all |
| `search` | search input (document number) | empty |
| `entity_type` | select Jenis | all |
| `source_warehouse`, `destination_warehouse` | selects | all |
| `page`, `take` | pager | 1, 20 |
| `source` (form only) | preselected Gudang asal | empty |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| transfer draft | `entity_type`, `source_warehouse_slug`, `destination_warehouse_slug`, `notes`, `items` | 400 → field, 409 `STALE_VERSION` → page message, 422 → fields | planned |
| prepare | `items` with `prepared_qty` | 400 → line field, 409 → page message | planned |
| receipt check | `items` with the received quantity, `notes` | 400 → line field, 409 → page message | planned |
| difference outcome | line, `kind`, `qty`, `reason` | 400 → field, 409 → dialog message | planned |
| decision dialogs (reject, cancel) | `reason` | 409 → dialog message | planned |

## States

Standard states of `docs/DESIGN.md`. Differences:

- Detail Gudang section, empty: "Belum ada transfer keluar dari gudang ini." and "Belum ada
  transfer masuk ke gudang ini."
- List, empty first use: "Belum ada transfer stok. Buat transfer dari halaman Detail Gudang
  atau tombol Buat Transfer Stok."
- Kirim, Batalkan, and a loss decision confirm with a dialog that names the document and the
  quantity. Other actions show a toast.
- `STOCK_INSUFFICIENT` at Kirim shows an `Alert` on the detail page with the short lines.
- An action that the status does not allow is hidden, not disabled.
