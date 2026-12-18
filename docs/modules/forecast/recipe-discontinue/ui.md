> History note (S12b, 2026-12-18): this file uses terms of the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM). S12 removes those masters. Read each hit of these terms as history. Items replace them (`docs/modules/item/`).

# Forecast — Discontinue FG in Recipes — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/recipe/`. Route:
`apps/web/src/app/(application)/forecast/recipe/index.tsx`. QA report: `docs/qa/2026-11-23-recipe-discontinue.md`.

Full tier (L143). The Recipes screen exists; this file names only the changed elements. Status of
every item: implemented.

## Screen flow

No new place and no new action path. The Filter dialog gets one field.

```mermaid
flowchart LR
  recipes["/forecast/recipe tab recipes"] <-->|"tab"| missing["/forecast/recipe tab missing"]
  recipes -->|"Filter"| filter{{"Filter Produk dialog (+ Status FG)"}}
  missing -->|"Filter"| filter
  filter -->|"Terapkan"| recipes
  missing -->|"row: Buat resep"| dialog{{"Recipe dialog"}}
  dialog -->|"Simpan"| recipes
  recipes -.->|"FG with a counted recipe"| disc["/forecast/discontinue"]
```

Entry point: PPIC opens `/forecast/recipe` from the Forecast menu (unchanged).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/recipe` | Recipes list, tabs "recipes" and "missing" | `forecast:recipe:read` | create, edit, delete recipe (`forecast:recipe:write`); export, print (`forecast:recipe:read`) | implemented (delta) |

## Elements

### List `/forecast/recipe`, both tabs

Floorplan: list report (unchanged). Only the FG name cell and the Filter dialog change.

```wireframe
Sidebar @sidebar | Resep FG @primary
Tabs: Resep | Belum Ada Resep
Search | Filter (n) | Export
Table: Kode FG | Nama FG [DISCONTINUE] @table | Satuan | Baris Bahan | Terakhir Update | BOM ...
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row, both tabs | `fg_code`, `fg_name`, `fg_status`, `fg_unit`, `item_count`, `updated_at` | list → `GET /api/app/forecast/recipe?recipe_state&fg_status` | `forecast:recipe:read` | AC1, AC2, AC3, AC4 |
| Badge "Discontinue" in the Nama FG cell | `fg_status` = `DISCONTINUE` only; `StatusPill` with the label `FG_STATUS_LABEL.DISCONTINUE` and the destructive tone tokens `border-destructive/25 bg-destructive/10 text-destructive` (same tone as the Inventory FG list) | – | `forecast:recipe:read` | AC11 |
| BOM cells of a `DISCONTINUE` row (tab "recipes") | `calculation` amounts with `available: false` → the existing label "FG tidak memenuhi syarat" (`BomAmount` in `bom-amount.tsx`, label from `recipe-bom-columns.tsx`) | – | `forecast:recipe:read` | AC9 |
| Filter Produk dialog → field "Status FG" | options: placeholder "Semua status", then Pending, Aktif, Favorit, Discontinue (no New Launching) | apply → `GET /api/app/forecast/recipe?fg_status` | `forecast:recipe:read` | AC12 |
| Filter button count | counts `fg_status` with the category and the size | – | – | AC12 |
| Table report CSV and PDF (`GenericReportActions`, all or selected rows) | – | `POST /api/app/forecast/recipe/report/csv` and `/report/print` with `query.fg_status` (`use.recipe-report.ts`) | `forecast:recipe:read` | AC5, AC12 |
| Row action "Buat resep" / "Kelola resep" on a `DISCONTINUE` FG | – | detail `GET /api/app/forecast/recipe/:fg_slug`; save `PUT /api/app/forecast/recipe/:fg_slug` | `forecast:recipe:write` | AC6, AC8 |

Each tab keeps its own status filter in the URL: `recipes_fg_status` and `missing_fg_status`, like
`recipes_category_slug` and `missing_category_slug`.

No screen calls `GET /export/csv` or `GET /export/print`: `RecipeExportActions` and `useActionRecipeExport`
(`use.recipe.ts:174`) have no caller. That is dead code; this change reports it and does not remove it.

Empty state: a status filter with no match shows the existing empty table text. No new message.

## Permission matrix

| Role | See `DISCONTINUE` rows | Filter by status | Edit a `DISCONTINUE` recipe | Export or print |
|---|---|---|---|---|
| Holder of `forecast:recipe:read` only | allow | allow | deny | allow |
| Holder of `forecast:recipe:write` | allow | allow | allow | allow |
| No forecast recipe key | deny | deny | deny | deny |
