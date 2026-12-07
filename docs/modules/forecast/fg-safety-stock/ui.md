# Forecast — FG safety stock — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/` (Forecast FG
`components/`, `others/`, `settings/`, `recipe/`, `rm/`). Routes: `apps/web/src/app/(application)/forecast/`.
UIT document: [`docs/testing/forecast-fg-safety-stock-fe-uit.md`](../../../testing/forecast-fg-safety-stock-fe-uit.md).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast` (`index.tsx`) | Forecast FG: display filter, calculation label, MoM, M1 note, Safety Stock FC, shared horizon | `forecast:read` | change the horizon (`forecast:horizon-settings`); a global Run Forecast (`forecast:run`) sets the table view (BR21, implemented (`docs/plans/2026-11-17-forecast-run-horizon-display.md`)) | implemented |
| `/forecast/others` (`others.tsx`) | Forecast Others: the same Sales History header, MoM, and M1 note | `forecast:read` | unchanged | implemented |
| `/forecast/settings` (`settings.tsx`), Global & Engine | Safety Stock Gudang percentage | `forecast:read` (route guard) | save (`forecast:settings`) | implemented |
| `/forecast/rm` (Forecast RM and Recommendation) | One Safety Stock column; Sales History months of the display filter | `forecast:rm:read` | unchanged | implemented |
| `/forecast/recipe`, `/forecast/recipe/materials/$rm_slug` | One Safety Stock column with its source | `forecast:recipe:read` | unchanged | implemented |

## Wireframes

### Forecast FG table header and row

```wireframe
Filter bar: Cari | Status | Filter | Periode mulai [Nov ▾][2026 ▾] | Horizon [4 Bulan ▾] @primary
Sales History header: "SALES HISTORY · MOM" | Select [3 bln ▾] (3 bln / 6 bln / 12 bln)
Label, wraps inside the chip width: "Perhitungan memakai rata-rata 3 bln (Pengaturan Forecast)" @muted
Month chips, 64px each: Agu 2026 | Sep 2026 | Okt 2026
Row values: 2.607 | 2.676 | 2.843
MoM chips: ▼ −3,5% @destructive | ▲ +2,6% @success | ▲ +6,2% @success
Forecast header: "FORECAST" | "Window Safety Stock: 4 bulan" @success
Legend: "M1 sudah termasuk Safety Stock Toko + Gudang" @info
M1 cell: 204 ↑
M1 note, no hover: "+Toko 0" / "+Gudang 569" @info
Columns after the months: Total Fc | Safety Stock FC | Total Demand | Stok | Need Prod.
Tooltip M1: Base Forecast 3.009 | Safety Stock Toko +0 | Safety Stock Gudang (20% × Sales M−1) +569 | Forecast sebelum stok 3.578 | Alokasi stok 3.374 | Final Forecast 204
```

- The month chips set the column width. The label and the title row wrap inside it.
- The label names the months the calculation reads: PERCENTAGE "Perhitungan memakai rata-rata N bln
  (Pengaturan Forecast)", MODEL "Perhitungan Model memakai histori 14 bln", Others "Safety Stock
  Others memakai rata-rata N bln (Window Safety Stock)". It adds "· tampil N bln" when the filter differs.
- The M1 note shows only when the month has an addition. All values come from the API.
- The Safety Stock FC cell shows FC Safety only.
- The Horizon select shows the table horizon: the URL `horizon`, else the shared value (BR18, BR23).
  It is disabled without `forecast:horizon-settings`. Implemented: `docs/plans/2026-11-17-forecast-run-horizon-display.md`.

### Safety Stock Toko and Gudang in every month (BR24–BR27)

Status: implemented (2026-12-04, `docs/plans/2026-12-04-forecast-safety-all-months.md`). No new control, no new column, no new endpoint. The same
`safety_addition` field now has a value in every PERCENTAGE month. Every number below follows
README → BR24–BR27 and `allocateStock` (`apps/api/src/lib/planning/forecast.stock-allocation.utils.ts`).

```wireframe
Forecast header: "FORECAST" | "Window Safety Stock: 4 bulan" @success
Legend: "Forecast Percentage sudah termasuk Safety Stock Toko + Gudang di setiap bulan" @info
Months: Des 2026 (M1) | Jan 2027 (M2) | Feb 2027 (M3) | Mar 2027 (M4)
Final cells: 0 | 960 | 1.230 | 1.380
Note under each cell, no hover: +Toko 120 / +Gudang 160 | +Toko 120 / +Gudang 160 | +Toko 120 / +Gudang 160 | +Toko 120 / +Gudang 160 @info
Columns: Total Fc 3.570 | Safety Stock FC 150 | Total Demand 3.720 | Stok 1.500 | Need Prod. 0 (sisa 220)
Tooltip M3: Base Forecast 950 | Safety Stock Toko +120 | Safety Stock Gudang (20% × Sales M−1, nilai M1) +160 | Forecast sebelum stok 1.230 | Alokasi stok 0 | Final Forecast 1.230
```

#### Example 1 — Forecast FG, PERCENTAGE M1–M4 (the wireframe)

Input: stored gross (`base_forecast`) 1,000 / 900 / 950 / 1,100. Sales M−1 (November 2026) 800,
p 20 → Gudang ROUND(800 × 20 ÷ 100) = 160. Toko 120. Addition per month 280. Opening stock 1,500.
FC Safety 150.

| Value | M1 Des | M2 Jan | M3 Feb | M4 Mar | Total |
|---|---|---|---|---|---|
| Stored gross | 1,000 | 900 | 950 | 1,100 | 3,950 |
| + Toko | 120 | 120 | 120 | 120 | 480 |
| + Gudang | 160 | 160 | 160 | 160 | 640 |
| Gross (Forecast sebelum stok) | 1,280 | 1,180 | 1,230 | 1,380 | 5,070 |
| Stock left before the month | 1,500 | 220 | 0 | 0 | — |
| Alokasi stok | 1,280 | 220 | 0 | 0 | 1,500 |
| **Final (shown in the cell)** | **0** | **960** | **1,230** | **1,380** | **Total Fc 3,570** |

| Column | Before (today, M1 only) | After (BR24) | Difference |
|---|---|---|---|
| Gross M1 / M2 / M3 / M4 | 1,280 / 900 / 950 / 1,100 | 1,280 / 1,180 / 1,230 / 1,380 | 0 / +280 / +280 / +280 |
| Final M1 / M2 / M3 / M4 | 0 / 680 / 950 / 1,100 | 0 / 960 / 1,230 / 1,380 | 0 / +280 / +280 / +280 |
| Total Fc | 2,730 | 3,570 | +840 (3 × 280, M2–M4) |
| Total Demand (Total Fc + FC Safety 150) | 2,880 | 3,720 | +840 |
| Need Prod. (Final M1) | 0 | 0 | 0 |
| Sisa stok (Stok − Gross M1) | 220 | 220 | 0 |
| Covered until | M1 | M1 | — |

Check: M1 already holds 280 today, so it does not change. M1 takes 1,280 of the 1,500 stock in both
cases. M2 gets the last 220: before 900 − 220 = 680, after 1,180 − 220 = 960. M3 and M4 get no stock.

#### Example 2 — AC23, opening stock 500, PERCENTAGE M1–M2

| Value | M1 | M2 | Total |
|---|---|---|---|
| Stored gross | 1,000 | 900 | |
| Gross after BR24 | 1,280 | 1,180 | |
| Alokasi stok | 500 | 0 | 500 |
| **Final after** | **780** | **1,180** | **Total Fc 1,960** |
| Final before | 780 | 900 | Total Fc 1,680 |

Need Prod. 780 before and after. Total Demand 1,830 → 2,110. Sisa stok 0.

#### Example 3 — AC24, opening stock 2,000, PERCENTAGE M1–M2

| Value | M1 | M2 |
|---|---|---|
| Gross after | 1,280 | 1,180 |
| Alokasi stok | 1,280 | 720 |
| **Final after** | **0** | **460** |
| Final before (M2 gross 900) | 0 | 180 |

Sisa stok 720 before and after. Covered until M1.

#### Example 4 — months without the addition (AC25)

| FG | M1 | M2 | M3 | Note under the cell |
|---|---|---|---|---|
| Regular FG: M1 PERCENTAGE, M2 no row, M3 MODEL | +280 | 0 | 0 | M1 only |
| FG Others, PERCENTAGE M1–M3 | 0 | 0 | 0 | none |
| Regular FG, MODEL M1–M3 | 0 | 0 | 0 | none (FC Safety is inside the MODEL forecast) |

#### Example 5 — Recipe BOM, Forecast RM, Recommendation (AC27)

Input: FG PERCENTAGE M1–M3, stored gross 100 / 100 / 100, Toko 3, p 0 (Gudang 0), opening FG
stock 150, recipe 2 units of RM per FG. RM safety from FC Safety: 18 (unchanged, BR8a).

| Value | M1 | M2 | M3 |
|---|---|---|---|
| FG gross before | 103 | 100 | 100 |
| FG final before | 0 | 53 | 100 |
| RM need before (× 2) | 0 | 106 | 200 |
| FG gross after | 103 | 103 | 103 |
| Alokasi stok after | 103 | 47 | 0 |
| FG final after | 0 | 56 | 103 |
| **RM need after (× 2)** | **0** | **112** | **206** |

An anchor member FG and an `RM_ENGINE` RM show no change (AC28).

#### Text changes (Indonesian UI)

| Place | Today | New |
|---|---|---|
| `forecast-periods-header.tsx:7` legend | "M1 sudah termasuk Safety Stock Toko + Gudang" | "Forecast Percentage sudah termasuk Safety Stock Toko + Gudang di setiap bulan" |
| `forecast-month-cell.tsx` tooltip, Gudang row | "Safety Stock Gudang (p% × Sales M−1)" | "Safety Stock Gudang (p% × Sales M−1, nilai M1)" in M2–Mn; M1 unchanged |
| `forecast-month-cell.tsx:149` PERCENTAGE note | "… Safety Stock Toko dan Gudang masuk Forecast M1." | "… Safety Stock Toko dan Gudang masuk setiap bulan Forecast Percentage, nilainya sama dengan M1." |
| `columns.tsx:336` Total Fc | "Final Forecast M1 sudah termasuk Safety Stock Toko dan Gudang." | "Final Forecast setiap bulan Percentage sudah termasuk Safety Stock Toko dan Gudang." |
| `columns.tsx:366` Total Demand | "… sudah di dalam Total Fc lewat Forecast M1, jadi dihitung satu kali." | "… sudah di dalam Total Fc lewat setiap bulan Forecast Percentage." |
| `columns.tsx:387` Need Prod. | unchanged (Need Prod. is still M1) | unchanged |
| `forecast-safety-hints.ts:11` | "… keduanya sudah di dalam Forecast M1." | "… keduanya sudah di dalam setiap bulan Forecast Percentage." |
| `forecast-print.ts:247` print header; `@erp/shared` `forecast-report.ts:52-53` CSV header | "SS TOKO (DI M1)", "SS GUDANG (DI M1)" | "SS TOKO (PER BULAN)", "SS GUDANG (PER BULAN)" |
| `operational-settings-section.tsx:95` | "Safety Stock Toko dan Gudang hanya ditambahkan ke Forecast M1 metode Percentage." | "Safety Stock Toko dan Gudang ditambahkan ke setiap bulan Forecast metode Percentage, dengan nilai M1." |

### Run horizon on the table (BR18, BR21–BR23)

Status: implemented (`docs/plans/2026-11-17-forecast-run-horizon-display.md`). No new control and no new endpoint.

```mermaid
flowchart LR
    M[Sidebar: Forecast FG] -->|no horizon in URL| T[Forecast FG table: shared horizon]
    T -->|Run Forecast toolbar| D[Run dialog: Horizon = table horizon]
    D -->|run completed| V[Forecast FG table: run horizon and start period, URL]
    D -->|run failed or per-FG run| T
    V -->|holder picks a Horizon| S[PUT horizon, URL horizon removed]
    S --> T
    V -->|Sidebar: Forecast FG| T
```

| Place | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Forecast FG table | months from `start_month`, `start_year`, and the table horizon (URL `horizon`, else `fg_horizon_months`, else 4) | read the list | `GET /api/app/forecast` (unchanged, `horizon` query) | `forecast:read` | AC16 |
| Run dialog, toolbar | Horizon default = table horizon; Bulan Mulai, Tahun Mulai | Run Forecast | `POST /api/app/forecast/run` (unchanged) | `forecast:run` | AC20 |
| Run dialog, completed (global run only) | `horizon`, `start_month`, `start_year` of the submitted run | write them to the URL, page 1 | none (URL) | `forecast:run` | AC18, AC19, AC22 |
| Horizon select | table horizon | pick a value: save the shared horizon, then remove the URL `horizon` | `PUT /api/app/forecast/settings/horizon` (unchanged) | `forecast:horizon-settings` | AC21 |
| Sidebar menu Forecast FG | — | open `/forecast` without `horizon` | none | `forecast:read` | AC16 |

| Role × action | Read table with URL horizon | Run (global) sets the URL view | Pick a Horizon |
|---|---|---|---|
| `forecast:read` only | allow | deny (no Run button) | deny (disabled) |
| `forecast:read` + `forecast:run` | allow | allow | deny (disabled) |
| `forecast:read` + `forecast:horizon-settings` | allow | deny (no Run button) | allow |
| all three keys | allow | allow | allow |

Approach: the Run dialog reports a completed global run to the page through a callback with the
submitted values. The page writes them with its table state. The dialog does not navigate itself,
because the page owns the URL state (FA layer direction). A per-FG run does not call it.

### Settings field (Global & Engine → Jendela Waktu)

```wireframe
Riwayat Penjualan (bulan) [3 ▾] | Window Safety Stock (bulan) [4 ▾]
Target Layanan Safety Stock Outlet [80% (Z 0,8416) ▾] | Safety Stock Gudang (% Sales M−1) [Nonaktif ▾]
Options: Nonaktif / 10% / 20% / 30% / 40% / 50% / 60% / 70%
Help lines: Window Safety Stock; Safety Stock Toko; "Safety Stock Gudang = ROUND(Sales M−1 × persen ÷ 100). …" @muted
Simpan Pengaturan @primary
```

The settings history diff shows the row "Safety Stock Gudang" with the percentage, or "0% (Nonaktif)".

### RM, Recommendation, Recipe BOM, materials

```wireframe
Recommendation: Material | MOQ | Safety Stock | Net Stock | Di QC | Stok + Open PO | Sales History | LT | Needs Buy …
Sales History header (RM): "3 bulan terakhir · diatur di Forecast FG" @muted
Forecast RM header: "Riwayat Pemakaian (3 bln)" / "Jumlah bulan diatur di Forecast FG" @muted
Recipe BOM: Produk | Materials | Sales | Forecast | Safety Stock
Recipe BOM Safety Stock cell: 3.413 @info / "= Safety Stock FC (Forecast FG)" @muted
Recipe BOM Safety Stock cell, FG Forecast inactive: "= rata-rata Sales 4 bln × %Safety FG" @muted
Materials allocation table: Kode | Nama produk | months | Safety Stock × BOM
```

## Help text

Rule: each "?" text states the formula that the code runs. The texts live in the components; this
file names where they are, not their words.

| Place | File | Rule |
|---|---|---|
| %Safety, Total Fc, Safety Stock FC (PERCENTAGE and MODEL), Total Demand, Need Prod. | `components/columns.tsx` | BR4, BR7, BR8a, BR12 |
| Safety Stock FC and Total Demand of Others | `others/components/columns.tsx` | BR7 |
| M1 tooltip | `components/forecast-month-cell.tsx` | BR1, BR4 |
| Window Safety Stock, Safety Stock Toko, Safety Stock Gudang | `settings/components/operational-settings-section.tsx` | BR1, BR8b |
| RM Safety Stock, Total Demand, Net Stock, Rekomendasi | `rm/components/columns.tsx`, `recommendation-columns.tsx`, `planning-columns.tsx` | BR8a, BR8c |
| Recipe BOM source label; materials "Total kebutuhan" | `recipe/bom-safety-text.ts` | BR8a, BR8b |

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `staleTime` | Decided |
|---|---|---|---|---|
| Forecast FG, Forecast Others | paged (unchanged) | 25 | default | existing screens |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `start_month`, `start_year` | Periode mulai | current month |
| `sortBy`, `sortOrder` | column sort; `need_produce` follows the shown value | `code`, `asc` |
| `horizon` on `/forecast` | set by a completed global run; removed by a saved Horizon pick (BR18, BR21, BR23; implemented (`docs/plans/2026-11-17-forecast-run-horizon-display.md`)). No default is written to the URL | none: the shared setting, else 4 |
| `horizon` on `/forecast/others` | Horizon select of Others (per viewer) | 4 |

The display filter is not URL state. It is the localStorage key `forecast.sales-history.view.v1`
(`sales-history-view.ts`).

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Global settings | adds `warehouse_safety_stock_percentage` | 403, 422 → toast | replaced 2026-12-05 by `warehouse_safety` ([percentage-settings ui](../percentage-settings/ui.md)) |
| Horizon select on Forecast FG (auto-save) | `fg_horizon_months` | 403, 422 → toast; the select keeps the saved value. On success the URL `horizon` is removed (BR23, implemented (`docs/plans/2026-11-17-forecast-run-horizon-display.md`)) | implemented |

## Reports

CSV and print send the display filter as `sales_history_view` and add the Toko and Gudang columns
after Safety Stock FC ([api.md](api.md#report-columns)).

## States

- FG Forecast inactive: Forecast FG shows the audit columns (code, name, Sales History with MoM,
  MAPE). The Horizon select is hidden, as before.
- Settings failed on the first load (no cached settings): the loader waits for the settings, so the route error shows, as before.
- Search, filter, sort, or page change: the page stays; only the table area shows `TableSkeleton`, and a failed list shows `TableLoadError` with "Coba Lagi" (plan `docs/plans/2026-12-07-list-search-loading.md` BR1–BR3).
- Settings loading or failed on a later refetch: Forecast FG uses the URL `horizon`, else 4, and the label "Tampil N bln".
- Mutation pending: the Horizon select is disabled until the save returns.
- Storage blocked: the display filter works in memory for the page and starts at 3.
