# Forecast — FG safety stock — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/` (Forecast FG
components, `others/`, `settings/`, `recipe/`, `rm/`). Routes: `apps/web/src/app/(application)/forecast/`.
UIT document: `docs/testing/forecast-fg-safety-stock-fe-uit.md` (planned by the plan; plan path: PENDING).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast` (`app/(application)/forecast/index.tsx`) | Forecast FG: display filter, calculation label, MoM, M1 with Toko and Gudang, Safety Stock breakdown | `forecast:read` | unchanged | planned (plan path: PENDING) |
| `/forecast/others` (`others.tsx`) | Forecast Others: the same Sales History header, MoM, and M1 text | `forecast:read` | unchanged | planned (plan path: PENDING) |
| `/forecast/settings` (`settings.tsx`), section Global & Engine | Safety Stock Gudang option field | `forecast:read` (route guard) | save (`forecast:settings`) | planned (plan path: PENDING) |
| `/forecast/recipe` and `/forecast/recipe/materials/$rm_slug` | BOM and materials without "SS Outlet" | `forecast:recipe:read` | unchanged | planned (plan path: PENDING) |
| `/forecast/rm` (Master RM and Recommendation tabs) | RM columns without "SS Outlet" | `forecast:rm:read` | unchanged | planned (plan path: PENDING) |

## Wireframes

### Sales History header and values (Forecast FG and Others)

```wireframe
Header cell: Sales History | Select "Tampilkan" [3 bln ▾] (3 bln / 6 bln / 12 bln) @primary
Label (always visible): "Perhitungan memakai 6 bln (Pengaturan Forecast)" @muted
Month chips: Agu 26 @muted | Sep 26 @primary | Okt 26 @primary
Row values: 400 | 380 | 380
MoM chips:  — @muted | ▼ −5,0% @destructive | 0,0% @muted
Rise example: ▲ +12,5% @success
```

- The select holds 3, 6, and 12 months. The default is 3. The value lives in localStorage per
  browser ([README](README.md) BR13). It never sends a request.
- The label shows `sales_history_months` from the settings query. When the filter shows fewer
  months than the calculation, the label adds "· tampil 3 bln".
- Months inside the calculation window use the info style. Months outside it are muted. So the
  user sees which months the average uses.
- The MoM chip sits under each value. It shows the sign, the arrow, and the token (DS-A05). The
  first shown month uses the extra month from the API (BR14, BR15).
- With FG Forecast inactive, the audit column set keeps this header and the MoM chips (BR11).

### M1 cell and Safety Stock column (Forecast FG)

```wireframe
Row: Kode | Nama FG | Sales History | Forecast M1 | M2 | ... | Total Fc | Safety Stock | Total Demand | Stok | Need Prod.
M1 cell: 780 ↑
M1 cell second line (no hover): "termasuk Toko 120 + Gudang 160" @muted
Safety Stock cell: 150 @success
Safety Stock cell second line: "Toko 120 + Gudang 160 · sudah di M1" @muted
Header hint Safety Stock: "Safety Stock = FC. Toko dan Gudang sudah masuk Forecast M1."
Header hint Need Prod.: "Produce = Maks(0, Forecast M1 termasuk Toko + Gudang − Stok)"
Tooltip M1 (extra lines): Forecast sebelum stok 1.280 | Safety Stock Toko 120 | Safety Stock Gudang 20% × Sales Okt 26 = 160
```

- The cell value is `final_forecast` from the API. The text reads `safety_stock_outlet` and the
  new Gudang field. The frontend adds nothing (FD09).
- The second lines show only when Toko or Gudang is above 0.
- The main Safety Stock number is FC Safety only, so Total Demand = Total Fc + this number (BR7).
- Forecast Others shows the same M1 second line. Its Safety Stock cell keeps FC only and adds the
  same second line.

### Settings field (Global & Engine → operational section)

```wireframe
Card: Jendela Waktu
Riwayat Penjualan (bulan) [3 ▾]
Window Safety Stock (bulan) [4 ▾]
Target Layanan Safety Stock Outlet [80% ▾]
Safety Stock Gudang (% Sales M−1) [Nonaktif ▾] (Nonaktif / 10% / 20% / 30% / 40% / 50% / 60% / 70%) @primary
Help: "Ditambahkan ke Forecast M1 sebelum stok. Berlaku langsung, termasuk periode final." @muted
Simpan @primary
```

The existing help text of the card says that Toko reaches "Rekomendasi RM, dan BOM" as its own
value; it changes to say that Toko and Gudang reach RM through Forecast M1 (BR8).
The field is a `SelectForm` like "Target Layanan Safety Stock Outlet". The settings history diff
shows "Safety Stock Gudang" with the old and the new value; an old snapshot shows "Nonaktif".

### RM, Recipe BOM, and materials

```wireframe
Recipe BOM columns: Sales | Forecast | Safety target | Total Safety Stock   ("SS Outlet" removed)
RM and Recommendation columns: ... | Safety Stock | Total Safety Stock | ...   ("SS Outlet" removed)
Formula hint Total Safety Stock: "Total Safety Stock = Safety Stock (BOM). Toko dan Gudang masuk lewat Forecast M1."
```

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` | `staleTime` | Decided |
|---|---|---|---|---|---|
| Forecast FG | paged (unchanged) | 25 | – | unchanged | existing (`use.forecast.ts:106`) |
| Forecast Others | paged (unchanged) | unchanged | – | unchanged | existing |

## List state in the URL (FD04)

No URL param changes. The Sales History display filter is a display preference, not list state:
it lives in localStorage (user requirement R1).

| Storage | Key | Values | Default |
|---|---|---|---|
| localStorage | `forecast.sales-history.display-months.v1` (proposal) | 3, 6, 12 | 3 |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Forecast Settings, operational section | existing fields + the Safety Stock Gudang percentage | 422 → field; 403 → toast | planned (plan path: PENDING) |

After a save, invalidate the settings query and the Forecast FG, Others, recipe, and RM queries.

## Reports

CSV and print of Forecast FG and Others send the `sales-history:<year>:<month>` column keys of the
months that the filter shows. The print Safety Stock cell shows "150 (Toko 120 + Gudang 160 sudah
di M1)". CSV has numeric columns for FC, Toko, and Gudang. MoM is not in the reports (ASSUMPTION,
README → Open questions).

## States

Standard loading, empty, error, and no-permission states (`docs/DESIGN.md`). Without
`forecast:settings` the field is disabled, like the other fields of the section (`canWrite`,
`operational-settings-section.tsx:22`).
