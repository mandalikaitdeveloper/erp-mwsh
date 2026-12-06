# Forecast PERCENTAGE settings per Top 6 scope — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/settings/` and
`apps/web/src/features/forecast/components/`. Route: `apps/web/src/app/(application)/forecast/settings.tsx`.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-forecast-percentage-settings.md`.

Status: implemented ([plan](../../../plans/2026-12-05-forecast-percentage-settings.md)). The change replaces the "Jendela Waktu" card of the global settings panel
(`components/operational-settings-section.tsx`), updates the settings history diff and the Forecast
FG month-cell tooltip. No new screen, dialog, or route.

Data names below come from `@erp/shared`: `ResponseForecastSettingSchema` and
`RequestForecastSettingSchema` (`packages/shared/src/forecast/settings/settings.schema.ts`) for
`sales_history_months`, `safety_window_months`, `outlet_service_level`, and `warehouse_safety`;
`ForecastConfigSnapshotSchema` (`history.schema.ts`) for history; `ResponseForecastSchema`
(`packages/shared/src/forecast/forecast.schema.ts`) for the forecast row.

## Screen flow

```mermaid
flowchart LR
  menu["Sidebar: Pengaturan Forecast"] --> settings["/forecast/settings — Pengaturan Global"]
  settings -->|"Metode = Percentage"| pct["Kartu Percentage: alur hitung + 3 kelompok"]
  settings -->|"Metode = Model, FG Forecast nonaktif"| win["Field Rata-rata Safety Stock FC"]
  settings -->|"tab Riwayat"| hist["Riwayat perubahan"]
  pct -->|"Simpan"| settings
  win -->|"Simpan"| settings
  settings -->|"lihat hasil"| fg["/forecast — Forecast FG (+Toko, +Gudang per bulan)"]
  fg -->|"Horizon"| fg
  rm["/forecast/recipe, /forecast/rm"] -->|"baca proyeksi"| rm
```

Entry: the forecast admin opens `/forecast/settings` from the sidebar. The forecast user sees the
result in `/forecast`; the RM planner in `/forecast/recipe` and `/forecast/rm`.

## Screens

| Route | Purpose | Screen access | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/settings` (`app/(application)/forecast/settings.tsx:12`) | Global forecast settings, PERCENTAGE card, history | `forecast:read` (route guard and sidebar, unchanged) | save (`forecast:settings`) | planned (changed card and history) |
| `/forecast` (`app/(application)/forecast/index.tsx`) | Forecast FG table, detail, CSV, print | `forecast:read` | Horizon (`forecast:horizon-settings`) | planned (values and tooltip copy) |
| `/forecast/recipe`, `/forecast/rm` | Recipe BOM, materials, Forecast RM, Recommendation | `forecast:recipe:read`, `forecast:rm:read` | – | planned (values only) |

`GET /forecast/settings` also accepts `forecast:rm:read` (the API read, `settings.route.ts:39`) for the
RM pages that read the settings cache. That does not open the settings screen.

## Elements

### Settings `/forecast/settings` — PERCENTAGE card

Floorplan: object page section inside the existing settings page (`frontend-design`); one primary
action, the existing Simpan button of the panel. Layout D of the approved mockup.

```wireframe
1 Forecast | 2 + Safety Stock Toko | 3 + Safety Stock Gudang | 4 − Stok
Riwayat & Safety Stock FC: Riwayat penjualan | Rata-rata Safety Stock FC
Safety Stock Toko: Target layanan
Safety Stock Gudang | ★ Top 6 | Lainnya
% Safety Gudang | 30% | 20%
Rata-rata Sales | 3 bulan | 3 bulan
Bulan penerapan + bar M1–M12 | 6 bulan | 3 bulan
Contoh hitung @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Card load | all fields below | read → `GET /api/app/forecast/settings` | `forecast:read` | AC14 |
| Calculation steps 1–4 | static copy: Forecast, + Safety Stock Toko, + Safety Stock Gudang, − Stok | – | `forecast:read` | AC14 |
| Riwayat penjualan | `sales_history_months` | edit → `PUT /api/app/forecast/settings` | `forecast:settings` | – |
| Rata-rata Safety Stock FC | `safety_window_months` | edit → `PUT /api/app/forecast/settings` | `forecast:settings` | – |
| Target layanan (Toko) | `outlet_service_level` | edit → `PUT /api/app/forecast/settings` | `forecast:settings` | AC16 |
| Column header ★ Top 6 / Lainnya | scope names; Top 6 uses the `highlight` token as a recorded DS-C09 exception (README SOP decisions); no other settings element uses it | – | `forecast:read` | AC14 |
| % Safety Gudang (per scope) | `warehouse_safety.top6.percentage`, `warehouse_safety.others.percentage` | edit → `PUT /api/app/forecast/settings` | `forecast:settings` | AC1, AC12 |
| Rata-rata Sales (per scope) | `warehouse_safety.<scope>.sales_window_months` | edit → `PUT /api/app/forecast/settings` | `forecast:settings` | AC1–AC3, AC12 |
| Bulan penerapan + month bar (per scope) | `warehouse_safety.<scope>.application_months`; the bar marks M1..Mn of M1–M12 | edit → `PUT /api/app/forecast/settings` | `forecast:settings` | AC4–AC6, AC14 |
| Scope note | static copy: the Top 6 definition and the Lainnya rule | – | `forecast:read` | AC5, AC7 |
| Contoh hitung | computed in the browser from the Top 6 values of the form (no API) | – | `forecast:read` | AC14 |
| Live note | static copy | – | `forecast:read` | AC9 |

Visibility (keeps today's rule, `operational-settings-section.tsx:30-33`):

- Method PERCENTAGE: the steps, the three groups, the scope table, and the example show.
- Method MODEL with FG Forecast inactive: only "Rata-rata Safety Stock FC" shows, with the copy of
  the AVG_SALES use.
- Method MODEL with FG Forecast active: the card is hidden.
- A hidden field keeps its value in the form and in the PUT body (AC14).
- Without `forecast:settings`, the scope table and the three groups show their values as plain text,
  not as disabled selects (DS-O03: the way to get the permission is not on the screen).

### Copy (Indonesian UI text)

| Element | Text |
|---|---|
| Group 1 title | Riwayat & Safety Stock FC |
| Riwayat penjualan help | Jumlah bulan Sales yang dipakai untuk menghitung Forecast Percentage. |
| Rata-rata Safety Stock FC help | Safety Stock FC = rata-rata Forecast setelah stok di M1–M{n} × % Safety per FG. ({n} = the selected value) |
| Group 2 title | Safety Stock Toko |
| Target layanan help | Makin tinggi target, makin besar buffer. Dihitung dari Sales mingguan tiap toko pada bulan sebelum periode (M−1). |
| Group 3 title | Safety Stock Gudang |
| % Safety Gudang help | Persentase dari rata-rata Sales. |
| Rata-rata Sales help | Rata-rata Sales bulan terakhir sebelum periode (M−1 ke belakang). Bulan tanpa Sales tidak dihitung. |
| Bulan penerapan help | Safety Stock Toko + Gudang ditambahkan ke bulan Forecast Percentage, dari M1 sampai bulan ini. |
| Scope note | Top 6 = sampai 6 forecast group dengan Sales tertinggi di M−1 periode yang dibuka. FG lain dan FG tanpa group masuk Lainnya. |
| Example | Contoh Top 6: rata-rata Sales 1.000 × {p}% = Gudang {g}. Toko + Gudang ditambahkan ke bulan Percentage M1–M{n}. ({p}, {n} from the form; {g} = ROUND(1.000 × p ÷ 100)) |
| Live note | Perubahan langsung terlihat di semua periode, termasuk periode final. Data forecast tersimpan tidak berubah. |
| % option 0 | Nonaktif |
| Month options | 1 bulan … 12 bulan |
| Forecast FG legend (`forecast-periods-header.tsx`, `SAFETY_ADDITION_LEGEND`) | Forecast Percentage sudah termasuk Safety Stock Toko + Gudang di bulan penerapan (Top 6 atau Lainnya). |
| Total Forecast help (`columns.tsx`) | Final Forecast bulan Percentage di dalam bulan penerapan sudah termasuk Safety Stock Toko dan Gudang. |
| Total Demand help, last sentence (`columns.tsx`) | Safety Stock Toko dan Gudang sudah di dalam Total Fc lewat bulan Forecast Percentage di dalam bulan penerapan. |
| Safety Stock FC hint, sentence on Toko and Gudang (`forecast-safety-hints.ts`) | Safety Stock Toko dan Gudang tidak ada di kolom ini: keduanya sudah di dalam bulan Forecast Percentage di dalam bulan penerapan. |

### Settings `/forecast/settings` — Riwayat panel

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Snapshot diff, new row | `after.warehouse_safety` and `before.warehouse_safety`: "% Safety Gudang Top 6", "Rata-rata Sales Top 6", "Bulan penerapan Top 6", and the same three for "Lainnya" | read → `GET /api/app/forecast/settings/history` | `forecast:read` | AC25 |
| Snapshot diff, old row | `warehouse_safety_stock_percentage` as "Safety Stock Gudang (lama)"; missing key → "0% (Nonaktif)" | read → `GET /api/app/forecast/settings/history` | `forecast:read` | AC25 |

### Forecast FG `/forecast` — month cell and Horizon

No layout change. The "+Toko" and "+Gudang" notes show only in months that received an addition
(README BR12).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Month cell notes | `monthly_data[].safety_addition`, `safety_stock_outlet`, `safety_stock_warehouse` | read → `GET /api/app/forecast` | `forecast:read` | AC4, AC15 |
| Month cell tooltip (`forecast-month-cell.tsx:137`, `:151`) | `safety_stock_warehouse_percentage`; text "Safety Stock Gudang ({p}% × rata-rata Sales)" replaces "× Sales M−1" and ", nilai M1"; the info note says Toko + Gudang go into the Percentage months of the scope | read → `GET /api/app/forecast` | `forecast:read` | AC15 |
| FG detail | same row fields | read → `GET /api/app/forecast/:fg_slug` | `forecast:read` | AC24 |
| CSV, print | same values | `GET /api/app/forecast/export`, `POST /api/app/forecast/report/csv`, `POST /api/app/forecast/report/print` | `forecast:read` | AC24 |
| Horizon select | `fg_horizon_months`; the response also refreshes `warehouse_safety` in the settings cache | `PUT /api/app/forecast/settings/horizon` | `forecast:horizon-settings` | AC22 |

### Recipe BOM and RM `/forecast/recipe`, `/forecast/rm`

No layout change. The FG projection, the RM need, and the Recommendation follow README BR8.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Recipe BOM list | `calculation.forecast` and `calculation.ingredients[].monthly` of `ResponseFGRecipeSchema` (`packages/shared/src/forecast/recipe/recipe.schema.ts`), when calculation is on; the recipe detail and reports do not change (api.md) | `GET /api/app/forecast/recipe` | `forecast:recipe:read` | AC8, AC17, AC23 |
| Recipe materials detail | `totals.monthly` of the materials response (`packages/shared/src/forecast/recipe/materials/materials.schema.ts`) | `GET /api/app/forecast/recipe/materials/:rm_slug` | `forecast:recipe:read` | AC8 |
| Forecast RM list and Recommendation (`FG_BOM` RM) | `planning.monthly[].effective_need` and `planning.recommendation_quantity` of `ResponseForecastRmSchema` (`packages/shared/src/forecast/rm/`); each screen shows its own columns of the same list | `GET /api/app/forecast/rm` | `forecast:rm:read` | AC8 |
| Forecast RM detail, planning report | the same `planning` values as the list | `GET /api/app/forecast/rm/:rm_slug`, `GET /api/app/forecast/rm/planning/report` | `forecast:rm:read` | AC8 |
| Forecast RM CSV | `export_mode=table`: the report columns `forecast-values` and `recommendation`; default CSV: `BASE_FORECAST` (source need), `FINAL_FORECAST` (effective need, after an override, `rm/internal/rm-planning.read.shared.ts:229-240`), and `RECOMMENDATION_QUANTITY` (`rm/rm-forecast.service.ts:88-114`) | `GET /api/app/forecast/rm/export` | `forecast:rm:read` | AC8 |

## Permission matrix

| Action (permission) | Forecast admin | Forecast user | RM planner | Horizon manager |
|---|---|---|---|---|
| open the settings screen (`forecast:read`) | allow | allow | deny | allow |
| read the settings API (`forecast:read` or `forecast:rm:read`) | allow | allow | allow | allow |
| save scope settings (`forecast:settings`) | allow | deny | deny | deny |
| save the FG horizon (`forecast:horizon-settings`) | deny | deny | deny | allow |
| read Forecast FG with additions (`forecast:read`) | allow | allow | deny | allow |
| read Recipe BOM, Forecast RM (`forecast:recipe:read`, `forecast:rm:read`) | allow | deny | allow | deny |

The roles are the actors of `README.md`. A real position can hold several of them.

## List loading mode

N/A: no list screen changes.
