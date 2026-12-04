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
  form -->|"Simpan Draf, Simpan dan Ajukan"| detail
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

### Detail Gudang `/warehouse/$slug` — tab "Transfer Stok"

Floorplan: object page with tabs (revision 2026-11-27, see [supply/ui.md](../supply/ui.md) →
Detail Gudang). The tab holds one table with two views, Keluar and Masuk. The tab and the button
show only for a Warehouse with the `STANDARD` stock role that is not in the trash, and only with
`warehouse:transfer:read`.

```wireframe
Gudang RM Utama [Aktif] | Ubah @muted | Hapus @muted
Stok | Transfer Stok @primary | Jaringan Pasokan | Informasi
Keluar (n) | Masuk (n) | Buat Transfer Stok @primary
Nomor | Jenis | Gudang lawan | Status | Tanggal @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tabs Keluar, Masuk | count per tab | filter → `GET /api/app/warehouse/transfer?source_warehouse` or `?destination_warehouse` | `warehouse:transfer:read` | AC34 |
| Table row | `document_number`, `entity_type`, other Warehouse name, `status`, `created_at` | open → `/warehouse/transfer/$slug` | `warehouse:transfer:read` | AC34 |
| Buat Transfer Stok | – | → `/warehouse/transfer/new?source=<warehouse slug>` | `warehouse:transfer:write` | AC34 |

### List `/warehouse/transfer`

Floorplan: list report, built like the Gudang list. The status tabs stay in one scrollable row.
The toolbar "Transfer Stok (n)" holds Muat Ulang and Pengaturan Kolom. The table shows a
skeleton only on the first load. Each empty case has a headline and a description (DS-G06).
Status tabs and their statuses: Semua (all), Draf (`DRAFT`), Disiapkan
(`PACKING_LIST`, `PREPARED`), Menunggu Persetujuan (`PENDING_SEND_APPROVAL`), Siap Kirim
(`READY_TO_SEND`), Dalam Perjalanan (`IN_TRANSIT`), Selesai (`COMPLETED`), Dibatalkan (`CANCELLED`). `api.md` → List query names the
wire values.

```wireframe
Sidebar @sidebar | Transfer Stok @primary | Buat Transfer Stok @primary
Perlu Tindakan Saya (n) | Semua (n) | Draf (n) | Disiapkan (n) | Menunggu Persetujuan (n) | Siap Kirim (n) | Dalam Perjalanan (n) | Selesai (n) | Dibatalkan (n)
Cari nomor transfer | Semua Jenis | Semua Gudang Asal | Semua Gudang Tujuan | Atur Ulang @muted
Transfer Stok (n) | Muat Ulang @muted | Pengaturan Kolom @muted
Nomor | Jenis | Gudang Asal | Gudang Tujuan | Status | Selisih Terbuka | Tanggal @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `document_number`, `entity_type`, source and destination Warehouse names, `status`, open difference ("Ada Selisih" warning pill, else "—"), `created_at` | open → `/warehouse/transfer/$slug` | `warehouse:transfer:read` | AC35 |
| Tabs, search, filters | count per tab | filter → `GET /api/app/warehouse/transfer?status_group&search&entity_type&source_warehouse&destination_warehouse` | `warehouse:transfer:read` | AC35 |
| Warehouse filters | Warehouse `slug`, `name` | options → `GET /api/app/warehouse/transfer/warehouse-options` | `warehouse:transfer:read` | AC35 |
| Buat Transfer Stok | – | → `/warehouse/transfer/new` | `warehouse:transfer:write` | AC26 |

### Form `/warehouse/transfer/new` and `/warehouse/transfer/$slug/edit`

Floorplan: object page in create or edit mode. A page, not a dialog: the form has line items
(DS-F04). Two groups: "Informasi Transfer" and "Barang". The available stock is helper text under
the quantity. "Hapus" removes an unsaved line. The user chose this label for this screen. Footer: Simpan
Draf, Simpan dan Ajukan (primary), Batal.

```wireframe
Kembali ke Daftar Transfer @muted | Transfer Stok Baru @primary
Informasi Transfer: Jenis barang (RM / FG) | Gudang asal | Gudang tujuan
Informasi Transfer: Catatan
Barang | Tambah Barang @muted
Barang | Kondisi | Jumlah @table
Pilih barang | Good | 1 (Stok tersedia: n) | Hapus @muted
Batal @muted | Simpan Draf @muted | Simpan dan Ajukan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Gudang asal, Gudang tujuan | Warehouse `slug`, `name`, `type` | options → `GET /api/app/warehouse/transfer/warehouse-options` (the form filters by `type`) | `warehouse:transfer:write` | AC2, AC3 |
| Barang picker | item `code`, `name`, GOOD and REJECT quantity at the source | search → `GET /api/app/warehouse/transfer/item-options?entity_type&source_warehouse&search` | `warehouse:transfer:write` | AC1, AC5 |
| Line table | item, `stock_condition`, available quantity, `requested_qty` | – | `warehouse:transfer:write` | AC1, AC4, AC5 |
| Simpan Draf | – | `POST /api/app/warehouse/transfer` or `PUT /api/app/warehouse/transfer/:slug` | `warehouse:transfer:write` | AC26 |
| Simpan dan Ajukan | – | save, then `POST /api/app/warehouse/transfer/:slug/submit` (the draft becomes a packing list) | `warehouse:transfer:write` | AC10 |

### Detail `/warehouse/transfer/$slug`

Floorplan: object page in display mode. The header shows the back link, the document number,
the status pill, "Gudang asal → Gudang tujuan · Jenis", and the key facts. Section anchors show
only for present sections: Barang, Penerimaan, Selisih, Riwayat. The forward action of the status
is the one primary action (Draf: Ajukan); the others are outline buttons. "Cetak" is a menu.

```wireframe
Kembali ke Daftar Transfer @muted | TRF-202611-00001 | Dalam Perjalanan | Cetak @muted | Catat Penerimaan @primary
Gudang asal → Gudang tujuan · Jenis
Dibuat Oleh | Tanggal | Dikirim Oleh | Catatan
Barang | Penerimaan | Selisih | Riwayat
Barang | Kondisi | Diminta | Disiapkan | Menunggu | Dikirim | Diterima | Kembali | Hilang | Selisih @table
Penerimaan #n | Status | Dicek oleh | Setujui | Tolak
Selisih: Jenis · barang | Status | Jumlah · Alasan | Aksi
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

Floorplan: object page in edit mode, with a back link and one group "Barang". Numbers are
right-aligned; the input is in the last column. Footer: Simpan Persiapan, Simpan dan Ajukan (primary), Batal.
A rejected approval shows its reason in an `Alert` above the table.

```wireframe
Kembali ke Detail Transfer @muted | Siapkan Barang: TRF-202611-00001 @primary
Gudang asal → Gudang tujuan
Barang | Kondisi | Jumlah Packing List | Jumlah Disiapkan @table
Batal @muted | Simpan Persiapan @muted | Simpan dan Ajukan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line table | item, `stock_condition`, `requested_qty`, input `prepared_qty` | read → `GET …/:slug` | `warehouse:transfer:prepare` | AC12 |
| Simpan Persiapan | – | `POST …/:slug/prepare` | `warehouse:transfer:prepare` | AC12 |
| Alert (after a reject) | reject reason, approver, time | read → `GET …/:slug` | `warehouse:transfer:prepare` | AC11 |
| Simpan dan Ajukan (prepare page) | – | `POST …/:slug/request-send` with the prepared quantities (one transaction) | `warehouse:transfer:prepare` | AC8, AC10, AC14 |

### Receive `/warehouse/transfer/$slug/receive`

Floorplan: object page in edit mode, with a back link and one group "Barang". Numbers are
right-aligned; the input is in the last column. Footer: Simpan Penerimaan (primary), Batal.

```wireframe
Kembali ke Detail Transfer @muted | Catat Penerimaan: TRF-202611-00001 @primary
Gudang asal → Gudang tujuan · Tanggal kirim
Barang | Kondisi | Dikirim | Sudah Diterima | Sisa | Jumlah Diterima @table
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

## Revision 2026-11-22 (scope and supply)

Status of every item in this section: implemented (plan `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`).
Rules: README BR28–BR35. The sections "Dipasok dari" and "Gudang yang Dipasok" of Detail Gudang
belong to the `warehouse` master: [supply/ui.md](../supply/ui.md). This file owns the transfer
screens and the scope "Gudang — Transfer Stok" of the Role editor, because the rule is a rule of
the transfer keys (BR32, BR33).

Design decisions (`frontend-design` steps 1–8):

- Task: the RBAC administrator gives a Role the Warehouses (step 1) and then the transfer actions
  (step 2), a few times per month. The maker picks the source and a supplied destination per
  transfer, several times per day.
- Floorplans do not change: the editor stays a dialog of the Role sheet; the form stays an object
  page in create or edit mode (DS-F01, DS-F04).
- Messages: a missing step 1 is a status of the section, so it is an `Alert` with one action
  (DS-M01). A route error from the server goes to the field Gudang tujuan (DS-M01).
- Disabled, not hidden: while step 1 is missing, the controls that select a new transfer action
  (an unticked checkbox, "Pilih semua", "Pilih sisanya", and the levels other than "Tidak ada")
  stay visible and disabled, because the `Alert` names the way to enable them (DS-O rule "disable
  only when the way to enable is obvious"). A selected transfer action stays enabled, so the
  administrator can clear it (the pattern of a retired key, `permission-scope-panel.tsx:63`).

### Screen flow (delta)

```mermaid
flowchart LR
  editor{{"Role editor: Gudang — Transfer Stok"}} -->|"Buka Akses Gudang"| panel{{"Role editor: panel Gudang"}}
  panel -->|"Cakupan Semua gudang or Gudang tertentu"| editor
  form["/warehouse/transfer/new"] -->|"Gudang asal"| dest["Gudang tujuan options"]
  dest -->|"none: Buka Detail Gudang"| wh["/warehouse/$slug Detail Gudang"]
  wh -->|"Ubah Gudang yang Dipasok"| supply{{"Supply dialog (supply/ui.md)"}}
```

### Role permission editor — scope "Gudang — Transfer Stok"

Superseded 2026-11-29 by [ux-flow](../ux-flow/ui.md) slice 2: the steps below are gone; the panel "Gudang" holds
Cakupan, Level, and "Peran Gudang". AC51 keeps its warning there. The text below is history.

Floorplan: section of the editor dialog (existing). A header block "Langkah pemberian akses"
comes above the existing action list of the scope. It changes no other panel.

```wireframe
Gudang — Transfer Stok @primary
Langkah 1 Akses Gudang: Belum diatur | Buka Akses Gudang @muted
Langkah 2 Aksi transfer
Akses Gudang belum diatur. Aksi transfer hanya berlaku di gudang yang ada di Akses Gudang. Pilih Akses Gudang lebih dulu. @warning
[ ] Lihat transfer | [ ] Buat dan ubah draft | [ ] Siapkan barang | [ ] Setujui kirim @muted
[ ] Kirim | [ ] Terima | [ ] Setujui penerimaan | [ ] Setujui kehilangan @muted
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Langkah 1 Akses Gudang | the Cakupan of the panel "Gudang" from the selected keys: "Belum diatur" (no `warehouse:read` and no `warehouse:read:<slug>`), "Semua gudang" (`warehouse:read`), "Gudang tertentu: <names>" (the Warehouse keys, names from `GET /api/app/rbac/permissions`) | – | `system:role:manage` | AC49, AC50 |
| Buka Akses Gudang | – | switch the editor to the panel "Gudang" (`setActiveScope("warehouse")`); no key changes | `system:role:manage` | AC50 |
| Alert, warning tone (step 1 missing, nothing selected) | "Akses Gudang belum diatur. Aksi transfer hanya berlaku di gudang yang ada di Akses Gudang. Pilih Akses Gudang lebih dulu." | – | – | AC50 |
| Alert (saved Role with transfer keys and no Warehouse key) | "Aksi transfer berikut belum berlaku karena Jabatan ini belum punya Akses Gudang: <labels>. Pilih Akses Gudang lebih dulu." The keys stay selected; the administrator can clear them | – | – | AC51 |
| Langkah 2 action controls, "Pilih semua", level control | the eight transfer keys with their labels (existing) | toggle. While step 1 is "Belum diatur": an unticked checkbox is disabled; the scope bulk button is disabled whenever not every key is selected ("Pilih semua" and "Pilih sisanya"), and "Batalkan pilihan" stays enabled; the level control disables "Lihat", "Kelola", and "Penuh" and keeps "Tidak ada" enabled; a ticked checkbox stays enabled and can be cleared. A selection adds `warehouse:transfer:read` when it is missing and never adds `warehouse:read` (BR32) | `system:role:manage` | AC49 |
| Simpan | – | `PUT /api/app/rbac/roles/:id/permissions` (existing); a Role with transfer keys and no Warehouse key saves (A21) | `system:role:manage` | AC51 |

Rules of the scope:

1. Step 1 is read only here. Only the panel "Gudang" changes the Warehouse keys (access-scope
   BR16).
2. A change of the panel "Gudang" to "Tidak ada akses" removes `warehouse:read` or the last
   Warehouse key. The existing confirm of rbac BR4 then lists the transfer keys that go with it.
3. A copied Role, a level change, or "Pilih semua" follows the same rule as a checkbox: no
   `warehouse:read` is added for a transfer key (AB15).

### Form `/warehouse/transfer/new` and `/warehouse/transfer/$slug/edit` (changed elements)

```wireframe
Kembali ke Daftar Transfer @muted | Transfer Stok Baru @primary
Informasi Transfer: Jenis barang (RM / FG) | Gudang asal | Gudang tujuan
Belum ada gudang yang dipasok dari gudang ini. Atur gudang yang dipasok di Detail Gudang. | Buka Detail Gudang @muted
Informasi Transfer: Catatan
Barang | Tambah Barang @muted
Batal @muted | Simpan Draf @muted | Simpan dan Ajukan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Gudang asal | Warehouse `slug`, `name`, `type`; only the Warehouses of the actor's scope; the form keeps the ones with the type of Jenis barang | options → `GET /api/app/warehouse/transfer/warehouse-options?purpose=source` | `warehouse:transfer:write` | AC41, AC54, AC55 |
| Gudang tujuan | Warehouse `slug`, `name`, `type`; only the Warehouses supplied from Gudang asal, with the type of Jenis barang. Disabled until Gudang asal has a value; a change of Gudang asal clears it | options → `GET /api/app/warehouse/transfer/warehouse-options?purpose=destination&source_warehouse=<slug>` | `warehouse:transfer:write` | AC52, AC54 |
| Helper text under Gudang tujuan (no option) | "Belum ada gudang yang dipasok dari gudang ini. Atur gudang yang dipasok di Detail Gudang." | – | – | AC54 |
| Buka Detail Gudang (no option) | – | → `/warehouse/<source slug>` | the read access of that Warehouse (the source is in scope) | AC54 |
| Server error 400 `STOCK_TRANSFER_ROUTE_INVALID` | the server message | on the field Gudang tujuan | – | AC52, AC53 |

The edit page of a draft whose destination is no longer supplied shows the saved destination as
its value and the server error at "Simpan" or "Simpan dan Ajukan" (AC53).

### Detail `/warehouse/transfer/$slug` (changed elements)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Source actions: Ubah, Ajukan, Batalkan, Siapkan, Ubah Persiapan, Ajukan Persetujuan, Setujui and Tolak (send), Kirim, Konfirmasi Kembali | – | existing endpoints | the key of the action and the source in the actor's scope; hidden otherwise | AC42, AC43, AC46 |
| Destination actions: Catat Penerimaan, Setujui and Tolak (receipt), Selesaikan Selisih, Setujui and Tolak (loss), Batalkan (waiting outcome) | – | existing endpoints | the key of the action and the destination in the actor's scope; hidden otherwise | AC44, AC45, AC46 |
| Error 403 `STOCK_TRANSFER_SCOPE_FORBIDDEN` (a Role change in another session) | the server message | error toast; the detail reloads | – | AC42 |
| Detail of a transfer outside the scope (404) | – | the standard not-found state of the detail | – | AC47 |

The page computes the scope with the shared helper of README SOP A02 from the permissions of the
session. It is UX only; the service decides (BR28).

### List `/warehouse/transfer` and the Detail Gudang section (changed elements)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table rows, tabs with counts | only transfers with a side in the actor's scope | `GET /api/app/warehouse/transfer` (scoped by the service) | `warehouse:transfer:read` | AC47, AC48 |
| Gudang asal, Gudang tujuan filters | the Warehouses of the actor's scope | options → `GET /api/app/warehouse/transfer/warehouse-options` (`purpose=filter`) | `warehouse:transfer:read` | AC47 |
| Empty list of an actor with no Warehouse key | "Belum ada transfer stok di gudang yang dapat Anda akses." | – | – | AC48 |

### Permission matrix (revision 2026-11-22)

Example Roles of the README revision example. "Own side" means the action is allowed for a
transfer whose side of the action is a Warehouse of the Role. Every cell assumes the Role also holds
the key of the action.

| Action (permission) | RA (`warehouse:read:a`) | RB (`warehouse:read:b`) | RALL (`warehouse:read`) | RN (no Warehouse key) |
|---|---|---|---|---|
| read T1 (A to B) list, detail, print (`warehouse:transfer:read`) | allow | allow | allow | deny (empty list, 404) |
| read T2 (A to C) | allow | deny (404) | allow | deny (404) |
| create, edit, submit, cancel T1 (`warehouse:transfer:write`) | allow | deny (400 on create, 403 on the others) | allow | deny |
| prepare, request send T1 (`warehouse:transfer:prepare`) | allow | deny (403) | allow | deny |
| approve or reject the send of T1 (`warehouse:transfer:approve-send`) | allow | deny (403) | allow | deny |
| send T1, confirm a return (`warehouse:transfer:send`) | allow | deny (403) | allow | deny |
| receipt check, record or cancel an outcome of T1 (`warehouse:transfer:receive`) | deny (403) | allow | allow | deny |
| approve or reject a receipt of T1 (`warehouse:transfer:approve-receive`) | deny (403) | allow | allow | deny |
| approve or reject a loss of T1 (`warehouse:transfer:approve-loss`) | deny (403) | allow | allow | deny |

### States (revision)

- Gudang tujuan, no supplied Warehouse: the helper text and "Buka Detail Gudang" above; the
  options list is empty, not an error.
- Gudang tujuan, options loading: the select shows "Memuat..." and stays disabled.
- Gudang tujuan, options error: field message "Gudang tujuan gagal dimuat. Coba lagi." with the
  select disabled; "Simpan Draf" still validates on press (DS-O).
- Role editor, step 1 missing: the `Alert` above; the action controls are disabled.

### Titles, placeholders, and load errors (QA findings Q5–Q9, task T26)

Status: implemented.

| Screen or element | Text | Finding |
|---|---|---|
| Page title and last breadcrumb, `/warehouse/transfer` | "Transfer Stok" (breadcrumb Gudang, Transfer Stok) | Q6 |
| `/warehouse/transfer/new` | "Transfer Stok Baru", also when opened from Detail Gudang | Q6 |
| `/warehouse/transfer/$slug/edit` | "Ubah Transfer Stok: <nomor>" | Q6 |
| `/warehouse/transfer/$slug` | "Transfer Stok: <nomor>" | Q6 |
| `/warehouse/transfer/$slug/prepare` | "Siapkan Barang: <nomor>" | Q6 |
| `/warehouse/transfer/$slug/receive` | "Catat Penerimaan: <nomor>" | Q6 |
| Placeholder Gudang asal, Gudang tujuan | "Pilih gudang asal", "Pilih gudang tujuan" | Q5 |
| Load error of the list, the detail, and the three form pages | `Alert`: "Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi." with the button "Coba Lagi"; never the raw error text (DS-W03) | Q7 |
| Status tab and badge of `DRAFT`, footer button | "Draf", "Simpan Draf" (KBBI spelling) | Q8 |
| Column of the free difference in the bukti penerimaan and the berita acara selisih | "Selisih" (README term); every printout column uses the names of the Detail Barang table above | Q9 |

## UI revision — 2026-12-01

Status: implemented (docs/plans/2026-12-01-transfer-ui.md). These screens revise the layouts above.
Existing endpoints, permission keys, warehouse scope, and stock posting transitions remain authoritative. Stock validation is deferred.

```mermaid
flowchart LR
  list["Transfer Stok"] -->|"Buat"| form["Informasi → Barang → Ringkasan"]
  list -->|"Nomor atau langkah"| detail["Detail transfer"]
  list -->|"Siapkan"| prepare["Siapkan barang"]
  list -->|"Catat penerimaan"| receive["Catat penerimaan"]
  form -->|"Simpan atau ajukan"| detail
  detail --> prepare
  detail --> receive
  prepare --> detail
  receive --> detail
```

### List — list report

```wireframe
Transfer Stok | Buat Transfer Stok @primary
Perlu Tindakan Saya | Semua
Cari nomor | Status | Jenis | Gudang asal | Gudang tujuan | Atur Ulang
Transfer Stok (n) | Muat ulang | Kolom
Nomor | Asal → Tujuan | Status | Langkah berikutnya | Selisih | Tanggal @table
```

Default to `my_tasks`, including when the URL lacks a status. Keep `all` explicitly representable in URL state. Preserve explicit status links and pagination. The status filter selects the existing status groups. A next-step link opens preparation, receipt, or the relevant detail section. It never executes a mutation. Keep all available steps when more than one exists. Show the identifier and next step first on narrow screens; keep remaining data accessible. Keep distinct empty, loading, and error states.

### Create and edit — wizard

```wireframe
Kembali | Transfer Stok Baru
1 Informasi Transfer → 2 Barang → 3 Ringkasan
Jenis barang | Gudang asal | Gudang tujuan | Catatan
Kembali | Simpan Draf | Lanjut @primary
```

The information step uses scoped source options. Select the only eligible source when there is exactly one. Preserve valid explicit selections. The items step shows item, condition, available stock, and quantity. Confirm before a source or type change clears items. The read-only summary shows all entered values and links back to each step. Submit from the summary. Offer draft saving when the existing draft schema is valid. Warn before leaving with unsaved input. Show Good with `text-success` and Reject with `text-destructive`, with text labels. Retain server validation and the existing submission flow.

### Detail — object page

```wireframe
Kembali | Nomor | Status | Cetak
Gudang asal → Gudang tujuan | Jenis
Langkah berikutnya | Peran dan gudang yang menunggu | Aksi yang diizinkan
Progres transfer
Barang | Penerimaan | Selisih | Riwayat
```

Place the next-step card before supporting details. Show the responsible role and warehouse from `next_steps`. Keep existing action permissions, separation-of-duties rules, confirmation dialogs, and section actions. Support multiple concurrent next steps. Keep the document and status visible in the header.

### Prepare and receive — object pages

```wireframe
Kembali | Siapkan Barang / Catat Penerimaan | Nomor
Gudang asal → Gudang tujuan
Barang | Kondisi | Jumlah terkait | Jumlah input @table
Batal | Simpan @primary
```

Show Good and Reject with their semantic colors. On receipt, prefill each input from `free_qty`, not the original sent quantity. Show the remaining difference as the user adjusts quantities. Keep existing validation and approval behavior. Keep table inputs usable on desktop and mobile.

### Elements and permissions

| Screen | Data and action | Existing permission | Requirements |
|---|---|---|---|
| List | Filter, page, next steps, document and warehouse names; GET `/api/app/warehouse/transfer` | `warehouse:transfer:read` | UI1, UI2 |
| Create and edit | Source and destination options, item options, draft save and submit | `warehouse:transfer:write` and warehouse scope | UI3–UI7 |
| Detail | Status, steps, role, warehouse, items, receipts, differences and history | Existing transfer keys and scope | UI2, UI3, UI9 |
| Prepare | Requested and prepared quantities, save and request send | `warehouse:transfer:prepare` and source scope | UI3 |
| Receive | Sent, received, free and entered quantities; save receipt | `warehouse:transfer:receive` and destination scope | UI3, UI8 |

Existing permission matrix and endpoint tables above remain in force. No new access is granted by UI navigation.

### Design clarifications after review

- The route search represents `all` explicitly. Map it to an omitted API `status_group` without changing shared API semantics.
- An empty task view offers “Lihat Semua”. A bare back link opens the default task view.
- Show counts for both main views. The status filter uses existing group counts where available.
- SUBMIT, REQUEST_SEND, APPROVE_SEND, and SEND open the detail next-step card. PREPARE opens prepare. RECEIVE opens receive. APPROVE_RECEIPT opens detail `#penerimaan`. APPROVE_LOSS and CONFIRM_RETURN open detail `#selisih`.
- A draft requires type, source, destination, and at least one valid item. Show draft save when those fields are valid.
- Confirm a pending type or source change before applying it. Cancel retains the old value and items. Automatic selection never opens this confirmation.
- Receipt quantities are suggested values. Explain that staff must verify them. Show difference as free quantity minus entered quantity. A zero-free line is read-only and excluded from the request. Preserve edited input on a version refetch and surface stale data for review.
- Keep existing available-stock information. Stock validation belongs to the deferred live stock change.
- Use compact progress labels on mobile. Keep item identity and editable quantity visible. Allow horizontal scrolling for supporting columns.

### Item and actor clarity

Show item name and SKU/Barcode together on each selected line. If the code is absent, show “SKU/Barcode belum tersedia”. In detail, pair the sender with the source warehouse. For each receipt show the destination warehouse, the person who recorded it, and the deciding person when present. Keep each receipt separate.

## S7c1: transfer on items (planned, 2026-12-04)

The S7c1 changes of these screens (item type without default, item picker with GOOD Tersedia, "Dipesan", "Kurangi reservasi", badge "Stok lama") are in [item stock ui.md → S7c1 delta](../item-stock/ui.md#s7c1-delta-transfer-on-items-good-only-planned). Requirements: [item stock README](../item-stock/README.md) BR49–BR56.
