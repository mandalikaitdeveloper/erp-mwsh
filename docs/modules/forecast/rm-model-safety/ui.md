# Forecast — RM safety for Model FG — UI

Status: planned (`docs/plans/2026-11-30-rm-model-safety.md`)

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/`. Routes:
`apps/web/src/app/(application)/forecast/`. QA report (black box per AC): `docs/qa/2026-11-30-rm-model-safety.md`.

No screen, route, control, or column is added or removed. The server values in the existing cells
change (BR2–BR7), and five texts change (BR10). The web computes nothing new (FA10). The
floorplans stay as they are.

## Screen flow

No new place and no new action. The entry points stay the sidebar menu items.

```mermaid
flowchart LR
  planner["RM planner"] --> rm["/forecast/rm Master RM and Recommendation"]
  rm -->|"Work Order"| wo{{"Work Order dialog"}}
  planner --> recipe["/forecast/recipe Komposisi bahan"]
  recipe -->|"material link"| materials["/forecast/recipe/materials/$rm_slug"]
  forecaster["Forecast user"] --> fg["/forecast Forecast FG, values unchanged"]
  forecaster --> settings["/forecast/settings"]
  settings -->|"Preview"| preview{{"Anchor group preview dialog"}}
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/rm` (`app/(application)/forecast/rm.tsx`) | Master RM and Recommendation | `forecast:rm:read` | unchanged | planned (values, texts) |
| `/forecast/recipe` (`app/(application)/forecast/recipe/index.tsx`) | Recipe BOM with Komposisi bahan | `forecast:recipe:read` | unchanged | planned (values, caption) |
| `/forecast/recipe/materials/$rm_slug` (`app/(application)/forecast/recipe/materials/$rm_slug.tsx`) | FG allocation and summary per RM | `forecast:recipe:read` | unchanged | planned (values, summary text) |
| `/forecast/settings` (`app/(application)/forecast/settings.tsx`) | Anchor group preview dialog | `forecast:read` (route guard) | unchanged | planned (values) |
| `/forecast` (`app/(application)/forecast/index.tsx`) | Forecast FG | `forecast:read` | unchanged | planned (one text) |

## Elements

### Master RM and Recommendation `/forecast/rm`

Floorplan: list report (unchanged).

```wireframe
Forecast RM @primary | Print PDF | CSV
Material | MOQ | Safety Stock (?) | Net Stock (?) | Stok + Open PO @table
RM R · KODE-R | 5.000 | 160 | 840 / Stok fisik 1.000 | …
```

The numbers follow AC1 and AC2.

| Element | Data shown (wire names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Safety Stock cell, Master RM | `planning.safety_stock`, fallback `safety_stock` (`rm/components/columns.tsx:246-249`) | read → `GET /api/app/forecast/rm` | `forecast:rm:read` | AC1, AC6, AC7, AC9, AC10 |
| Safety Stock cell, Recommendation | `planning.safety_stock`, fallback `effective_safety_stock` (`rm/components/recommendation-columns.tsx:189`) | read → `GET /api/app/forecast/rm` | `forecast:rm:read` | AC1, AC16 |
| Net Stock cell and its stock sub-line | `net_stock`; `current_stock` labeled Stok fisik, or `paired_fg_stock` as RM + FG for PS1 | read → `GET /api/app/forecast/rm` | `forecast:rm:read` | AC2, AC16 |
| Monthly need cells, Total Demand, Total Need, Rekomendasi | `planning.monthly[].source_need`, `planning.monthly[].effective_need`, `total_demand`, `planning.total_need`, `planning.recommendation_quantity` | read → `GET /api/app/forecast/rm` | `forecast:rm:read` | AC1, AC3, AC4, AC14, AC17 |
| Sort by need | `need_produce` | `GET /api/app/forecast/rm?sortBy=need_produce` | `forecast:rm:read` | AC19 |
| Work Order dialog | `recommendation_quantity`, `net_stock`; the new quantity starts from `work_order_quantity` or else `recommendation_quantity` (`work-order-dialog.tsx:62-63`, `:164-169`). A stored quantity is not recomputed | open from the row button (`recommendation-columns.tsx:246-251`); save is unchanged | `forecast:rm:read` for the data; `forecast:rm:workorder-write` to open the dialog | AC12 |
| Bulk horizon material dialog | planning report rows | read → `GET /api/app/forecast/rm/planning/report` | `forecast:rm:read` | AC19 |
| Safety Stock help text, Master RM and Recommendation | text T1 and T2 below | `?` trigger | `forecast:rm:read` | AC13 |
| CSV, Print PDF | the same values | `POST /api/app/forecast/rm/report/csv`, `POST /api/app/forecast/rm/report/print` | `forecast:rm:read` | AC1 |

### Komposisi bahan `/forecast/recipe`

Floorplan: list report with a row detail (unchanged).

```wireframe
Komposisi bahan @primary
Material | BOM Qty | Needs Buy | Safety Stock × BOM @table
RM R | 2 per FG | 11/26 440 · 12/26 180 | 160
```

The numbers follow AC5 (FG X).

| Element | Data shown (wire names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| FG forecast cells | `calculation.forecast` (`recipe/components/recipe-bom-columns.tsx:33-43`) | read → `GET /api/app/forecast/recipe` | `forecast:recipe:read` | AC5 |
| FG safety cell and its caption | `calculation.safety_stock`, `calculation.safety_source` (`recipe/components/recipe-bom-columns.tsx:54-59`); caption text T4, wrapped | read → `GET /api/app/forecast/recipe` | `forecast:recipe:read` | AC5, AC13 |
| Needs Buy chips | `calculation.ingredients[].monthly` (`recipe/components/recipe-material-details.tsx:20`) | read → `GET /api/app/forecast/recipe` | `forecast:recipe:read` | AC5 |
| Safety Stock × BOM | `calculation.ingredients[].safety_stock` (`recipe-material-details.tsx:21`) | read → `GET /api/app/forecast/recipe` | `forecast:recipe:read` | AC5 |
| Print, CSV | `bom-safety-stock` column when selected, other columns as today | `POST /api/app/forecast/recipe/report/print`, `POST /api/app/forecast/recipe/report/csv` | `forecast:recipe:read` | AC5 |

### Materials `/forecast/recipe/materials/$rm_slug`

Floorplan: object page per RM (unchanged). It opens from the material link of Komposisi bahan.

| Element | Data shown (wire names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| FG allocation rows | `allocations[].monthly`, `allocations[].safety_stock` (`recipe/materials/components/material-allocations.tsx:27-28`) | read → `GET /api/app/forecast/recipe/materials/:rm_slug` | `forecast:recipe:read` | AC5 |
| Totals row | `totals.monthly`, `totals.safety_stock` | same read | `forecast:recipe:read` | AC5 |
| Summary and stock status | `total_requirement`, `stock`, `stock_gap`, status "Stok mencukupi" or "Stok tidak cukup", `safety_source`; the "Total kebutuhan" help with text T5 (`material-summary.tsx:17-47`) | same read | `forecast:recipe:read` | AC5, AC13 |

### Anchor group preview `/forecast/settings`

Floorplan: dialog from the anchor group section (unchanged). The API also accepts
`forecast:rm:read`; the screen route guards `forecast:read`.

| Element | Data shown (wire names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Anchor need and member rows | `anchor.stock_unit_need`, `anchor.sheets`, `anchor.packs`, member rows (`settings/components/anchor-group-preview-dialog.tsx:163-167`). The preview carries no safety value | read → `GET /api/app/forecast/rm/anchor-groups/:id/preview` | `forecast:read` (screen); `forecast:read` or `forecast:rm:read` (API) | AC15 |

### Forecast FG `/forecast`

Floorplan: list report (unchanged). Only the Safety Stock FC (Model) text changes. Every value
stays (AC11).

| Element | Data shown (wire names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Safety Stock FC (Model) help text | text T3 below | `?` trigger | `forecast:read` | AC13 |
| M1, Safety Stock FC, Total Demand, Need Produce | unchanged | read → `GET /api/app/forecast` | `forecast:read` | AC11 |

## Texts (BR10)

Indonesian UI text, sentence case, full sentences, no semicolon (`frontend-design/references/ux-writing.md`).
A description has no parentheses; a formula keeps its math brackets. The `frontend-ui` task may
shorten a sentence, but it keeps each statement of AC13. Each text states the exceptions that apply
on its own screen: anchor members only where RM planning reads them (T1, T2, T3).

| ID | Place | Current text that becomes false | New text |
|---|---|---|---|
| T1 | Master RM, Safety Stock hint (`rm/components/columns.tsx:241-242`) | Formula "Safety Stock = Σ (Safety Stock FC FG × resep BOM)" and "Metode Model sudah memuat Safety Stock FC di Forecast M1, jadi tidak ditambahkan lagi di sini." | Formula: "Safety Stock = Σ (safety FG × resep BOM)". Description: "Tiap baris resep memberi safety FG dikali resep BOM. Bahan anchor grup tidak memakai baris resep FG anggota. Bahan anchor menambah safety anggota yang belum tertutup stok, dibagi yield. Bila FG Forecast aktif, FG Percentage memakai Safety Stock FC periode M1. Untuk FG Model bukan anggota grup anchor, S dihitung pada bulan pertama run bila ada baris Safety Stock FC. S adalah Base M1 dikali jumlah % Safety sistem dan % Safety manual, minimal 0. Selain itu, S bernilai 0. Kebutuhan M1 bahan memakai Final M1 dikurangi S, minimal 0, sebelum alokasi stok FG. Safety FG Model adalah S yang dibulatkan ke unit FG, atau Safety Stock FC bulan itu pada bulan lain. FG bukan anggota tanpa baris Safety Stock FC memberi 0, dan FG Others selalu 0. FG anggota grup anchor memakai % safety grup dari forecast-nya dan Forecast M1 utuh. Bila FG Forecast nonaktif, FG bukan anggota pada bahan grup anchor memakai rata-rata pengeluaran FG × %Safety FG, dan bahan lain memakai Safety Stock engine RM. Safety Stock Toko dan Gudang hanya masuk lewat Forecast M1 FG Percentage." |
| T2 | Recommendation, Safety Stock hint (`rm/components/recommendation-columns.tsx:189`) | Formula "FG Forecast aktif: Safety Stock = Σ (Safety Stock FC FG × resep BOM)" and "FG Forecast nonaktif: Safety Stock dari engine RM." | Formula: "FG Forecast aktif: Safety Stock = Σ (safety FG × resep BOM)". Description: the T1 description, then "Nilai berasal dari backend." |
| T3 | Forecast FG, Safety Stock FC (Model) hint (`components/columns.tsx:360`) | "Nilai disimpan saat run dan sudah termasuk di Forecast M1 Model, jadi Safety Stock RM tidak menambahkannya lagi. Safety Stock Toko dan Gudang tidak ada di kolom ini: keduanya sudah di dalam Forecast M1." | Replace those two sentences with: "Nilai disimpan saat run. Pada bulan pertama run, Forecast RM menghitung S dari Base M1 dikali jumlah % Safety sistem dan % Safety manual, minimal 0. Tanpa baris Safety Stock FC, S bernilai 0. Kebutuhan M1 bahan memakai Final M1 dikurangi S, minimal 0, jadi bisa 0 sementara safety tetap. S yang dibulatkan menjadi safety FG di Forecast RM. Safety FG itu bisa berbeda dari kolom ini, misalnya karena % Safety manual. Pada bulan lain, Forecast RM memakai angka kolom ini. FG anggota grup anchor di Forecast RM tetap memakai % safety grup. Bila FG Forecast nonaktif, Forecast RM tidak memakai angka ini. FG Model tidak mendapat Safety Stock Toko dan Gudang." Keep the sentences before them. |
| T4 | Recipe BOM caption, `bomSafetySourceLabel` for `FORECAST` (`recipe/bom-safety-text.ts:9-13`), rendered at `recipe/components/recipe-bom-columns.tsx:59` | "= Safety Stock FC (Forecast FG)" in a no-wrap caption | "= Safety Stock FC, atau bagian safety M1 bila FG Model di bulan pertama run". The caption wraps: `recipe-bom-columns.tsx:59` drops `whitespace-nowrap`. The "=" keeps the formula style of the `AVG_SALES` caption |
| T5 | Materials "Total kebutuhan" hint, `bomSafetySummary` for `FORECAST` (`recipe/bom-safety-text.ts:16-20`), rendered inside parentheses at `recipe/materials/components/material-summary.tsx:37` | "Safety Stock FC × BOM" inside "… + Safety Stock (…), dalam satuan material." | `bomSafetySummary` returns the whole hint per source, and `material-summary.tsx:37` renders it without a template around it. `FORECAST`: "Jumlah kebutuhan material seluruh produk selama horizon Forecast ditambah Safety Stock, dalam satuan material. Safety Stock memakai Safety Stock FC × BOM. FG Model di bulan pertama run memakai bagian safety M1 × BOM." `AVG_SALES`: "Jumlah kebutuhan material seluruh produk selama horizon Forecast ditambah Safety Stock, dalam satuan material. Safety Stock memakai rata-rata pengeluaran FG {N} bulan terakhir × %Safety FG ÷ 100 × BOM." {N} is the window value |

The other help texts that name Model and safety stay true: Forecast FG %Safety, Total Demand,
the M1 legend, and the Percentage Safety Stock FC text (`components/columns.tsx:223-401`). The
`AVG_SALES` branch of T4 keeps its words.

## Permission matrix

| Reader with the listed key | Forecast RM values and texts | Open the Work Order dialog | Recipe and materials values and texts | Anchor preview on `/forecast/settings` | Forecast FG text |
|---|---|---|---|---|---|
| `forecast:rm:read` only | allow | deny (no button) | deny | deny (screen guard); allow (API) | deny |
| `forecast:rm:read` and `forecast:rm:workorder-write` | allow | allow | deny | deny (screen guard); allow (API) | deny |
| `forecast:recipe:read` only | deny | deny | allow | deny | deny |
| `forecast:read` only | deny | deny | deny | allow | allow |
| None of these keys | deny | deny | deny | deny | deny |

No key changes. A system position passes every check.
