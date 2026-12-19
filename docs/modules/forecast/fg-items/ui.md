# Forecast FG on items — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/`, `apps/web/src/features/item/`,
`apps/web/src/features/inventory/fg/`. Routes: `apps/web/src/app/(application)/forecast/`,
`apps/web/src/app/(application)/item/fg/`. QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-item-s8-forecast-fg.md`.

Status: implemented on `feature/item-s8-forecast-fg` ([plan](../../../plans/2026-12-08-item-s8-forecast-fg.md)). This is a delta on existing screens. No new route. One route group is removed
(`/forecast/recipe/*`). Data names come from `@erp/shared` after the contract lock (`api.md`).

## Screen design decisions

| Screen | Task | Floorplan | Create or edit | Primary action | Decision |
|---|---|---|---|---|---|
| `/forecast` | A planner reviews, adjusts, and finalizes the FG item forecast per month (daily) | list report (unchanged) | – | unchanged | Identity column "SKU" replaces "Kode"; "Nama" replaces "Nama FG"; the category filter lists item categories |
| `/forecast/others` | A planner allocates Others FG items (weekly) | list report (unchanged) | – | unchanged | Same identity change; search "Cari SKU atau nama…" |
| `/forecast/sales-analytics` | A planner reads FG item sales per month (weekly) | list report (unchanged) | – | – | "Produk" column shows SKU, name, item category, size or unit |
| `/forecast/settings` → FG Grouping | A forecast admin assigns FG items to groups (monthly) | object page section (unchanged) | – | Simpan (unchanged) | Member picker lists FG items; member card shows SKU and name |
| `/item/fg` Builder | An editor creates or edits an FG item (weekly) | side panel wizard (unchanged, DS-F04) | side panel | Simpan in the last step (unchanged) | New step "Forecast" after "Detail", hidden without `forecast:read` and `forecast:settings` |
| `/item/fg` list | An editor finds FG items | list report (unchanged) | – | + Tambah (unchanged) | New column "Grup Forecast" and filter "Grup Forecast" |
| `/item/fg/import` | An editor imports FG items | wizard (unchanged) | – | unchanged | New optional columns `FORECAST GROUP`, `Z VALUE`, `FORECAST LEAD TIME`, `SAFETY` |
| `/inventory/fg` (old FG master) | – | unchanged | – | unchanged | Forecast group and parameter fields, columns, chip, builder step, and import columns removed (BR13) |
| Sidebar | – | – | – | – | Entry "Resep (BOM) (Lama)" removed; routes `/forecast/recipe`, `/forecast/recipe/import`, `/forecast/recipe/materials/$rm_slug` removed (BR16) |

List loading mode: no new list screen. Each changed list keeps its current mode and page size.

## Screen flow

```mermaid
flowchart LR
  side["Sidebar Forecast FG"] --> fc["/forecast"]
  side --> oth["/forecast/others"]
  side --> sa["/forecast/sales-analytics"]
  side --> set["/forecast/settings (FG Grouping)"]
  set -->|"Tambah anggota"| pick{{"FG item picker"}}
  pick -->|"pilih"| set
  il["/item/fg list"] -->|"+ Tambah / Ubah"| b1["Builder: Identitas → Detail"]
  b1 -->|"Lanjut"| bf["Builder step Forecast"]
  bf -->|"Lanjut"| bt["Resep → Pembelian → Tinjau"]
  bt -->|"Simpan"| il
  il -->|"Impor"| imp["/item/fg/import"]
  imp -->|"Jalankan"| il
```

Entry per role: the planner and the forecast admin enter from the sidebar "Forecast FG". The item editor enters from
`/item/fg`.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast` | FG item forecast list, detail, adjust, run, finalize, CSV, print | `forecast:read` | unchanged keys (BR8) | implemented (identity columns, filter) |
| `/forecast/others` | Others FG items | `forecast:read` | unchanged keys | implemented (identity columns) |
| `/forecast/sales-analytics` | FG item issuance per month | `forecast:read` | CSV, print (`forecast:read`) | implemented (identity column) |
| `/forecast/settings` | Groups, members, global settings | `forecast:read` | save group (`forecast:settings`, `acuan-manage`, `edar-manage`) | implemented (picker, member card) |
| `/item/fg` | FG item list and Builder | `item:fg:read` | create, edit (`item:fg:write`); Forecast step (`forecast:read` + `forecast:settings`) | implemented (step, column, filter) |
| `/item/fg/import` | FG item import | `item:fg:write` | forecast columns need `forecast:read` + `forecast:settings` | implemented (columns) |
| `/inventory/fg` | Old FG master | unchanged | unchanged | implemented (fields removed) |
| `/forecast/recipe/*` | Old recipe screens | – | – | removed |

## Elements

### Forecast list `/forecast` and Others `/forecast/others`

Floorplan: list report (unchanged). Only the identity parts change.

```wireframe
Sidebar @sidebar | Forecast FG @primary
Cari SKU atau nama… | Status | Filter | Run @primary
Table: SKU | Nama (kategori · ukuran · satuan, grup) | M1 … Mn @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column "SKU" (first data column, DS-G02) | `sku` | sort → `GET /api/app/forecast?sortBy=sku` | `forecast:read` | AC7 |
| Column "Nama" | `name`, `category_name`, `size`, `unit_name`, `forecast_group {id, name, role}` | – | `forecast:read` | AC7 |
| Search | – | `GET /api/app/forecast?search` (SKU or name) | `forecast:read` | AC7 |
| Filter "Kategori" | item categories (`slug`, `name`) | `GET /api/app/forecast?category_slug` | `forecast:read` | AC1 |
| Row actions (adjust, safety ratio, reset) | – | `PATCH /api/app/forecast/manual-update` (`item_id`), `PATCH …/safety-ratio`, `DELETE /api/app/forecast/reset/:item_id` | `forecast:adjust` | AC11, AC19d |
| Run | – | `POST /api/app/forecast/run` (`item_id?`) | `forecast:run` | AC1, AC12 |
| Bulk reset (selection toolbar) | – | `PATCH /api/app/forecast/bulk-reset` (`item_ids`) | `forecast:adjust` | AC11 |
| CSV, Print (toolbar) | `selected_ids` = `item_id` | `POST /api/app/forecast/report/csv`, `…/print` | `forecast:read` | AC7 |
| Others: safety % per row | – | `PATCH /api/app/forecast/others/safety-percentage` (`item_id`) | `forecast:adjust` | AC15 |
| Empty state | "Belum ada forecast untuk periode ini." (unchanged text) | – | – | AC7 |

### Sales Analytics `/forecast/sales-analytics`

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column "Produk" | `sku`, `name`, `category_name`, `size`, `unit_name` | sort `sku` or `name` → `GET /api/app/forecast/sales-analytics` | `forecast:read` | AC14 |
| Tabs "Semua FG", "Hampers" | – | `GET …?tab=all|hampers` | `forecast:read` | AC19c |
| CSV, Print | `selected_ids` = `item_id` | `POST /api/app/forecast/sales-analytics/report/csv`, `…/print` | `forecast:read` | AC14 |

### Settings → FG Grouping `/forecast/settings`

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Member picker "Tambah anggota" | FG item options: `item_id`, `sku`, `name`, `status`, stored percentages (seed the new member card) | `GET /api/app/forecast/settings/item-options?search` | `forecast:read` | AC8, AC9 |
| Member card | `sku`, `name`, `role`, `reference_distribution_percentage`, `distribution_percentage`, `safety_percentage` | `PUT /api/app/forecast/settings/groups/:id` (members by `item_id`) | `forecast:settings` (or `acuan-manage`, `edar-manage` for their fields) | AC8 The item detail does not show `distribution_percentage`; the member card here is its only screen (release Q52, intended). |
| Group list, member count | `name`, `member_count` (FG item members only) | `GET /api/app/forecast/settings/groups` | `forecast:read` | AC10 |
| Bootstrap preview | suggested groups from item names; Others from `is_others` | `POST …/groups/bootstrap-preview`, `…/bootstrap-confirm` | `forecast:read` / `forecast:settings` | AC15 |
| Audit History | old entries show the stored FG code and name; new entries show SKU and name | `GET …/history` | `forecast:read` | – |

### FG item Builder, step "Forecast" (`/item/fg?panel=create|edit`)

Floorplan: side panel wizard (existing). The step sits after "Detail". It shows only with `forecast:read` and
`forecast:settings` (same gate as the old FG review summary). Without them, the Builder skips the step and the save
sends no forecast fields.

```wireframe
Langkah: Identitas · Detail · Forecast · Resep · Pembelian · Tinjau @muted
Grup Forecast [pilih grup, bisa kosong] | Peran [pilih, aktif jika grup dipilih]
Z value [1,65] | Lead time (hari) [30] | Safety % [0]
Kembali | Lanjut @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Grup Forecast" (paged picker, as the old FG field) | `forecast_groups` `id`, `name`, `version` | `GET /api/app/forecast/settings/groups?search` | `forecast:read` | AC16 |
| "Peran" | `FORECAST_ROLE` | – | – | AC16 |
| "Z value", "Lead time (hari)", "Safety %" | `z_value`, `lead_time`, `safety_percentage` | – | – | AC19b |
| Simpan (last step) | `forecast {group, z_value, lead_time, safety_percentage}` | `POST /api/app/item/fg`, `PUT /api/app/item/fg/:id` | `item:fg:write` + `forecast:read` + `forecast:settings` for `forecast` | AC16, AC17 |
| Tinjau | the forecast values in the summary | – | – | AC16 |
| Field error | 409 group version changed → "Grup forecast berubah. Muat ulang lalu coba lagi." on the group field | – | – | AC16 |

### FG item list `/item/fg`

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column "Grup Forecast" | `forecast_group.name` (empty: "–") | `GET /api/app/item/fg` | `item:fg:read` | AC16 |
| Filter "Grup Forecast" (filter dialog) | groups | `GET /api/app/item/fg?forecast_group_id` (`none` = without group) | `item:fg:read` | AC16 |

### FG item import `/item/fg/import`

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Template and preview | optional columns `FORECAST GROUP` (group name), `Z VALUE`, `FORECAST LEAD TIME`, `SAFETY` | `POST /api/app/item/fg/import/preview`, `POST /api/app/item/fg/import/execute` | `item:fg:write`; a filled forecast cell also needs `forecast:read` + `forecast:settings` | AC18 |
| Row error | "Grup forecast tidak ditemukan." / "Tidak punya izin mengubah forecast." | – | – | AC18 |

### Old FG master `/inventory/fg`

Removed: section "Forecast Grouping" and "Parameter Perencanaan" in create and edit, the builder step "Forecast
Grouping" and its review row, the group chip and the safety %, z value, and lead time columns, and the import columns
`SAFETY`, `DISTRIBUTION`, `Z VALUE`, `LEAD TIME` (AC19).

## Permission matrix

Roles from `README.md`: planner (`forecast:read`, `run`, `adjust`, `finalize`), forecast admin (adds
`forecast:settings`), item editor (`item:fg:read`, `item:fg:write`).

| Action (permission) | Planner | Forecast admin | Item editor | Item editor + forecast admin |
|---|---|---|---|---|
| read forecast, Others, Sales Analytics (`forecast:read`) | allow | allow | deny | allow |
| run, adjust, finalize (`forecast:run`, `adjust`, `finalize`) | allow | allow | deny | allow |
| save group members in Settings (`forecast:settings`) | deny | allow | deny | allow |
| create and edit FG item (`item:fg:write`) | deny | deny | allow | allow |
| set the Forecast step and import forecast columns (`item:fg:write` + `forecast:read` + `forecast:settings`) | deny | deny | deny | allow |
| open `/forecast/recipe` | deny | deny | deny | deny |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| FG item Builder, step Forecast | `forecast.group {id, version, role}`, `forecast.z_value`, `forecast.lead_time`, `forecast.safety_percentage` | 403 → toast; 409 group version → group field; 422 → fields | implemented |
