# Item — UI

Two screens with the flow of "Daftar Produk" and "Daftar RM" (BR12). Both read the same `items` table, split by type. FG items are created and edited only through the FG Builder page; RM items through a dialog, as RM today (BR19). The branch has two plans: plan 1 (foundation: API, both lists, RM dialog, import, export) and plan 1a (FG Builder), both on `feature/items-fg-rm` (user, 2026-11-27).

## Screen flow

```mermaid
flowchart LR
  S[Sidebar: Finish Goods / Raw Material] --> L[Item list]
  L -->|FG: Tambah / Edit row| FB[FG Builder page]
  L -->|RM: Tambah / Edit row| C[RM create or edit dialog]
  L -->|Hapus row| D[Trash confirm]
  L -->|tab Sampah, Pulihkan| R[Restore confirm]
  L -->|tab Sampah, Kosongkan Sampah| K[Clean Trash confirm]
  L -->|select rows, Ubah Status| B[Bulk status dialog]
  L -->|Import| I[Import page]
  I -->|Kembali| L
  L -->|Export CSV| X[CSV download]
```

Entry: the sidebar menu "Finish Goods" opens the list with type FG; "Raw Material" opens it with type RM. Each menu shows only with the read key of its type (BR13, BR14).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/item/fg` (`app/(application)/item/fg/index.tsx`) | FG item list | `item:fg:read` | create, edit, bulk status (`item:fg:write`); Trash, restore, Clean Trash (`item:fg:delete`); export (`item:fg:read`) | implemented (plan 1) |
| `/item/fg/import` | FG item import | `item:fg:read` | execute (`item:fg:write`) | implemented (plan 1) |
| `/item/fg/builder` (search `id` for edit) | FG Builder: create and edit an FG item | create: `item:fg:write`; edit (with `id`): `item:fg:read` and `item:fg:write` | save (`item:fg:write`) | implemented (plan 1a) |
| `/item/rm` (`app/(application)/item/rm/index.tsx`) | RM item list | `item:rm:read` | create, edit, bulk status (`item:rm:write`); Trash, restore, Clean Trash (`item:rm:delete`); export (`item:rm:read`) | implemented (plan 1) |
| `/item/rm/import` | RM item import | `item:rm:read` | execute (`item:rm:write`) | implemented (plan 1) |

The FG and RM screens are one component set with a type parameter. Labels below name the FG text first, the RM text second.

## Elements

### List `/item/fg` and `/item/rm`

Floorplan: list report (DS-F), as "Daftar Produk".

```wireframe
Finish Goods | Raw Material
Daftar Utama | Discontinue | Sampah
Cari SKU, nama, satuan, atau kategori | Kategori | Status | Satuan | Others | Ukuran (FG) | Gender (FG) | Atur Ulang | Muat Ulang Daftar | Import | Ekspor (CSV, Cetak PDF, pilih kolom) | Tambah @primary
25 terpilih | Ubah Status | Tandai Others | Batal Others | CSV Terpilih | Cetak Terpilih | Batal
SKU | Nama | Kategori | Satuan | Ukuran / Min Stock | Gender (FG) | Others | Status | Diperbarui | Aksi @table
Paginasi @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tabs Daftar Utama, Discontinue, Sampah | – | filter → `GET /api/app/item/{fg,rm}?view=main\|discontinue\|trash` | read | AC19 |
| Search, Kategori, Status | `item_categories.name` | filter → `GET /api/app/item/{fg,rm}?search&category_id&status`; categories → `GET /api/app/item/category` | read | AC19 |
| Table row (FG) | `sku`, `name`, `category`, `unit`, `size`, `gender`, `status`, `updated_at` | – | `item:fg:read` | AC1 |
| Table row (FG), Others (N8) | `is_others` | – | `item:fg:read` | AC2a |
| Table row (RM) | `sku`, `name`, `category`, `unit`, `min_stock`, `is_others`, `status`, `updated_at` | – | `item:rm:read` | AC9 |
| Tambah | – | FG → `/item/fg/builder`; RM → RM create dialog | write | AC1 |
| Edit (row menu) | – | FG → `/item/fg/builder?id=<id>`; RM → RM edit dialog | write | AC3 |
| Hapus (row menu) | `sku`, `name` | → Trash confirm → `DELETE /api/app/item/{fg,rm}/:id` | delete | AC10 |
| Pulihkan (row menu, tab Sampah) | `sku`, `name` | → Restore confirm → `PATCH /api/app/item/{fg,rm}/:id/restore` | delete | AC10 |
| Kosongkan Sampah (tab Sampah) | count of items in Trash | → Clean Trash confirm → `DELETE /api/app/item/{fg,rm}/trash` | delete | AC5 |
| Selection + Ubah Status | count selected | → Bulk status dialog → `PATCH /api/app/item/{fg,rm}/status` | write | AC8 |
| Export CSV, CSV Terpilih | – | `POST /api/app/item/{fg,rm}/report/csv` (`scope` ALL or SELECTED) | read | AC14 |
| Import | – | → `/item/{fg,rm}/import` | read | AC12 |
| Empty state (DS-W05) | Headline "Belum Ada Produk" / "Belum Ada Bahan Baku"; description "Tambah item atau import CSV untuk mulai."; action Tambah (with write). Sampah: "Sampah Produk Kosong" / "Sampah Bahan Baku Kosong", description "Item yang dihapus muncul di sini.", no action | – | read | – |

### FG Builder `/item/fg/builder` (plan 1a, implemented)

Floorplan: wizard page (DS-W), as the FG Builder of "Daftar Produk". Slice 1a has the item steps only; recipe, forecast, and supplier steps come with their slices (user, 2026-11-27). With `id`, the page loads the item and saves with `PUT`.

```wireframe
Builder Finish Goods
1 Identitas | 2 Detail | 3 Review
Identitas: SKU | Nama | Kategori (pilih atau buat baru) | Satuan
Detail: Ukuran | Gender | Others | Status | Deskripsi
Review: ringkasan semua field
Kembali @muted | Lanjut | Simpan @primary
```

### RM create and edit dialog

Floorplan: object page in a dialog (DS-O), as the RM form. The type is fixed by the screen; the dialog shows no type field (BR1).

```wireframe
Tambah Raw Material | Edit Raw Material
SKU | Nama
Kategori (pilih atau buat baru) | Satuan
Status | Deskripsi
Min Stock | Others
Batal @muted | Simpan @primary
```

The fields below serve both the FG Builder and the RM dialog.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| SKU | `sku` | – | write | AC4, AC6, AC7 |
| Kategori combobox (creatable) | `item_categories.name` | lookup → `GET /api/app/item/category?search`; a new name goes in the body as `category` | write | AC9 |
| Satuan | master unit list, creatable (BR21) | lookup; a new name in the body | write | AC1, AC23 |
| Ukuran (FG) | FG size list (`finish_good_sizes`), creatable (BR21) | lookup; a new size in the body | `item:fg:write` | AC1, AC23 |
| Gender (FG), Min Stock (RM), Others (both, N8) | `gender`; `min_stock`; `is_others` | – | write | AC1, AC2, AC2a |
| Simpan (create) | – | `POST /api/app/item/{fg,rm}` | write | AC1, AC4 |
| Simpan (edit) | – | `PUT /api/app/item/{fg,rm}/:id`; the builder loads with `GET /api/app/item/fg/:id` | write | AC3, AC20 |
| Field errors | server `details` per field | – | – | AC4, AC6 |

### Confirm dialogs

`ConfirmDialog`, destructive style for Hapus and Kosongkan Sampah.

| Dialog | Text | Endpoint | AC |
|---|---|---|---|
| Hapus | "Pindahkan \"<name>\" (<sku>) ke Sampah?" | `DELETE /api/app/item/{fg,rm}/:id` | AC10 |
| Pulihkan | "Pulihkan \"<name>\" (<sku>)?" | `PATCH /api/app/item/{fg,rm}/:id/restore` | AC10 |
| Kosongkan Sampah | "Hapus permanen <n> item di Sampah? SKU-nya bisa dipakai lagi." | `DELETE /api/app/item/{fg,rm}/trash` | AC5 |

### Bulk status dialog

As the FG bulk status dialog: count selected, one status select (Active, New Launching, Discontinue), Batal, Ubah Status. Maximum 500 items per change, as FG. AC8.

### Import page `/item/fg/import` and `/item/rm/import`

Floorplan: wizard page (DS-W), as the FG and RM import pages: upload, preview table with a row result ("baru", "update", "pulihkan", error), execute, progress.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Download template | the import columns of the type ([api.md#csv-columns](api.md#csv-columns)) | client file | read | AC14 |
| Upload | – | `POST /api/app/item/{fg,rm}/import/preview` | read | AC12 |
| Preview table | row number, `sku`, result ("baru", "update", "pulihkan", "dilewati"), row error | the `POST` preview response; after a page reload with `import_id` in the URL, `GET /api/app/item/{fg,rm}/import/preview/:import_id` loads it again | read | AC12, AC13, AC25, AC26 |
| Jalankan Import | – | `POST /api/app/item/{fg,rm}/import/execute` | write | AC12 |
| Progress | processed, created, updated, restored, failed | `GET /api/app/item/{fg,rm}/import/status/:import_id` | read | AC12 |


### Additions of the FG and RM behavior review (N9)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Filters Satuan, Others; FG: Ukuran, Gender | `unit`, `is_others`, `size`, `gender` | `GET /api/app/item/{fg,rm}?unit_id&is_others&size&gender` | read | AC29 |
| Atur Ulang | – | clears search and filters (URL) | read | AC29 |
| Ubah Status (row menu) | `status` | `PATCH /api/app/item/{fg,rm}/status` with one id | write | AC8 |
| Hapus Permanen (row menu, tab Sampah) | `sku`, `name` | ConfirmDialog → `DELETE /api/app/item/{fg,rm}/:id/permanent` | delete | AC28 |
| Tandai Others, Batal Others (selection) | count selected | `PATCH /api/app/item/{fg,rm}/others` | write | AC24 |
| Cetak PDF, Cetak Terpilih, pilih kolom | chosen columns | `POST /api/app/item/{fg,rm}/report/print` | read | AC27 |
| Import mode (import page) | Update (default), Skip | `POST /api/app/item/{fg,rm}/import/execute` with `mode` | write | AC25 |
| Empty states | no data: "Belum Ada Produk/Bahan Baku"; filtered: "Produk/Bahan Baku Tidak Ditemukan — Ubah kata kunci atau atur ulang filter." with Atur Ulang; Discontinue tab: "Belum Ada Produk Discontinue"; Sampah: "Sampah … Kosong"; error alert with "Muat Ulang Daftar" | – | read | – |
| SKU on edit (FG Builder, RM dialog) | `sku` read only | – | write | AC22 |
| Satuan, Kategori, Ukuran (FG) | creatable combobox: pick or type a new name (BR21) | lookups; a new name goes in the body by name | write | AC23 |

### Sidebar

| Element | Data shown | Action | Permission | AC |
|---|---|---|---|---|
| "Finish Goods" | – | → `/item/fg` | `item:fg:read` | AC18 |
| "Raw Material" | – | → `/item/rm` | `item:rm:read` | AC18 |

Both entries sit in the "Data master" group, right after "Daftar Produk" and "Daftar RM" (BR13).

## Permission matrix

| Action (permission) | FG editor (`item:fg:*`) | RM editor (`item:rm:*`) | FG viewer (`item:fg:read`) | No item key |
|---|---|---|---|---|
| FG list, export, import preview (`item:fg:read`) | allow | deny | allow | deny |
| FG create, edit, bulk status, import execute (`item:fg:write`) | allow | deny | deny | deny |
| FG Trash, restore, Clean Trash (`item:fg:delete`) | allow | deny | deny | deny |
| RM list, export, import preview (`item:rm:read`) | deny | allow | deny | deny |
| RM create, edit, bulk status, import execute (`item:rm:write`) | deny | allow | deny | deny |
| RM Trash, restore, Clean Trash (`item:rm:delete`) | deny | allow | deny | deny |
| Item category list (global lookup) | allow | allow | allow | allow |

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| `/item/fg` | paged, list window of ADR 0013 (`0013-list-offset-window.md`) | 25 | – | 30 s | 2026-11-27, user ("follow the base code": FG list is paged) |
| `/item/rm` | paged, list window of ADR 0013 (`0013-list-offset-window.md`) | 25 | – | 30 s | 2026-11-27, user (RM list is paged) |
