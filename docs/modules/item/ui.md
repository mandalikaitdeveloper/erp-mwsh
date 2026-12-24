> History note (S12b, 2026-12-18): this file uses terms of the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM). S12 removes those masters. Read each hit of these terms as history. Items replace them (`docs/modules/item/`).

# Item — UI

Two screens with the flow of "Daftar Produk" and "Daftar RM" (BR12). Both read the same `items` table, split by type. FG items are created and edited only through the FG Builder, a wizard in a side panel on the FG list; RM items through a side-panel form (BR19, DS-F04 as changed by the user on 2026-11-28). Mass edit (Ubah Status, Ubah Others) also opens a side panel. A `Dialog` is used only for confirmations. The branch has two plans: plan 1 (foundation) and plan 1a (FG Builder and the screen-pattern fixes of N10), both on `feature/items-fg-rm`.

> **Update 2026-11-30 ([ui-revisions](../ui-revisions/ui.md)):** the filter row is the search box plus one "Filter" dialog; the table toolbar shows "CSV" and "Print PDF" (visible columns, no picker) and an "Aksi" menu for selected rows; every side panel is one column. Where this file says otherwise, the ui-revisions file wins.

## Screen flow

```mermaid
flowchart LR
  S[Sidebar: Finish Goods / Raw Material] --> L[Item list]
  L -->|FG: Tambah / Ubah row| FB[FG Builder side panel]
  L -->|RM: Tambah / Ubah row| C[RM side panel form]
  L -->|Hapus row| D[Trash confirm]
  L -->|tab Sampah, Pulihkan| L
  L -->|tab Sampah, Kosongkan Sampah| K[Clean Trash confirm]
  L -->|select rows, Ubah Status or Ubah Others| B[Mass-edit side panel]
  L -->|Import| I[Import page]
  I -->|Kembali| L
  L -->|Ekspor| X[CSV download or print]
```

Entry: the sidebar menu "Finish Goods" opens the list with type FG; "Raw Material" opens it with type RM. Each menu shows only with the read key of its type (BR13, BR14).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/item/fg` (`app/(application)/item/fg/index.tsx`) | FG item list | `item:fg:read` | create, edit, bulk status (`item:fg:write`); Trash, restore, Clean Trash (`item:fg:delete`); export (`item:fg:read`) | implemented (plan 1) |
| `/item/fg/import` | FG item import | `item:fg:read` | execute (`item:fg:write`) | implemented (plan 1) |
| `/item/fg?panel=create` or `?panel=edit&id=<id>` (side panel on the FG list) | FG Builder: create and edit an FG item | create: `item:fg:write`; edit: `item:fg:read` and `item:fg:write` | save (`item:fg:write`) | implemented (plan 1a T15; `/item/fg/builder` redirects to the panel) |
| `/item/rm` (`app/(application)/item/rm/index.tsx`) | RM item list | `item:rm:read` | create, edit, bulk status (`item:rm:write`); Trash, restore, Clean Trash (`item:rm:delete`); export (`item:rm:read`) | implemented (plan 1) |
| `/item/rm/import` | RM item import | `item:rm:read` | execute (`item:rm:write`) | implemented (plan 1) |

The FG and RM screens are one component set with a type parameter. Labels below name the FG text first, the RM text second.

## Elements

### List `/item/fg` and `/item/rm`

Floorplan: list report (DS-F), as "Daftar Produk".

```wireframe
Finish Goods (h1) | Tambah @primary
Daftar Utama (n) | Discontinue (n) | Sampah (n)
Cari SKU, nama, satuan, atau kategori | Kategori | Status | Satuan | Others | Ukuran (FG) | Gender (FG) | Atur Ulang (only while a filter is active)
Produk (374) · 25 terpilih [x] · Ubah Status · Ubah Others · … | Muat Ulang Daftar | Kolom | Ekspor ▾ (Baris Terpilih: CSV, Cetak / Semua Hasil Filter: CSV, Cetak, Pilih Kolom) | Lainnya ▾ (Import)
[ ] SKU (bold, fixed) | Nama | Kategori | Satuan | Ukuran / Min Stock (right) | Gender (FG) | Others | Status (pill) | Diperbarui | ⋯ @table
Paginasi @muted
```

Sampah tab (DS-B06): no Tambah, no Import, no Ekspor or Cetak, no Kolom, no routine Muat Ulang; search, filters, and tabs stay; "Kosongkan Sampah" on the right of the toolbar; row actions "Pulihkan" and "Hapus Permanen" (destructive, last); row selection off.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tabs Daftar Utama, Discontinue, Sampah | – | filter → `GET /api/app/item/{fg,rm}?view=main\|discontinue\|trash` | read | AC19 |
| Search, Kategori, Status | `item_categories.name` | filter → `GET /api/app/item/{fg,rm}?search&category_id&status`; categories → `GET /api/app/item/category` | read | AC19 |
| Table row (FG) | `sku`, `name`, `category`, `unit`, `size`, `gender`, `status`, `updated_at` | – | `item:fg:read` | AC1 |
| Table row (FG), Others (N8) | `is_others` | – | `item:fg:read` | AC2a |
| Table row (RM) | `sku`, `name`, `category`, `unit`, `min_stock`, `is_others`, `status`, `updated_at` | – | `item:rm:read` | AC9 |
| Tambah | – | FG → FG Builder side panel (`panel=create`); RM → RM side panel | write | AC1, AC21a |
| Ubah (row menu) | – | FG → FG Builder side panel (`panel=edit&id=<id>`); RM → RM side panel | read and write | AC3 |
| Hapus (row menu) | `sku`, `name` | → Trash confirm → `DELETE /api/app/item/{fg,rm}/:id` | delete | AC10 |
| Pulihkan (row menu, tab Sampah) | `sku`, `name` | → Restore confirm → `PATCH /api/app/item/{fg,rm}/:id/restore` | delete | AC10 |
| Kosongkan Sampah (tab Sampah) | count of items in Trash | → Clean Trash confirm → `DELETE /api/app/item/{fg,rm}/trash` | delete | AC5 |
| Selection + Ubah Status | count selected | → mass-edit side panel → `PATCH /api/app/item/{fg,rm}/status` | write | AC8 |
| Export CSV, CSV Terpilih | – | `POST /api/app/item/{fg,rm}/report/csv` (`scope` ALL or SELECTED) | read | AC14 |
| Import | – | → `/item/{fg,rm}/import` | read | AC12 |
| Empty state (DS-W05) | Headline "Belum Ada Produk" / "Belum Ada Bahan Baku"; description "Tambah item atau import CSV untuk mulai."; action Tambah (with write). Sampah: "Sampah Produk Kosong" / "Sampah Bahan Baku Kosong", description "Item yang dihapus muncul di sini.", no action | – | read | – |

### Screen design decisions (frontend-design, 2026-11-28)

The first design skipped `frontend-design` (README Clarifications). These decisions follow `docs/DESIGN.md` → Screen
Patterns, including the side-panel rule of DS-F04 (user decision 2026-11-28), and replace any older line of this file
that differs. Audit of the built screens: plan 1a N10. Status: implemented (plan 1a T13–T23).

| Screen | Decision | Rules |
|---|---|---|
| Lists | Task: a master data editor finds FG or RM items and acts on them, daily. Floorplan: list report. Order: h1 with "Tambah" (the one primary action) beside it, tabs with counts, filter row, table | DS-F01, F02, F06, B01 |
| Lists | One table toolbar: count and selected count with a clear control on the left, selection actions next to it ("Ubah Status", "Ubah Others"); on the right "Muat Ulang Daftar", "Kolom", "Ekspor", "Lainnya" (Import). "Ekspor" is one menu: group "Baris Terpilih" (CSV, Cetak) only with a selection, group "Semua Hasil Filter" (CSV, Cetak), and "Pilih Kolom" outside both groups because it applies to both | DS-B02, B04, `list-and-table.md` → Export |
| Lists | SKU is the first data column, bold, not hideable (`enableHiding: false`); Ukuran, Min Stock, and the import row number right-aligned with their headers; headers written in title case in the source; Status as `StatusPill`; empty cell "—" | DS-G02, G03, W02 |
| Lists | Row actions in one "Pilih aksi" menu (accessible name with the SKU): "Ubah Produk"/"Ubah Bahan Baku", "Ubah Status", separator, "Hapus" (destructive, ConfirmDialog "Hapus produk GOR-30?" with "Hapus" and "Batal"). Hide what the user cannot use | DS-G04, W04, O06 |
| Lists | Sampah (DS-B06): hide Tambah, Import, Ekspor, Cetak, Kolom, routine reload; row actions "Pulihkan" (no confirmation, DS-M03) and, after a separator, "Hapus Permanen" (confirms); "Kosongkan Sampah" on the right; its confirmation names the whole Trash count of the type (from the server, not the filtered count) and says it includes items outside the filter; it shows whenever Trash has items | DS-B06, M03 |
| Lists | Empty cases with their own text in sentence case: no item yet ("Belum ada produk", description, "Tambah" when permitted), no result ("Produk tidak ditemukan", hint, "Atur Ulang"), load failed (what failed, "Muat Ulang Daftar"), Sampah empty. Clear-search icon button: label "Kosongkan Pencarian" with a Tooltip | DS-G06, W02, W05, B05 |
| Mass edit | "Ubah Status" and "Ubah Others" open a side panel (`Sheet`): one select with a visible label, "Pertahankan Nilai" first (preselected when values differ; the shared value when all match), the affected count, finishing action "Simpan" (success variant) enabled after a different value. Above 500 selected rows the action shows why it is unavailable | DS-F04, O02, O01, O03, B01 |
| RM form | Side panel (`Sheet`) "Tambah Bahan Baku" / "Ubah Bahan Baku <SKU>": one column; every required field (SKU, Nama, Kategori, Satuan) shows the wrapper mark; SKU on edit as plain text; finishing action "Tambah" (create) or "Simpan" (edit), success variant, "Batal"; with changed data a close asks "Buang perubahan?" ("Buang", "Batal") | DS-F04, O01, O03, O05, W01, B01 |
| FG Builder | Wizard in a side panel opened from the FG list (it belongs to the list, DS-F05): URL state on `/item/fg` (`panel=create` or `panel=edit&id=<id>`), so a reload reopens it; the `/item/fg/builder` route stays only as a redirect: `/item/fg/builder` → `/item/fg?panel=create`, `/item/fg/builder?id=<id>` → `/item/fg?panel=edit&id=<id>` (old links keep working). One title "Produk Baru" / "Ubah Produk <SKU>", `Stepper` Identitas, Detail, Tinjau; the button before the summary is "Tinjau"; the read-only summary has "Ubah" per section; submit only from Tinjau: "Tambah" (create) or "Simpan" (edit), success variant; required marks on every required field; SKU on edit as plain text | DS-F04, F05, O01, O03, W01, B01 |
| FG Builder | Unsaved-changes guard (user decision 2026-11-28): closing the panel ("Batal", Esc, outside click) with changed data asks "Buang perubahan?" ("Buang", "Batal"); in-app navigation or a tab close with changed data uses the `useBlocker` question "Tinggalkan halaman tanpa menyimpan?" ("Tinggalkan", "Batal"); no question when nothing changed. Pattern: `features/purchase/po/use.po-unsaved-guard.ts` with `useBlocker`. A load failure in edit mode shows the Alert with "Muat Ulang" | DS-O05, G06 |
| FG Builder | Gender and Status: `SelectForm` (3 options each; DS-O02 allows a select for 2 to 12 — no radio primitive exists, DS-N04 Known Deviation, and a new dependency is out of scope); Kategori, Satuan, Ukuran: creatable comboboxes with server search | DS-O02 |
| Import page | Wizard page (stand-alone): Unggah, Pratinjau, Jalankan; file picked through a hidden input and a "Pilih File" button; mode select with visible label "Mode Import" and options "Perbarui" (default) and "Lewati"; submit "Jalankan Import" only from Pratinjau; the progress and counts show under step "3. Jalankan"; a completed job shows "Import selesai. <n> dibuat, <n> diperbarui, <n> dipulihkan, <n> gagal." (with a note when rows failed) and "Kembali ke Daftar" (QA B2 B1, plan 1a T22); a failed preview reload or status poll shows its own load-failed Alert with a retry | DS-F05, G06, M01, M05, `DESIGN.md` → Do's and Don'ts |
| All saves | A lost answer shows the uncertain outcome (DS-M07) with `components/ui/mutation-outcome-notice.tsx` (precedent: `purchase/tracking/components/tracking-shipment-outcome.tsx`): read-only form, warning Alert "Status penyimpanan belum pasti", footer primary "Kirim Ulang", close question "Tutup tanpa memastikan status?". The client never claims a save it cannot prove: a resend of a create that answers SKU_TAKEN keeps the uncertain outcome and offers "Periksa Data", which opens the list of the type filtered by that SKU (a user without the read key sees the same text without the link); an edit resend that answers STALE_VERSION shows the stale message and "Muat Ulang" | DS-M07 |
| Messages | Success toast names the object without "berhasil" ("Produk GOR-30 ditambahkan"); an error says what happened and what to do, with no code or API field name ("SKU sudah dipakai item lain. Pakai SKU lain."); the server message is shown only through the shared error mapper | DS-M01, W03 |
| Wording | One term per meaning: "Ubah" (not "Edit"), "Ekspor" (not "Export"), "Tinjau" (not "Review"), "Kembali ke Daftar"; title case for titles, tabs, buttons, headers; sentence case for messages and empty states | DS-W01, W02 |

### FG Builder (side panel on `/item/fg`; plan 1a, the panel form implemented in T15)

Floorplan: wizard page (DS-W), as the FG Builder of "Daftar Produk". Slice 1a has the item steps only; recipe, forecast, and supplier steps come with their slices (user, 2026-11-27). With `id`, the page loads the item and saves with `PUT`.

```wireframe
Side panel title: Produk Baru (edit: Ubah Produk <SKU>)
Stepper: 1 Identitas | 2 Detail | 3 Tinjau (built later: Identitas | Detail | Pembelian | Tinjau; F2 planned: Identitas | Detail | Resep | Pembelian | Tinjau, see production/recipe/ui.md → F2 delta)
Identitas: SKU (edit: plain text) | Nama | Kategori (combobox, creatable) | Satuan (combobox, creatable)
Detail: Ukuran (combobox, creatable, right-aligned number) | Gender (select: Women, Men, Unisex) | Others (checkbox) | Status (select: Active, New Launching, Discontinue) | Deskripsi
Tinjau: read-only summary per section, each with "Ubah" back to its step
Footer: Batal | Kembali | Tinjau (before the summary) or Tambah @success (create) / Simpan @success (edit) on Tinjau
```

### RM create and edit side panel

Floorplan: object page in a side panel (DS-F04). The type is fixed by the screen; the panel shows no type field (BR1). One column; footer "Batal" and "Tambah" (create) or "Simpan" (edit), success variant; SKU on edit as plain text (see Screen design decisions).

```wireframe
Tambah Bahan Baku | Ubah Bahan Baku <SKU>
SKU | Nama
Kategori (pilih atau buat baru) | Satuan
Status | Deskripsi
Min Stock | Others
Batal @muted | Tambah or Simpan @success
```

The fields below serve both the FG Builder and the RM side panel.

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
| Hapus | "Hapus produk <sku>?" (FG) or "Hapus bahan baku <sku>?" (RM); buttons "Hapus" and "Batal" | `DELETE /api/app/item/{fg,rm}/:id` | AC10 |
| Hapus Permanen | "Hapus permanen produk <sku>? SKU-nya bisa dipakai lagi." with "Hapus Permanen" and "Batal" | `DELETE /api/app/item/{fg,rm}/:id/permanent` | AC28 |
| Kosongkan Sampah | "Kosongkan Sampah? <n> produk di Sampah dihapus permanen, termasuk yang tidak tampil karena filter. SKU-nya bisa dipakai lagi." with "Kosongkan Sampah" and "Batal"; <n> is the whole Trash count of the type from the server | `DELETE /api/app/item/{fg,rm}/trash` | AC5 |

### Mass-edit side panel (Ubah Status, Ubah Others)

One side panel for both actions: the selected count and the affected count, one select with a visible label ("Status baru" or "Others") whose first option is "Pertahankan Nilai" (preselected when the rows differ; the shared value when all rows match), footer "Batal" and "Simpan" (success variant, enabled after a different value). Maximum 500 items per change; above that the action shows why it is unavailable. AC8, AC24.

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
| Ubah Others (selection) | count selected; select "Pertahankan Nilai" / "Aktif" / "Nonaktif" | mass-edit side panel → `PATCH /api/app/item/{fg,rm}/others` | write | AC24 |
| Cetak PDF, Cetak Terpilih, pilih kolom | chosen columns | `POST /api/app/item/{fg,rm}/report/print` | read | AC27 |
| Import mode (import page) | Update (default), Skip | `POST /api/app/item/{fg,rm}/import/execute` with `mode` | write | AC25 |
| Empty states | no data: "Belum Ada Produk/Bahan Baku"; filtered: "Produk/Bahan Baku Tidak Ditemukan — Ubah kata kunci atau atur ulang filter." with Atur Ulang; Discontinue tab: "Belum Ada Produk Discontinue"; Sampah: "Sampah … Kosong"; error alert with "Muat Ulang Daftar" | – | read | – |
| SKU on edit (FG Builder, RM side panel) | `sku` as plain text | – | write | AC22 |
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

## S3a-1 delta (production recipe)

Designed by [production/recipe/ui.md](../production/recipe/ui.md#item-screens-delta-of-br26-br30-and-br36) (BR26, BR30, BR36 of [production/recipe/README.md](../production/recipe/README.md)). Status: implemented on the branch, QA pending.

| Element | Change |
|---|---|
| "Hapus" confirmation, FG item with a recipe | For a user with `production:recipe:write`: the text "Produk ini punya Resep (BOM) dengan n bahan." and a checkbox "Hapus juga Resep (BOM)", unticked. A ticked box sends `delete_recipe` and the row `version`. For a user with `production:recipe:read` only: the same text with the note that the recipe stays, and no box. An FG item without a recipe, or a user without `production:recipe:read`, sees the existing dialog |
| "Hapus" result and errors | The toast adds "dan resepnya dihapus" when the recipe was deleted. A 409 `STALE_VERSION` and a 403 show an `Alert` in the dialog, which stays open |
| "Hapus Permanen" and "Kosongkan Sampah" | The 409 texts and the Clean Trash result name the recipe and the component reasons: [production/recipe/ui.md](../production/recipe/ui.md#item-screens-delta-of-br26-br30-and-br36). The server messages are in [api.md](api.md#s3a-1-delta-production-recipe) |
| FG Builder, mass-edit panel, import preview | A 409 `COMPONENT_USED_IN_RECIPE` shows an `Alert` or a row error that names the recipes (BR30) |

## S1b delta (item issuance)

The Kosongkan Sampah confirm and result text, and the Hapus Permanen error, change for items with issuance: [issuance/ui.md](issuance/ui.md#item-screens-delta-of-br13). Implemented (S1b).

## F2 delta (step "Resep" in the FG Builder, 2026-12-07)

Designed in [production/recipe/ui.md → F2 delta](../production/recipe/ui.md) (README BR27, BR49–BR55). Status: implemented ([plan](../../plans/2026-12-07-item-fg-builder-recipe.md)). The FG Builder gets the step "Resep" after "Detail" for a user with `production:recipe:write`, with existing components and new RM rows ("Tambah Bahan Baru", needs `item:rm:write`), and a section "Resep" in Tinjau.

## P0b delta (untracked RM item, 2026-12-22)

The RM list and the RM form get the flag "Tidak dilacak stok". Rules: recipe [README](../production/recipe/README.md) BR68–BR72 and BR75–BR77. Elements, texts, and the permission matrix: recipe [ui.md](../production/recipe/ui.md) → P0b delta.
