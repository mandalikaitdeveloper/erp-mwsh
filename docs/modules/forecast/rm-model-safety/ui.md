# Forecast — RM safety for Model FG — UI

Status: planned (`docs/plans/2026-11-30-rm-model-safety.md`)

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/`. Routes:
`apps/web/src/app/(application)/forecast/`. QA report (black box per AC): `docs/qa/2026-11-30-rm-model-safety.md`.

No screen, route, control, or column is added or removed. The values in the existing cells change
(BR2–BR7), and three help texts change (BR10). The floorplans stay as they are.

## Screen flow

No new place and no new action. The entry points stay the sidebar menu items.

```mermaid
flowchart LR
  planner["RM planner"] --> rm["/forecast/rm Master RM and Recommendation"]
  planner --> recipe["/forecast/recipe Komposisi bahan"]
  planner --> materials["/forecast/recipe/materials"]
  forecaster["Forecast user"] --> fg["/forecast Forecast FG (values unchanged)"]
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/rm` (`app/(application)/forecast/rm.tsx`) | Master RM and Recommendation | `forecast:rm:read` | unchanged | planned (values, help texts) |
| `/forecast/recipe` (`app/(application)/forecast/recipe/index.tsx`) | Recipe list with Komposisi bahan | `forecast:recipe:read` | unchanged | planned (values) |
| `/forecast/recipe/materials` (`app/(application)/forecast/recipe/materials/index.tsx`) | FG allocation per RM | `forecast:recipe:read` | unchanged | planned (values) |
| `/forecast` (`app/(application)/forecast/index.tsx`) | Forecast FG | `forecast:read` | unchanged | planned (one help text) |

## Elements

### Master RM and Recommendation `/forecast/rm`

Floorplan: list report (unchanged).

```wireframe
Forecast RM @primary | Print PDF | CSV
Material | MOQ | Safety Stock (?) | Net Stock (?) | Stok + Open PO @table
RM R · KODE-R | 5.000 | 160 | 840 / Stok fisik 1.000 | …
```

The numbers follow AC1 and AC2.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Safety Stock cell | `planning.safety_stock` (Recommendation), `effective_safety_stock` (Master RM) | read → `GET /api/app/forecast/rm` | `forecast:rm:read` | AC1, AC6, AC7, AC8, AC9, AC10 |
| Net Stock cell and the Stok fisik sub-line | `net_stock`, `current_stock` | read → `GET /api/app/forecast/rm` | `forecast:rm:read` | AC2 |
| Monthly need cells, Total Demand, Total Need, Rekomendasi | `planning.monthly`, `total_demand`, `total_need`, `recommendation_quantity` | read → `GET /api/app/forecast/rm` | `forecast:rm:read` | AC1, AC3, AC4 |
| Safety Stock help text (Master RM) | text of BR10 | hover the `?` icon | `forecast:rm:read` | AC13 |
| Safety Stock help text (Recommendation) | text of BR10 | hover the `?` icon | `forecast:rm:read` | AC13 |
| CSV, Print PDF | the same values | `POST /api/app/forecast/rm/report/csv`, `POST /api/app/forecast/rm/report/print`, `GET /api/app/forecast/rm/export` | `forecast:rm:read` | AC1 |

### Komposisi bahan `/forecast/recipe`

Floorplan: list report with a row detail (unchanged).

```wireframe
Komposisi bahan @primary
Material | BOM Qty | Needs Buy | Safety Stock × BOM @table
RM R | 2 per FG | 11/26 440 · 12/26 180 | 160
```

The numbers follow AC5 (FG X).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Needs Buy chips | `projection.forecast` × BOM qty | read → `GET /api/app/forecast/recipe` | `forecast:recipe:read` | AC5 |
| Safety Stock × BOM | `projection.safety_stock` × BOM qty | read → `GET /api/app/forecast/recipe` | `forecast:recipe:read` | AC5 |
| Print, CSV | the same values | `POST /api/app/forecast/recipe/report/print`, `POST /api/app/forecast/recipe/report/csv` | `forecast:recipe:read` | AC5 |

### Materials `/forecast/recipe/materials`

Floorplan: object page per RM (unchanged).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| FG allocation row: Needs Buy, Safety Stock × BOM | `projection.forecast`, `projection.safety_stock` × BOM qty | read → `GET /api/app/forecast/recipe/materials/:rm_slug` | `forecast:recipe:read` | AC5 |

### Forecast FG `/forecast`

Floorplan: list report (unchanged). Only the Safety Stock FC (Model) help text changes. Every value
stays (AC11).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Safety Stock FC (Model) help text | text of BR10 | hover the `?` icon | `forecast:read` | AC13 |
| M1, Safety Stock FC, Total Demand, Need Produce | unchanged | read → `GET /api/app/forecast` | `forecast:read` | AC11 |

## Help texts (BR10)

Indonesian UI text, sentence case, no semicolon (`frontend-design/references/ux-writing.md`). The
`frontend-ui` task may shorten a sentence, but it keeps each statement.

| Place | Current statement that becomes false | New text |
|---|---|---|
| Master RM, Safety Stock (`rm/components/columns.tsx:242`) | "Metode Model sudah memuat Safety Stock FC di Forecast M1, jadi tidak ditambahkan lagi di sini." | "Safety Stock FC dari Forecast FG periode M1. FG tanpa Safety Stock FC memberi 0. Untuk FG metode Model, bagian safety di Forecast M1 (% Safety sistem + manual) dipindah ke kolom ini, jadi kebutuhan M1 tidak memuatnya lagi. Safety Stock Toko dan Gudang masuk lewat Forecast M1, bukan di sini. Anggota grup anchor memakai % safety grup." |
| Recommendation, Safety Stock (`rm/components/recommendation-columns.tsx:189`) | Formula names only Safety Stock FC | Formula: "FG Forecast aktif: Safety Stock = Σ (Safety Stock FC FG × resep BOM)". Add: "Untuk FG metode Model, nilainya bagian safety di Forecast M1 (% Safety sistem + manual), dan kebutuhan M1 dihitung tanpa bagian itu." Keep the other sentences. |
| Forecast FG, Safety Stock FC (Model) (`components/columns.tsx:360`) | "…sudah termasuk di Forecast M1 Model, jadi Safety Stock RM tidak menambahkannya lagi." | "…sudah termasuk di Forecast M1 Model. Di Forecast RM, bagian safety ini dipindah dari kebutuhan M1 ke kolom Safety Stock, jadi tetap dihitung sekali." Keep the other sentences. |

The other help texts that name Model and safety stay true: Forecast FG %Safety, Total Demand,
the M1 legend, and the Percentage Safety Stock FC text (`components/columns.tsx:223-401`).

## Permission matrix

| Reader with the listed key | Forecast RM values and help text | Komposisi bahan values | Materials values | Forecast FG help text |
|---|---|---|---|---|
| `forecast:rm:read` only | allow | deny | deny | deny |
| `forecast:recipe:read` only | deny | allow | allow | deny |
| `forecast:read` only | deny | deny | deny | allow |
| None of these keys | deny | deny | deny | deny |

No key changes. A system position passes every check.
