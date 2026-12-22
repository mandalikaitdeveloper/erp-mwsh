# Warehouse UX and flow revision — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/warehouse/` and
`apps/web/src/features/rbac/role/`. Slice 1 items (BR1–BR12, BR23–BR25) are `implemented` ([plan slice 1](../../../plans/2026-11-28-warehouse-ux-flow-slice-1.md)); slice 2 items (BR13–BR22) are `implemented` ([plan slice 2](../../../plans/2026-11-29-warehouse-ux-flow-slice-2.md)).
Slice 1 = BR1–BR12 (Daftar Gudang, Detail Gudang, supply). Slice 2 = BR13–BR22 (Peran Gudang,
"Perlu Tindakan Saya", stepper, card "Menunggu", tab "Stock Opname").

Design decisions (`frontend-design` steps 1–8):

| Screen | Task (who, what, how often) | Floorplan | Create or edit |
|---|---|---|---|
| Daftar Gudang `/warehouse` | Every Warehouse reader finds a Warehouse and sees its network and open work; daily | List report (DS-F01) | – (create: dialog, unchanged) |
| Detail Gudang `/warehouse/$slug` | A reader checks one Warehouse; the master data owner edits it; weekly | Object page with tabs | Each section edits in a dialog (≤ 8 fields, one group, DS-F04) |
| Transfer Stok `/warehouse/transfer` | Staf and Kepala Gudang find the transfers that wait for them; many times a day | List report; first tab works as a worklist | – |
| Transfer detail `/warehouse/transfer/$slug` | Each actor sees the step and acts | Object page | – (existing pages for prepare and receive) |
| Stock Opname `/warehouse/stock-opname` | PJ and approvers find the opname that waits for them | List report; first tab works as a worklist | – |
| Stock Opname detail `/warehouse/stock-opname/$slug` | PJ and approver see the step and act | Object page | – |
| Role editor, panel "Gudang" | The RBAC administrator gives Warehouse access; a few times per month | Dialog section (existing) | – |

List loading mode: every list stays paged (README ASSUMPTION A5).

## Screen flow

```mermaid
flowchart LR
  list["/warehouse Daftar Gudang"] -->|"nama gudang"| det["/warehouse/$slug Detail Gudang"]
  det -->|"Ubah (Data Gudang)"| dData{{"Dialog Ubah Data Gudang"}}
  det -->|"Ubah (Toleransi SO)"| dTol{{"Dialog Ubah Toleransi SO"}}
  det -->|"Ubah (Gudang yang Dipasok)"| dWh{{"Dialog Ubah Gudang yang Dipasok"}}
  det -->|"Ubah (Outlet yang Disuplai)"| dOut{{"Dialog Ubah Outlet yang Disuplai"}}
  det -->|"tab Transfer Stok: baris"| trd["/warehouse/transfer/$slug"]
  det -->|"tab Stock Opname: baris"| sod["/warehouse/stock-opname/$slug"]
  nav["Menu + badge"] -->|"Transfer Stok"| trl["/warehouse/transfer ?status_group=my_tasks"]
  nav -->|"Stock Opname"| sol["/warehouse/stock-opname ?view=my_tasks"]
  trl -->|"baris"| trd
  sol -->|"baris"| sod
```

Entry per actor: Staf and Kepala Gudang enter from the menu badge into "Perlu Tindakan Saya". The
master data owner enters at Daftar Gudang. The RBAC administrator enters at Struktur Organisasi →
Jabatan → Hak Akses (unchanged).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Slice | Status |
|---|---|---|---|---|---|
| `/warehouse` | List report of the Warehouses | `warehouse:read` or `warehouse:read:<slug>` | Tambah Gudang (`warehouse:create` + `warehouse:read`), Hapus Gudang (`warehouse:delete` + `warehouse:read`), Pulihkan (`warehouse:restore` + `warehouse:read`) | 1 | implemented |
| `/warehouse/$slug` | Object page of one Warehouse | as above | see Elements | 1, 2 | implemented |
| `/warehouse/transfer` | Transfer list with "Perlu Tindakan Saya" | `warehouse:transfer:read` | unchanged | 2 | implemented |
| `/warehouse/transfer/$slug` | Transfer detail with stepper and card | any transfer key | unchanged keys (transfer `ui.md`) | 2 | implemented |
| `/warehouse/stock-opname` | Opname list with "Perlu Tindakan Saya" | `warehouse:opname:read` | unchanged | 2 | implemented |
| `/warehouse/stock-opname/$slug` | Opname detail with stepper and card | `warehouse:opname:read` | unchanged keys (stock-opname `ui.md`) | 2 | implemented |
| Role editor, panel "Gudang" | Cakupan, Level, Peran Gudang | `system:role:manage` | Simpan (unchanged endpoint) | 2 | implemented |

## Elements

### Daftar Gudang `/warehouse` (slice 1)

Floorplan: list report. Header: `h1` "Gudang", one primary "Tambah Gudang". View tabs "Aktif" and
"Sampah". Filter row: search, Tipe, Peran Stok. One table toolbar: title with count, reload,
"Kolom". Default sort: name A–Z (BR1).

```wireframe
Gudang | Tambah Gudang @primary
Aktif @primary | Sampah @muted
Cari nama gudang | Semua Tipe | Semua Peran Stok
Gudang (6) | Muat ulang @muted | Kolom @muted
GUDANG | TIPE | PERAN STOK | DIPASOK DARI | MEMASOK | TRANSFER AKTIF | AKSI
Bali gfg-bali | Finished Goods | Standard | 0 | 0 gudang · 3 outlet | 0 | ⋯
Pusat SBY gfg-sby | Finished Goods | Standard | 0 | 1 gudang · 8 outlet | 1 | ⋯
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column Gudang (first, bold, not hideable) | `name` as a link to `/warehouse/<slug>`, `slug` below | read → `GET /api/app/warehouse?sortBy=name&sortOrder=asc` | warehouse read access | AC1 |
| Column Tipe | `type[]` as pills | same read | same | AC1 |
| Column Peran Stok | `stock_role` as a pill | same read | same | AC1 |
| Column Dipasok dari (number, right) | `supply_summary.supplied_from_count` | same read | same | AC2 |
| Column Memasok | `supply_summary.supplies_to_count` gudang · `supply_summary.outlet_count` outlet | same read | same | AC2 |
| Column Transfer aktif (number, right) | `supply_summary.active_transfer_count`; the column is absent when the field is absent | same read | `warehouse:transfer:read` | AC2, AC3 |
| Columns Alamat, Dibuat, Diperbarui | `address`, `created_at`, `updated_at`; hidden by default, shown through "Kolom" | same read | same | AC1 |
| Row action menu (Aktif) | "Hapus Gudang" only; no "Ubah Gudang" | `DELETE /api/app/warehouse/:slug` after a confirm | `warehouse:delete` + `warehouse:read` | AC6 |
| Row action (Sampah) | "Pulihkan" | `PATCH /api/app/warehouse/restore/:slug` | `warehouse:restore` + `warehouse:read` | – |

The column settings are stored per table id. The table stores its first state on the first render, so every user who
opened the list before has a saved setting; the active list therefore uses a new table id, and each user gets the new
default once (live QA Q1).

### Detail Gudang `/warehouse/$slug` — header and tabs (slice 1, tab Stock Opname in slice 2)

Floorplan: object page. The header holds the title, the status, the slug, the key facts Tipe, Peran
Stok, and Toleransi SO (text only), and one page action "Hapus" (Trash: "Pulihkan") (BR3). Tabs
in this order: Stok, Transfer Stok, Stock Opname, Jaringan Pasokan, Informasi. `?tab=` keeps the
tab; a hidden tab falls back to the first visible tab.

```wireframe
Kembali ke Daftar Gudang @muted
Pusat SBY [Aktif] gfg-sby | Hapus @muted
Tipe: Finished Goods | Peran Stok: Standard | Toleransi SO: 0 %
Stok | Transfer Stok | Stock Opname | Jaringan Pasokan | Informasi @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | `name`, `deleted_at` as "Aktif" or "Di Sampah", `slug`, `type`, `stock_role`, `opname_tolerance_pct` | read → `GET /api/app/warehouse/:slug` | warehouse read access | AC4 |
| Hapus | confirm "Hapus gudang <name>?" | `DELETE /api/app/warehouse/:slug` | `warehouse:delete` + `warehouse:read` | – |
| Pulihkan (Trash) | – | `PATCH /api/app/warehouse/restore/:slug` | `warehouse:restore` + `warehouse:read` | – |
| Tab Stock Opname | shown for `STANDARD`, not trashed | – | `warehouse:opname:read` | AC29 |

### Detail Gudang — tab "Informasi" (slice 1)

Three sections, each a card with its title and, where allowed, one text button "Ubah" in its header
(BR4). No other place edits these fields (BR5).

```wireframe
Data Gudang | Ubah @muted
Nama: Pusat SBY | Tipe: Finished Goods | Peran Stok: Standard
Alamat: — | Koordinat: —
Stock Opname | Ubah @muted
Toleransi selisih: 0 %
Riwayat Data
Dibuat: 28 Nov 2026 14.07 | Diperbarui: 28 Nov 2026 14.07 | Oleh: —
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Section Data Gudang | `name`, `type[]`, `stock_role`, `address`, `latitude`, `longitude` | same read | warehouse read access | AC4 |
| Ubah (Data Gudang) | – | → Dialog Ubah Data Gudang | `warehouse:update` + `warehouse:read`; hidden in the trash | AC4, AC5 |
| Section Stock Opname | `opname_tolerance_pct`; shown for `STANDARD` only | same read | same | AC4 |
| Ubah (Stock Opname) | – | → Dialog Ubah Toleransi SO (existing `StockOpnameToleranceDialog`) | `warehouse:opname:tolerance`; hidden in the trash | AC4, AC5 |
| Section Riwayat Data | `created_at`, `updated_at`, `updated_by` | same read | same | – |

### Dialog "Ubah Data Gudang" (slice 1)

Floorplan: dialog, six fields, one group (DS-F04). One primary "Simpan".

```wireframe
Ubah Data Gudang
Nama Gudang *: [Pusat SBY]
Tipe Gudang *: [x] Finished Goods  [ ] Raw Material
Peran Stok *: (o) Standard  ( ) QC Incoming
Standard: stok untuk transfer, opname, dan pasokan. QC Incoming: stok barang masuk yang menunggu QC. @muted
Alamat: [                    ] 0/1000
Latitude: [      ] | Longitude: [      ]
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Nama Gudang | `name`; placeholder "Nama gudang" | – | – | – |
| Tipe Gudang | `type[]` as two checkboxes (several values, BR6) | – | – | AC7 |
| Peran Stok | `stock_role` as a radio group with the effect line (one value, BR6) | – | – | AC7 |
| Alamat | `address`; no placeholder | – | – | AC7 |
| Latitude, Longitude | `latitude`, `longitude`; helper "Opsional, derajat desimal"; no placeholder number | – | – | AC7 |
| Simpan | – | `PUT /api/app/warehouse/:slug` with the six fields only | `warehouse:update` + `warehouse:read` | AC4 |

The create dialog "Tambah Gudang" uses the same fields and placeholders.

### Detail Gudang — tab "Jaringan Pasokan" (slice 1)

The tab reads upstream to downstream. "Dipasok dari" is read only and tells where it is set (BR7).
"Gudang yang Dipasok" and "Outlet yang Disuplai" each have one "Ubah".

```wireframe
Dipasok dari (0)
Gudang ini belum punya gudang pemasok. Pemasok diatur di Detail Gudang pemasok, bagian Gudang yang Dipasok. @muted
→ Pusat SBY →
Gudang yang Dipasok (1) | Ubah @muted
Bandung FG @muted
Outlet yang Disuplai (8) | Ubah @muted
MANDALIKA DMB DMB · Retail · Prioritas 1 @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Dipasok dari (count) | `supplied_from[]`: `name`, `type`; link only with `warehouse:read`; no "Ubah"; a muted line names where to set it | read | warehouse read access | AC8 |
| Gudang yang Dipasok (count) | `supplies_to[]`: `name`, `type` | read | same | AC8 |
| Ubah (Gudang yang Dipasok) | – | → Dialog Ubah Gudang yang Dipasok (existing, one direction) | `warehouse:update` + `warehouse:read` | AC8 |
| Outlet yang Disuplai (count) | `outlets[]`: `name`, `code`, `type`, `priority` (the priority of this Warehouse at that Outlet); `name` links to `/outlet/<slug>` with `outlet:read` | read | same | AC10 |
| Ubah (Outlet yang Disuplai) | shown for a `FINISH_GOODS` Warehouse not in the trash | → Dialog Ubah Outlet yang Disuplai | `warehouse:update` + `warehouse:read` + `outlet:update` + `outlet:read` (the dialog reads the Outlet options; fe security F2) | AC10–AC13 |

The two Warehouse groups show only for a `STANDARD` Warehouse not in the trash (supply ui.md,
unchanged).

### Dialog "Ubah Outlet yang Disuplai" (slice 1)

Floorplan: dialog with one field (DS-F04). Control: multi-select combobox, because an ERP has about
13–200 Outlets (DS-O02).

```wireframe
Ubah Outlet yang Disuplai
Outlet: [MANDALIKA DMB x] [MANDALIKA PMS x] | Cari outlet @muted
MANDALIKA DMB DMB · Prioritas 1 | Jadikan utama @muted
Outlet baru memakai gudang ini sebagai prioritas terakhir. Pilih Jadikan utama agar gudang ini menjadi prioritas 1 outlet itu. @muted
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Field Outlet | multi-select of Outlet `name` and `code`; options: active Outlets; preselected with `outlets[]` | options → `GET /api/app/outlet?take=500` (existing list) | `outlet:read` | AC10 |
| Helper text | "Outlet baru memakai gudang ini sebagai prioritas terakhir. Pilih Jadikan utama agar gudang ini menjadi prioritas 1 outlet itu." | – | – | AC10, AC33 |
| Selected Outlet rows | each selected Outlet: `name`, `code`, the priority of this Warehouse (`outlets[].priority`, empty for a new one), and a text button "Jadikan utama" (hidden when the priority is 1); a chosen one shows "Akan jadi utama" | – | – | AC33 |
| Simpan | – | `PUT /api/app/warehouse/:slug/outlet-supplies` with `outlet_slugs` and `primary_outlet_slugs` (the Outlets marked "Jadikan utama") | `warehouse:update` + `warehouse:read` + `outlet:update` | AC10–AC13, AC33 |

Server errors: 400 `WAREHOUSE_OUTLET_SUPPLY_INVALID` (BR10, names each Outlet) → at the field; 403 →
error toast; 404 → error toast and the detail reloads. Success toast: "Outlet yang disuplai disimpan."

The option read needs `outlet:read`. A holder of `outlet:update` without `outlet:read` gets the
prerequisite from the RBAC dependency map (existing).

### Outlet screens (slice 1, BR23, BR24)

Floorplans stay as they are (Daftar Outlet list report, Outlet detail object page, Outlet dialog). Only the
supplier part changes.

```wireframe
Tambah Outlet
Nama Outlet *: [            ] | Tipe *: [Retail v]
Gudang Pemasok Utama *: [Pilih gudang FG v]
Gudang lain dan urutan prioritas diatur di Detail Gudang, bagian Outlet yang Disuplai. @muted
Batal @muted | Tambah @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Field "Gudang Pemasok Utama" (Tambah Outlet only) | select of active `FINISH_GOODS` Warehouses in the actor's Warehouse scope (`name`), required | options → existing Warehouse option read of the Outlet form; save → `POST /api/app/outlet` with `primary_warehouse_slug`; a Warehouse outside the scope answers 400 like a missing one (be security SEC-7) | `outlet:create` + a Warehouse read key (`warehouse:read` or a `warehouse:read:<slug>`; fe security F4) | AC30 |
| "Ubah Outlet": supplier part | `supplies[]` sorted by `priority`: `warehouse_name` (link to `/warehouse/<slug>` for a holder of `warehouse:read`, else text), "Prioritas n", read only; the muted line "Gudang pemasok diatur di Detail Gudang, bagian Outlet yang Disuplai." | save → `PUT /api/app/outlet/:slug` without a supplier field | `outlet:update` | AC31, AC32 |
| Outlet detail "Warehouse Pemasok (FG)" | `supplies[]` sorted by `priority`: name (link to `/warehouse/<slug>` with `warehouse:read`), "Prioritas n"; the same muted line | read → `GET /api/app/outlet/:slug` (existing) | `outlet:read` | AC32 |

The ordered picker `supply-warehouse-picker.tsx` leaves the Outlet form.

### Detail Gudang — tab "Stock Opname" (slice 2)

Same layout as the tab "Transfer Stok": the active opname card first, then the history table.

```wireframe
Opname aktif
SO-202611-00001 [Menunggu approval] | Menunggu: Approval oleh Kepala Gudang · Pusat SBY @muted
Riwayat Stock Opname | Rencanakan Opname @primary
NOMOR | STATUS | JADWAL | PERIODE STOK | PJ | DIPOSTING
SO-202610-00003 | Diposting | 12 Okt 2026 | Okt 2026 | Ani | 13 Okt 2026
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Opname aktif | the opname with status `COUNTING`, `COUNTED`, or `WAITING_APPROVAL` (at most one, opname BR6): `document_number`, `status`, the card "Menunggu" (below) | `GET /api/app/warehouse/stock-opname?warehouse=<slug>&view=active&take=1` | `warehouse:opname:read` | AC29 |
| Riwayat table (paged) | `document_number`, `status`, `scheduled_on`, `stock_period`, `pj.name`, `posted_at` | `GET /api/app/warehouse/stock-opname?warehouse=<slug>` | `warehouse:opname:read` | AC29 |
| Rencanakan Opname | – | → existing plan dialog, Warehouse fixed | `warehouse:opname:write` | AC29 |

### Transfer Stok `/warehouse/transfer` (slice 2)

The status tabs get a first tab "Perlu Tindakan Saya" (BR16). It is the default tab when its count
is above 0; else "Semua" is the default. The URL keeps `status_group`. The default comes from the entry link: the menu
item links to `?status_group=my_tasks` when the badge count is above 0; a URL without `status_group` shows "Semua", so a
reload keeps the chosen tab (slice 2 build correction, 2026-11-29).

```wireframe
Transfer Stok | Buat Transfer Stok @primary
Perlu Tindakan Saya (2) @primary | Semua (9) | Draf | Disiapkan | Menunggu Persetujuan | Siap Kirim | Dalam Perjalanan | Selesai | Dibatalkan
NOMOR | ASAL → TUJUAN | STATUS | LANGKAH BERIKUTNYA | DIBUAT
TRF-202611-00004 | Pusat SBY → Bandung | Menunggu Persetujuan Kirim | Setujui kirim
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tab Perlu Tindakan Saya (count) | `group_counts.my_tasks` | `GET /api/app/warehouse/transfer?status_group=my_tasks` | `warehouse:transfer:read` | AC18–AC21 |
| Column Langkah Berikutnya | `next_steps[].label` of the row (each open step the user can take) | same read | same | AC18 |
| Other tabs | unchanged | unchanged | unchanged | – |

### Transfer detail `/warehouse/transfer/$slug` (slice 2)

Below the header: the stepper, then the card "Menunggu". The page actions of the header move into the
card for the step actions (Ajukan, Siapkan, Ajukan Persetujuan, Setujui, Tolak, Kirim, Catat
Penerimaan). The header keeps "Cetak", "Ubah" (draft), and "Batalkan".

```wireframe
TRF-202611-00004 [Menunggu Persetujuan Kirim] | Cetak @muted | Batalkan @muted
Draf ✓ → Packing List ✓ → Disiapkan ✓ → Persetujuan Kirim ● → Siap Kirim → Dalam Perjalanan → Selesai
Menunggu: Persetujuan kirim oleh Kepala Gudang · Pusat SBY
Setujui @primary | Tolak @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Stepper | `status`, `send_approval_required` (A4: "dilewati" when false), the step of a cancel from `timeline[]` (no dates; fe security F5) | read → `GET /api/app/warehouse/transfer/:slug` | any transfer key | AC23 |
| Card Menunggu, one line per open step | `next_steps[]`: `label`, `role` (shown as "Staf Gudang" or "Kepala Gudang", A6), `warehouse.name`, `can_act`, `reason` | same read | same | AC23, AC24 |
| Step buttons | shown when `can_act` is true; same endpoints as today | existing `POST /api/app/warehouse/transfer/:slug/<action>` | the key of the step | AC24 |
| Reason line | shown when `can_act` is false: "Anda tidak punya izin <langkah>.", "Gudang <nama> di luar akses Anda.", or "Anda ikut menyiapkan transfer ini. Persetujuan kirim dilakukan oleh pengguna lain." | – | – | AC23 |

### Stock Opname `/warehouse/stock-opname` and detail (slice 2)

The list gets view tabs "Perlu Tindakan Saya" and "Semua" above the filter row; the first is the
default when its count is above 0 (BR20), through the entry link `?view=my_tasks` as on Transfer Stok. The detail gets the stepper (Direncanakan → Penghitungan →
Persetujuan → Diposting; "Persetujuan" shows "dilewati" for a `COUNTED` path) and the card
"Menunggu" (BR21).

```wireframe
Stock Opname | Rencanakan Opname @primary
Perlu Tindakan Saya (1) @primary | Semua (5)
Cari nomor | Semua gudang | Semua status | Periode stok
NOMOR | GUDANG | STATUS | LANGKAH BERIKUTNYA | JADWAL | PJ
SO-202611-00001 | Pusat SBY | Menunggu approval | Setujui atau kembalikan | 27 Nov 2026 | Ani
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tab Perlu Tindakan Saya (count) | `view_counts.my_tasks` | `GET /api/app/warehouse/stock-opname?view=my_tasks` | `warehouse:opname:read` | AC26, AC27 |
| Column Langkah Berikutnya | `next_steps[].label` | same read | same | AC26 |
| Detail stepper | `status`, the decision history | `GET /api/app/warehouse/stock-opname/:slug` | `warehouse:opname:read` | AC28 |
| Detail card Menunggu | `next_steps[]`: `label`, `role` and `pic_name` (shown as "PJ: <nama>" for a PJ step, else "Kepala Gudang"), `warehouse.name`, `can_act`, `reason` | same read | same | AC28 |

### Menu badge (slice 2)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Badge on "Transfer Stok" | `transfer` when above 0 | `GET /api/app/warehouse/my-tasks/count` | `warehouse:transfer:read` (else the field is absent) | AC22 |
| Badge on "Stock Opname" | `opname` when above 0 | same | `warehouse:opname:read` (else absent) | AC22 |

The count refreshes when a page opens, after the user's own transfer or opname action, and on window
focus (A3). It follows the existing PO badge pattern (`sidebar.config.ts:764-777`).

### Role editor — panel "Gudang" (slice 2)

The panel has three parts in order: Cakupan, Level, Peran Gudang. The separate step "Aksi
transfer" and the opname level control go away (user, design session).

```wireframe
Gudang
Cakupan: ( ) Tidak ada akses (o) Semua gudang ( ) Gudang tertentu
Level: (o) Lihat data ( ) Lihat data + stok ( ) Kelola master
Peran Gudang (Transfer Stok dan Stock Opname)
( ) Lihat saja | (o) Staf Gudang | ( ) Kepala Gudang | ( ) Kustom
Staf Gudang: buat draft, siapkan, kirim, catat penerimaan transfer; rencanakan dan hitung opname. @muted
Toleransi SO hanya lewat Kustom. @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Peran Gudang radio | the preset that equals the held keys, else "Kustom" (`warehouseRoleOf`) | – | `system:role:manage` | AC15, AC16 |
| Preset line | the actions of the chosen preset in words | – | – | AC15 |
| Kustom | expands the twelve key checkboxes, grouped "Transfer Stok" and "Stock Opname" | – | – | AC16 |
| Disabled state | with Cakupan "Tidak ada akses": the radio is disabled; a held key can be cleared | – | – | AC17 |
| Warning (transfer AC51) | with Cakupan "Tidak ada akses" and held keys: "Izin berikut belum berlaku karena Jabatan ini belum punya Akses Gudang: <daftar>. Pilih Akses Gudang lebih dulu."; with no held key: "Akses Gudang belum diatur. Peran Gudang hanya berlaku di gudang yang ada di Akses Gudang. Pilih Akses Gudang lebih dulu." | – | – | AC17; transfer AC51 |
| Preset with a key the actor cannot delegate | that preset radio is disabled with "Tidak bisa didelegasikan" | – | – | AC15 |
| Simpan | the Role keys | existing Role update endpoint | `system:role:manage` | AC15 |

## Permission matrix

Roles: A = Cakupan all + Kelola master + `outlet:update`; M = Cakupan all + Kelola master, no
`outlet:update`; K = Kepala Gudang, Cakupan `gfg-sby`; S = Staf Gudang, Cakupan `gfg-sby`;
L = Lihat saja, Cakupan `gfg-sby`; N = no Warehouse access. A system position is allowed everywhere
except the actor rules.

| Action | A | M | K | S | L | N |
|---|---|---|---|---|---|---|
| See Daftar Gudang | allow | allow | allow (gfg-sby only) | allow (gfg-sby only) | allow (gfg-sby only) | deny |
| See column Transfer aktif | allow | deny | allow | allow | allow | deny |
| Edit Data Gudang | allow | allow | deny | deny | deny | deny |
| Edit Toleransi SO | deny (no key) | deny (no key) | deny | deny | deny | deny |
| Edit Gudang yang Dipasok | allow | allow | deny | deny | deny | deny |
| Edit Outlet yang Disuplai | allow | deny | deny | deny | deny | deny |
| See tab Stock Opname | deny (no key) | deny (no key) | allow | allow | allow | deny |
| See "Perlu Tindakan Saya" (transfer, opname) | deny (no key) | deny (no key) | allow | allow | allow (always empty) | deny |
| Approve send, receipt, loss, opname | deny | deny | allow (not own preparation, check, loss, or PJ) | deny | deny | deny |
| Change Peran Gudang of a Role | needs `system:role:manage` | same | same | same | same | same |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Ubah Data Gudang | `name`, `type`, `stock_role`, `address`, `latitude`, `longitude` of `RequestWarehouseSchema` | 400/422 → the field; 409 `WAREHOUSE_HAS_SUPPLY` → Alert in the dialog; 403 → error toast | implemented (slice 1) |
| Ubah Outlet yang Disuplai | `outlet_slugs`, `primary_outlet_slugs` of `RequestWarehouseOutletSupplySchema` | 400 `WAREHOUSE_OUTLET_SUPPLY_INVALID` and 422 → the field; 403 → error toast; 404 → error toast and reload | implemented (slice 1) |
| Ubah Gudang yang Dipasok | `supplies_to_warehouse_slugs` (unchanged) | unchanged | implemented (slice 1, one direction only) |
| Tambah Outlet | `primary_warehouse_slug` replaces `supply_warehouse_slugs` (`RequestOutletSchema`) | 400 (not FG, trashed, missing) and 422 → the field | implemented (slice 1) |
| Ubah Outlet | no supplier field (`UpdateOutletSchema`) | unchanged | implemented (slice 1) |

## States

- Daftar Gudang: the four empty cases stay (DS-G06). The counts show "0", never empty.
- Dipasok dari, empty: "Gudang ini belum punya gudang pemasok. Pemasok diatur di Detail Gudang
  pemasok, bagian Gudang yang Dipasok."
- Outlet yang Disuplai, empty: "Gudang ini belum menyuplai outlet."
- Outlet dialog options loading: "Memuat..." and the field is disabled.
- Perlu Tindakan Saya, empty: "Tidak ada transfer yang menunggu tindakan Anda." (opname: "Tidak ada
  stock opname yang menunggu tindakan Anda.")
- Card Menunggu, final status: `COMPLETED` → "Transfer selesai."; `CANCELLED` → "Transfer dibatalkan:
  <alasan>." (opname: "Stock opname dibatalkan: <alasan>."); `POSTED` → "Stock opname diposting."
- Card Menunggu line: "Menunggu: <frasa langkah> oleh <Peran Gudang> · <gudang>" with a noun phrase per step code, for example
  "Persetujuan kirim", "Approval" (slice 2 build). Receipt, loss, and return decisions keep their buttons in their sections; the
  card line links to the section (plan N8).
- Tab Stock Opname: an error of the active opname read or its detail shows the generic Alert and "Coba Lagi"; the history page
  is in the URL (`opname_page`).
- Tab Stock Opname, no opname: "Belum ada stock opname di gudang ini."
- Badge count failed or loading: no badge (PO badge pattern).
