# Prodev on items (S9a) — UI

Delta on [Prodev ui](../ui.md). Every screen, floorplan, flow, list mode, URL state, and dialog of that file stays.
This file lists only what S9a changes. Rules: [README](README.md#business-rules). Design rules: `docs/DESIGN.md`.
Feature code: `apps/web/src/features/prodev/`.

## Screen design decisions

| Screen | Task | Floorplan | Create/edit pattern | Primary action | Decision |
|---|---|---|---|---|---|
| `/prodev` (list) | Find a Projection | list report (unchanged) | – | "Tambah Proyeksi" (unchanged) | Column "Jumlah FG" keeps its label; it counts FG items |
| Projection modal, 4 steps | Create or edit a Projection | wizard in a dialog (unchanged) | dialog (unchanged) | "Simpan" on step 4 (unchanged) | Identity of every FG and component row = SKU + name (DS-G02); the SKU replaces "Kode" and the slug. Step 1 keeps the gender select (one gender for all new FG items). Step 3 keeps "Hitung per ukuran" and adds the line unit picker of the item recipe (F1); at most 100 lines |
| `/prodev/$id` (detail) | Review and plan a Projection | object page with tabs (unchanged) | – | per tab (unchanged) | Tab "Rekomendasi RM" becomes "Rekomendasi Material"; its rows are component items (RM items and FG items with "Rencanakan Pembelian") |
| PO Candidate bucket | Approve a Prodev Work Order | existing | existing | existing | Label "Prodev · <group> · <member SKUs>" (BR19) |
| `/item/fg/builder` (FG Builder, edit mode; `apps/web/src/features/item/fg/builder/`) | Edit an item | existing | existing | existing | A member of an `OPEN` Projection shows a note "Dikelola Prodev: <Projection>"; the Projection name links to `/prodev/$id` only for `prodev:read`, else plain text. The server refuses status, Others, Trash, Forecast Group, role, and recipe changes (BR14) |

Wording rule of this slice (one term for one meaning, `docs/product-context.md`): "SKU" for the item code, "FG"
stays for an FG item, "Material" for a recipe component (an RM item or an FG item). "RM" stays only in names that
other modules show (the menu "Forecast RM", the PO Candidate).

## Screen flow

Unchanged ([Prodev ui](../ui.md) → Screens). One new connection:

```mermaid
flowchart LR
  item["/item/fg/builder — FG Builder (edit)"] -->|note "Dikelola Prodev"| detail["/prodev/$id"]
```

## Elements (changed rows only)

### Projection modal

| Element | Data shown or sent | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Step 1 "Grup referensi" combobox | groups with ACTIVE FG item members | `GET /api/app/prodev/reference-groups` | `prodev:manage` | AC2 |
| Step 1 preview table | `sku`, `name`, role, status, sales of the window (item issuance) | `GET /api/app/prodev/reference-groups/:id/members` | `prodev:manage` | AC2, AC9 |
| Step 1 "Pakai grup" combobox | adoptable groups of `NEW_LAUNCHING` FG items | `GET /api/app/prodev/adoptable-groups` | `prodev:manage` | AC8 |
| Step 2 row: "FG referensi" | reference `sku` + `name` | `GET /api/app/prodev/fg-options` | `prodev:manage` | AC2 |
| Step 2 row: "SKU FG baru" input | suggested `sku` (BR4); sent as `sku` | sent in `POST`/`PUT /api/app/prodev/projections` | `prodev:manage` | AC6, AC7 |
| Step 2 row, below the input | "Baru · <nama grup> · <reference_size> ml" (copied data preview, read-only) | `reference_size` of the `GET /api/app/prodev/fg-options` row | `prodev:manage` | AC4 |
| Step 3 line: "Material" combobox | component `sku` + `name` + item unit | `GET /api/app/prodev/component-options` | `prodev:manage` | AC10 |
| Step 3 line: "Qty" + "Satuan" select + "Hitung per ukuran" | quantity; unit from the component's conversion (default the item unit); `use_size_calc` | sent in the Projection body | `prodev:manage` | AC10, AC12 |
| Step 3 "Salin ulang dari referensi" | reference recipe lines with units | `GET /api/app/prodev/reference-items/:item_id/recipe` | `prodev:manage` | AC10 |

### Detail `/prodev/$id`

| Element | Data shown or sent | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Ringkasan member table | `sku`, `name`, reference `sku`, role, badge "Dibuat Prodev" / "Grup lama" | `GET /api/app/prodev/projections/:id` | `prodev:read` | AC4, AC25 |
| Tab BOM | recipe lines per member: material `sku`, `name`, quantity, unit, "Hitung per ukuran" | `GET /api/app/prodev/projections/:id/bom` | `prodev:read` | AC10 |
| Tab Forecast FG row | member `sku`, `name`; adjust sends `item_id` | `PATCH /api/app/prodev/projections/:id/forecast` | `prodev:manage` | AC25 |
| Tab "Rekomendasi Material" columns | "SKU", "Nama" [FG|RM badge], "Satuan", "Kebutuhan Proyeksi", "Safety", "Target (koreksi)", "Sudah dipesan", "Rekomendasi", "WO Prodev" | `GET /api/app/prodev/projections/:id/recommendation` | `prodev:read` | AC13 |
| Search | SKU or name | same, `search` | `prodev:read` | AC13 |
| Koreksi, Buat Draft WO, Buang draft | rows by `item_id` | `PUT .../recommendation/corrections`, `POST`/`DELETE .../work-orders` | `prodev:manage` | AC13, AC14 |
| Print "Rekomendasi Material" (`apps/web/src/features/prodev/recommendation-print.ts`) | title "Rekomendasi Material"; columns "SKU", "Nama Material" replace "Kode RM", "Nama RM" | client print of the recommendation rows | `prodev:read` | AC13 |
| Finish confirm | text: "FG item akan berstatus ACTIVE dan masuk forecast reguler." | `POST .../finish` | `prodev:finish` | AC21 |

### Other modules

| Element | Data shown | Endpoint | Permission | AC |
|---|---|---|---|---|
| FG Builder (edit) note "Dikelola Prodev: <Projection>" | `prodev_projection` (id, name) of an `OPEN` membership; link only with `prodev:read` | item detail response (additive field) | `item:fg:read` | AC20 |
| PO Candidate Prodev bucket | Projection name and member SKUs (`fg_names`) | existing candidate endpoints (item Work Orders) | existing | AC17, AC29 |
| Forecast RM column "Cadangan Prodev" | `prodev_reservation` of an item row | `GET /api/app/forecast/rm` | `forecast:rm:read` | AC18 |

## Permission matrix

| Action | `prodev:read` | `prodev:manage` | `prodev:finish` | none |
|---|---|---|---|---|
| View list, detail, tabs | allow | allow | allow | deny |
| Create, edit, delete Projection; step lookups | deny | allow | deny | deny |
| Run, adjust, corrections, draft and discard Work Orders | deny | allow | deny | deny |
| Finish | deny | deny | allow | deny |

Unchanged from [Prodev ui](../ui.md); the keys stay (BR README → Actors).

## States (changed)

- Rekomendasi Material without a recipe line: row message "FG belum punya resep", with "Edit BOM" for `prodev:manage`.
- Step 3 copy of a reference recipe over 100 lines: the server answers 400 with the line count; the step shows it.
- Old Projections (members without an item) do not show (BR1); their detail URL gives the not-found state; the empty state stays "Belum ada Proyeksi".
