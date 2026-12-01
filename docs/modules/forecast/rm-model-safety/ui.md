# Forecast — RM safety for Model FG — UI

Status: implemented on `bugfix/rm-model-safety-line`

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/`. Routes:
`apps/web/src/app/(application)/forecast/`. QA report (black box per AC): `docs/qa/2026-11-30-rm-model-safety.md`.

No screen, route, control, or column is added or removed. The server values in the existing cells
change (BR2–BR7), and six texts change (BR10). The web computes nothing new (FA10). The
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
| `/forecast/rm` (`app/(application)/forecast/rm.tsx`) | Master RM and Recommendation | `forecast:rm:read` | unchanged | implemented (values, texts) |
| `/forecast/recipe` (`app/(application)/forecast/recipe/index.tsx`) | Recipe BOM with Komposisi bahan | `forecast:recipe:read` | unchanged | implemented (values, caption) |
| `/forecast/recipe/materials/$rm_slug` (`app/(application)/forecast/recipe/materials/$rm_slug.tsx`) | FG allocation and summary per RM | `forecast:recipe:read` | unchanged | implemented (values, summary text) |
| `/forecast/settings` (`app/(application)/forecast/settings.tsx`) | Anchor group preview dialog | `forecast:read` (route guard) | unchanged | implemented (values) |
| `/forecast` (`app/(application)/forecast/index.tsx`) | Forecast FG | `forecast:read` | unchanged | implemented (two texts) |

## Elements

### Master RM and Recommendation `/forecast/rm`

Floorplan: list report (unchanged).

```wireframe
Forecast RM @primary | Print PDF | CSV
Material | MOQ | Safety Stock (?) | Net Stock (?) | Stok + Open PO @table
RM R · KODE-R | 5.000 | 160 | 840 / Stok fisik 1.000 | …
```

The numbers follow AC1 and AC2. The wireframe shows the Recommendation view: Net Stock and Stok + Open PO
are Recommendation columns only (`rm/master-columns.ts:3`).

Master RM is not reachable while FG Forecast is active: `/forecast/rm` without a group redirects to FFO
(`rm/planning-navigation.ts:6-7`), and the sidebar hides Master RM (`components/layout/sidebar.config.ts:745`).
Its Safety Stock column shows only with FG Forecast active (`rm/components/columns.tsx:231`). So T1 is not
reachable today. It keeps the T2 rule text, so that no screen states the old rule (CODE review fe r1, C1).

| Element | Data shown (wire names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Safety Stock cell, Master RM | `planning.safety_stock`, fallback `safety_stock` (`rm/components/columns.tsx:246-249`) | read → `GET /api/app/forecast/rm` | `forecast:rm:read` | AC1, AC6, AC7, AC9, AC10 |
| Safety Stock cell, Recommendation | `planning.safety_stock`, fallback `effective_safety_stock` (`rm/components/recommendation-columns.tsx:189`) | read → `GET /api/app/forecast/rm` | `forecast:rm:read` | AC1, AC16 |
| Net Stock cell and its stock sub-line | `net_stock`; `current_stock` labeled Stok fisik, or `paired_fg_stock` as RM + FG for PS1 | read → `GET /api/app/forecast/rm` | `forecast:rm:read` | AC2, AC16 |
| Monthly need cells, Total Demand, Total Need, Rekomendasi | `planning.monthly[].source_need`, `planning.monthly[].effective_need`, `total_demand`, `planning.total_need`, `planning.recommendation_quantity` | read → `GET /api/app/forecast/rm` | `forecast:rm:read` | AC1, AC3, AC4, AC14, AC17 |
| Sort by need | `need_produce` | `GET /api/app/forecast/rm?sortBy=need_produce` | `forecast:rm:read` | AC19 |
| Work Order dialog | `recommendation_quantity`, `net_stock`; the new quantity starts from `work_order_quantity` or else `recommendation_quantity` (`work-order-dialog.tsx:62-63`, `:164-169`). A stored quantity is not recomputed | open from the row button (`recommendation-columns.tsx:246-251`); save is unchanged | `forecast:rm:read` for the data; `forecast:rm:workorder-write` to open the dialog | AC12 |
| Bulk horizon material dialog | planning report rows | read → `GET /api/app/forecast/rm/planning/report` | `forecast:rm:read` | AC19 |
| Safety Stock help text, Recommendation (T2); Master RM (T1, not reachable today) | text T1 and T2 below | `?` trigger | `forecast:rm:read` | AC13 |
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

Floorplan: list report (unchanged). Only the two Safety Stock FC help texts change: T3 (Model) and
T6 (Percentage). Every value stays (AC11).

| Element | Data shown (wire names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Safety Stock FC (Model) help text | text T3 below | `?` trigger | `forecast:read` | AC13 |
| Safety Stock FC (Percentage) help text, shown when the global method is Percentage | text T6 below | `?` trigger | `forecast:read` | AC13 |
| M1, Safety Stock FC, Total Demand, Need Produce | unchanged | read → `GET /api/app/forecast` | `forecast:read` | AC11 |

## Texts (BR10)

Indonesian UI text, sentence case, full sentences, no semicolon (`frontend-design/references/ux-writing.md`).
A description has no parentheses; a formula keeps its math brackets. The implemented hints cover the statements in AC13. T1–T3 state only the changed case with
its scope: FG Forecast active and a Model FG other than Others that the read does not count as an anchor member. They say
that every other case keeps its existing rule. The full rule table is README BR1–BR10. A tooltip
does not repeat it (user decision 2026-11-30, after DESIGN review r6).

| ID | Place | Previous text at the fork | Implemented text |
|---|---|---|---|
| T1 | Master RM, Safety Stock hint (`rm/components/columns.tsx:241-242`) | Formula "Safety Stock = Σ (Safety Stock FC FG × resep BOM)" and "Metode Model sudah memuat Safety Stock FC di Forecast M1, jadi tidak ditambahkan lagi di sini." | Formula: "Kontribusi resep = Σ (safety FG × resep BOM)". Description: "Aturan ini berlaku saat FG Forecast aktif untuk FG Model biasa, yaitu FG selain FG Others yang tidak dihitung sebagai anggota grup anchor. Bagian safety M1 adalah Base M1 dikali jumlah % Safety sistem dan % Safety manual, minimal 0, pada bulan pertama run. Tanpa baris Safety Stock FC, bagian ini 0. Kebutuhan M1 bahan memakai Final M1 FG dikurangi bagian itu, minimal 0. Bagian itu, dibulatkan ke unit FG, menjadi safety FG. Pada bulan lain, safety FG memakai Safety Stock FC bulan itu. Kasus lain memakai aturan yang sudah ada. Bahan anchor juga menambah sisa safety anggota grup setelah cakupan stok dan suplai, dalam satuan stok." |
| T2 | Recommendation, Safety Stock hint (`rm/components/recommendation-columns.tsx:189`) | Formula "FG Forecast aktif: Safety Stock = Σ (Safety Stock FC FG × resep BOM)" and "FG Forecast nonaktif: Safety Stock dari engine RM." | Formula: "FG Forecast aktif: Kontribusi resep = Σ (safety FG × resep BOM)". Description: the T1 description, then "Nilai berasal dari backend." |
| T3 | Forecast FG, Safety Stock FC (Model) hint (`components/forecast-safety-hints.ts`) | "Nilai disimpan saat run dan sudah termasuk di Forecast M1 Model, jadi Safety Stock RM tidak menambahkannya lagi. Safety Stock Toko dan Gudang tidak ada di kolom ini: keduanya sudah di dalam Forecast M1." | Replace those two sentences with: "Nilai disimpan saat run. Saat FG Forecast aktif, Forecast RM menghitung bagian safety M1 untuk FG Model biasa, yaitu FG selain FG Others yang tidak dihitung sebagai anggota grup anchor. Bagian itu adalah Base M1 dikali jumlah % Safety sistem dan % Safety manual, minimal 0, pada bulan pertama run. Tanpa baris Safety Stock FC, bagian ini 0. Kebutuhan M1 bahan memakai Final M1 FG dikurangi bagian itu, minimal 0. Bagian itu, dibulatkan ke unit FG, menjadi safety FG untuk Safety Stock bahan. Angkanya bisa berbeda dari kolom ini. Pada bulan lain, Forecast RM memakai angka kolom ini. Kasus lain memakai aturan yang sudah ada. FG Model tidak mendapat Safety Stock Toko dan Gudang." Keep the sentences before them. |
| T4 | Recipe BOM caption, `bomSafetySourceLabel` for `FORECAST` (`recipe/bom-safety-text.ts:9-13`), rendered at `recipe/components/recipe-bom-columns.tsx:59` | "= Safety Stock FC (Forecast FG)" in a no-wrap caption | "= Safety Stock FC, atau bagian safety M1 bila FG Model di bulan pertama run. FG Others 0". The caption wraps: `recipe-bom-columns.tsx:59` sets `whitespace-normal` on the caption, because the table cell has `whitespace-nowrap` (`components/ui/table/data-table-grid.tsx:73-82`). The "=" keeps the formula style of the `AVG_SALES` caption |
| T5 | Materials "Total kebutuhan" hint, `bomSafetySummary` for `FORECAST` (`recipe/bom-safety-text.ts:16-20`), rendered inside parentheses at `recipe/materials/components/material-summary.tsx:37` | "Safety Stock FC × BOM" inside "… + Safety Stock (…), dalam satuan material." | `bomSafetySummary` returns the whole hint per source, and `material-summary.tsx:37` renders it without a template around it. `FORECAST`: "Jumlah kebutuhan material seluruh produk selama horizon Forecast ditambah Safety Stock, dalam satuan material. Safety Stock memakai Safety Stock FC × BOM. FG Model di bulan pertama run memakai bagian safety M1 yang dibulatkan ke unit FG, lalu × BOM. FG Others memberi 0." `AVG_SALES`: "Jumlah kebutuhan material seluruh produk selama horizon Forecast ditambah Safety Stock, dalam satuan material. Safety Stock memakai rata-rata pengeluaran FG {N} bulan terakhir × %Safety FG ÷ 100 × BOM." {N} is the window value |
| T6 | Forecast FG, Safety Stock FC (Percentage) hint, `RM_SAFETY_ACTIVE_TEXT` (`components/forecast-safety-hints.ts`) | "Safety Stock RM = Safety Stock FC × resep BOM." It also shows when a FG has a Model M1 row under a Percentage global method (AC9 d), where it is false | "Safety Stock RM = Safety Stock FC × resep BOM untuk FG dengan baris M1 Percentage. Saat FG Forecast aktif, FG Model biasa pada bulan pertama run dengan baris Safety Stock FC memakai bagian safety M1, yaitu Base M1 dikali jumlah % Safety sistem dan % Safety manual, minimal 0. Pada bulan lain, FG Model biasa memakai Safety Stock FC. Kasus lain memakai aturan yang sudah ada." (CODE review fe r1 C2, r2 C2, r3 C2) |

Forecast FG retains the %Safety and Total Demand hints (`components/columns.tsx:242-244` and `:364-366`).
The M1 legend still uses `M1_SAFETY_LEGEND` (`components/forecast-periods-header.tsx:7`, `components/columns.tsx:221`).
The `AVG_SALES` branch of T4 keeps its wording.

## Permission matrix

| Reader with the listed key | Forecast RM values and texts | Open the Work Order dialog | Recipe and materials values and texts | Anchor preview on `/forecast/settings` | Forecast FG text |
|---|---|---|---|---|---|
| `forecast:rm:read` only | allow | deny (no button) | deny | deny (screen guard); allow (API) | deny |
| `forecast:rm:read` and `forecast:rm:workorder-write` | allow | allow | deny | deny (screen guard); allow (API) | deny |
| `forecast:recipe:read` only | deny | deny | allow | deny | deny |
| `forecast:read` only | deny | deny | deny | allow | allow |
| None of these keys | deny | deny | deny | deny | deny |

No key changes. A system position passes every check.
