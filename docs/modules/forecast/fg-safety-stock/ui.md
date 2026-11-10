# Forecast — FG safety stock — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/` (Forecast FG
components, `others/`, `settings/`, `recipe/`, `rm/`). Routes: `apps/web/src/app/(application)/forecast/`.
UIT document: `docs/testing/forecast-fg-safety-stock-fe-uit.md` (planned by the plan; plan path: PENDING).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast` (`app/(application)/forecast/index.tsx`) | Forecast FG: display filter, calculation label, MoM, M1 with Toko and Gudang, Safety Stock FC, help texts | `forecast:read` | unchanged | planned (plan path: PENDING) |
| `/forecast/others` (`others.tsx`) | Forecast Others: the same Sales History header, MoM, M1 text, and help texts | `forecast:read` | unchanged | planned (plan path: PENDING) |
| `/forecast/settings` (`settings.tsx`), section Global & Engine | Safety Stock Gudang option field; help texts of the window and Toko fields | `forecast:read` (route guard) | save (`forecast:settings`) | planned (plan path: PENDING) |
| `/forecast/recipe` and `/forecast/recipe/materials/$rm_slug` | BOM and materials with one Safety Stock | `forecast:recipe:read` | unchanged | planned (plan path: PENDING) |
| `/forecast/rm` (Master RM and Recommendation tabs) | RM columns with one Safety Stock | `forecast:rm:read` | unchanged | planned (plan path: PENDING) |

## Wireframes

Numbers come from [README](README.md) → Acceptance criteria (AC1, AC3, AC11).

### Sales History header and values (Forecast FG and Others)

```wireframe
Header cell: Sales History (?) | MoM (?) | Select "Tampilkan" [3 bln ▾] (3 bln / 6 bln / 12 bln) @primary
Label PERCENTAGE: "Perhitungan memakai 6 bln (Riwayat Penjualan) · tampil 3 bln" @muted
Label MODEL: "Perhitungan Model memakai 14 bln · tampil 3 bln" @muted
Label Others: "Safety Stock Others memakai 4 bln (Window Safety Stock) · tampil 3 bln" @muted
Month chips: Agu 26 @muted | Sep 26 @primary | Okt 26 @primary
Row values: 400 | 380 | 380
MoM chips:  — @muted | ▼ −5,0% @destructive | 0,0% @muted
Rise example: ▲ +12,5% @success
```

- The select holds 3, 6, and 12 months. The default is 3. The value lives in localStorage per
  browser ([README](README.md) BR13). It never sends a request.
- The label follows the method (BR13). "· tampil N bln" shows only when the filter shows fewer
  months than the calculation reads.
- Months inside the calculation months use the info style. Months outside them are muted.
- The MoM chip sits under each value. It shows the sign, the arrow, and the token (DS-A05). The
  first shown month uses the extra month from the API (BR14, BR15).
- With FG Forecast inactive, the audit column set keeps this header and the MoM chips (BR11).

### M1 cell and Safety Stock FC column (Forecast FG)

```wireframe
Row: Kode | Nama FG | Sales History | Forecast M1 | M2 | ... | %Safety | Total Fc | Safety Stock FC | Total Demand | Stok | Need Prod.
Forecast header (PERCENTAGE only): "Window Safety Stock: 4 bulan" @success
M1 cell: 780 ↑
M1 cell second line (no hover): "termasuk Toko 120 + Gudang 160" @muted
M2 cell: 900
Total Fc: 1.680
Safety Stock FC cell: 200 @success
Total Demand: 1.880 @destructive
Stok: 500
Need Prod.: 780
Tooltip M1: Base Forecast 1.000 | Forecast tersimpan 1.000 | Safety Stock Toko +120 | Safety Stock Gudang (20% × Sales Okt 26 800) +160 | Forecast sebelum stok 1.280 | Alokasi stok 500 | Final Forecast 780
```

- The M1 value is `final_forecast` from the API. The second line and the tooltip read
  `safety_stock_outlet` and the new Gudang fields. The frontend adds nothing (FD09).
- The M1 second line and the Toko and Gudang tooltip rows show only when Toko or Gudang is above 0.
- The Safety Stock FC cell shows FC Safety only, with no second line (BR7, R5). Total Demand =
  Total Fc + this number.
- Forecast Others shows the same M1 second line and the same Safety Stock FC cell.

### Settings field (Global & Engine → operational section)

```wireframe
Card: Jendela Waktu
Riwayat Penjualan (bulan) [3 ▾]
Window Safety Stock (bulan) [4 ▾]
Help: S6 text @muted
Target Layanan Safety Stock Outlet [80% ▾]
Help: S7 text @muted
Safety Stock Gudang (% Sales M−1) [Nonaktif ▾] (Nonaktif / 10% / 20% / 30% / 40% / 50% / 60% / 70%) @primary
Help: S8 text @muted
Simpan @primary
```

The field is a `SelectForm` like "Target Layanan Safety Stock Outlet". The settings history diff
shows "Safety Stock Gudang" with the old and the new value; an old snapshot shows "Nonaktif".

### RM, Recipe BOM, and materials

```wireframe
Recipe BOM columns: Sales | Forecast | Safety Stock   ("Safety target", "SS Outlet", "Total Safety Stock" removed)
RM and Recommendation columns: ... | Total Fc | Safety Stock | Total Demand | ...   ("SS Outlet", "Total Safety Stock" removed)
Materials allocation table: ... | Safety Stock   ("SS Outlet", "Total Safety Stock" removed)
RM Safety Stock (AC3): 10
```

## Help text (popovers)

Rule BR18: each text states the formula that the code runs and names its owner rule. Placeholders:
`{window}` = `safety_window_months`, `{history}` = `sales_history_months`, `{p}` = Safety Stock
Gudang percentage, `{shown}` = months of the display filter. A help text without a formula keeps
its current text.

### Forecast FG and Others

| ID | Place | Title | Formula | Description | Owner |
|---|---|---|---|---|---|
| F1 | Sales History header "?" (new) | Sales History | Sales bulan m = Σ pengeluaran FG bulan m. Bulan terakhir = M−1, bulan sebelum M1 periode Forecast. | Pilihan Tampilkan hanya mengubah bulan yang tampil, bukan perhitungan. Safety Stock Gudang memakai Sales M−1. | BR2, BR13, BR14 |
| F2 | Sales History label (inline) | — | PERCENTAGE: "Perhitungan memakai {history} bln (Riwayat Penjualan)". MODEL: "Perhitungan Model memakai 14 bln". Others: "Safety Stock Others memakai {window} bln (Window Safety Stock)". Suffix " · tampil {shown} bln" when fewer months show. | — | BR13 |
| F3 | MoM "?" (new) | MoM | MoM = (Sales bulan ini − Sales bulan sebelumnya) ÷ Sales bulan sebelumnya × 100 | Satu desimal. "—" bila Sales bulan sebelumnya 0. ▲ naik, ▼ turun. | BR15 |
| F4 | Forecast header label (inline) | — | PERCENTAGE: "Window Safety Stock: {window} bulan", with M1–M{window} highlighted. MODEL: no label and no highlight. | — | BR19 |
| F5 | M1 cell tooltip, formula lines (new) | Final Forecast | Final Forecast M1 = Maks(0, Forecast sebelum stok − Stok). Forecast sebelum stok = Forecast tersimpan + Safety Stock Toko + Safety Stock Gudang. | MODEL: Forecast tersimpan = Base × (1 + (Safety Stock Ratio + Add Safety Ratio + Manual Ratio) ÷ 100). PERCENTAGE: Forecast tersimpan = Base Forecast. Safety Stock Gudang = ROUND(Sales M−1 × {p} ÷ 100). | BR1, BR4 |
| F6 | M1 cell tooltip, PERCENTAGE note | — | — | "Gross demand mengikuti growth dan pembagian EDAR sesuai role. Need Produce mengurangi stok dari M1; jika stok cukup, sisanya dialokasikan lagi mulai M1. Trend mengikuti gross demand. Safety Stock FC disimpan terpisah; Safety Stock Toko dan Gudang masuk Forecast M1." | BR4, BR7 |
| F7 | M1 second line (inline) | — | "termasuk Toko {Toko} + Gudang {Gudang}" | — | BR4 |
| F8 | %Safety header "?" (MODEL; the column is hidden for PERCENTAGE) | % Safety Stock | % Safety sistem = Safety Stock FC ÷ Base Forecast M1 × 100 | Base Forecast M1 = hasil engine Model sebelum rasio, tanpa Safety Stock Toko dan Gudang. Rasio dihitung saat run dan disimpan. Forecast M1 Model = Base × (1 + (% Safety sistem + % Safety manual + Manual Ratio) ÷ 100). | BR19 |
| F9 | Total Fc header "?" | Total Forecast | Total Fc = Σ Final Forecast M1–Mn (setelah alokasi stok) | Final Forecast M1 sudah termasuk Safety Stock Toko dan Gudang. | BR4, BR7 |
| F10 | Safety Stock FC header "?", PERCENTAGE | Safety Stock FC (Percentage) | Safety Stock FC = rata-rata Forecast setelah stok M1–M{window} × %Safety FG ÷ 100 | {window} = Window Safety Stock (Pengaturan Forecast). Forecast setelah stok = hasil run setelah stok awal, tanpa Safety Stock Toko dan Gudang. Bila horizon lebih pendek, rata-rata memakai bulan yang ada. Nilai disimpan saat run. Safety Stock RM = Safety Stock FC × resep BOM. | BR19, BR8 |
| F11 | Safety Stock FC header "?", MODEL | Safety Stock FC (Model) | Safety Stock FC = Z-value × MAE × Faktor Lead Time | Faktor Lead Time = √(Lead Time ÷ 30) bila lead time aktif di Pengaturan Forecast, selain itu 1. MAE = MAE engine; bila 0, \|Forecast M1 engine − Sales M−1\|. Model tidak memakai Window Safety Stock. % Safety manual tidak mengubah angka ini. Nilai disimpan saat run. Safety Stock RM = Safety Stock FC × resep BOM. | BR19, BR8 |
| F12 | Safety Stock FC header "?", Others tab | Safety Stock FC (Others) | Safety Stock FC = rata-rata pengeluaran FG {window} bulan sebelum periode × %Safety ÷ 100 | {window} = Window Safety Stock. Nilai disimpan saat Forecast Others diisi atau %Safety diubah. Safety Stock RM = Safety Stock FC × resep BOM. | BR19, BR8 |
| F13 | Total Demand header "?" (Forecast FG and Others) | Total Demand | Total Demand = Total Fc + Safety Stock FC | Safety Stock Toko dan Gudang sudah di dalam Total Fc lewat Forecast M1, jadi dihitung satu kali. | BR7 |
| F14 | Need Prod. header "?" | Need Produce | Need Produce = Maks(0, Forecast M1 sebelum stok − Stok) | Forecast M1 sebelum stok = Forecast tersimpan + Safety Stock Toko + Safety Stock Gudang. Stok = stok FG awal periode. Angka hijau adalah sisa stok; sisa dialokasikan lagi mulai M1 sampai Mn, dan label menunjukkan bulan terakhir yang tercukupi penuh. Urutan sort mengikuti angka ini. | BR4, BR12 |

The header picks F10 or F11 from the settings `forecast_method`; FG Forecast inactive uses F11
(the run falls back to MODEL). %Safety (F8) uses the engine base M1 as the denominator. The
ratio is computed at run time and stored, and Toko and Gudang exist only at read time (BR5). So
"Forecast Bulan 1" is not the M1 that holds Toko and Gudang.

### Settings

| ID | Place | Text | Owner |
|---|---|---|---|
| S6 | Window Safety Stock help (new) | "Bulan rata-rata Safety Stock FC metode Percentage (Forecast M1–M{window} setelah stok) dan Others ({window} bulan sebelum periode). Metode Model tidak memakai window ini. Safety Stock RM = Safety Stock FC × resep BOM." | BR19, BR8 |
| S7 | Target Layanan help (`operational-settings-section.tsx:62`) | "Z Safety Stock Toko dipakai Forecast FG; dihitung dari Sales mingguan toko pada bulan sebelum periode Forecast (M−1), hasilnya dibulatkan (ROUND) per toko. Safety Stock Toko dan Gudang masuk Forecast M1, lalu ke RM lewat resep BOM." | BR3, BR4, BR8 |
| S8 | Safety Stock Gudang help (new) | "Safety Stock Gudang = ROUND(Sales M−1 × persen ÷ 100). Ditambahkan ke Forecast M1 sebelum stok. Berlaku langsung, termasuk periode final." | BR1, BR4, BR6 |

### RM, Recipe BOM, and materials

| ID | Place | Title | Formula | Description | Owner |
|---|---|---|---|---|---|
| R1 | RM Safety Stock "?" (`rm/components/columns.tsx:225-229`, `recommendation-columns.tsx:174`); Recipe BOM header "Safety Stock" | Safety Stock | Safety Stock = Σ (Safety Stock FC FG × resep BOM) | Safety Stock FC dari Forecast FG periode M1; FG tanpa Safety Stock FC memberi 0. Safety Stock Toko dan Gudang masuk lewat Forecast M1, bukan di sini. Anggota grup anchor memakai % safety grup. | BR8, BR9 |
| R2 | RM Total Demand "?" (`rm/components/columns.tsx:256-259`) | Total Demand | Total Demand = Total Forecast + Safety Stock | Angka acuan kebutuhan total: total forecast ditambah Safety Stock. | BR8 |
| R3 | Net Stock "?" (`recommendation-columns.tsx:177`, `planning-columns.tsx:185-187`) | Net Stock | Net Stock = Stok fisik − Safety Stock | Stok yang tersedia setelah menyisihkan Safety Stock. Nilainya dapat negatif. | BR8 |
| R4 | Stok + Open PO "?" (`recommendation-columns.tsx:179`) | Stok + Open PO | Stok + Open PO = Net Stock + Total Open PO | Menggunakan stok setelah dikurangi Safety Stock, ditambah kuantitas Open PO yang masih terbuka. | BR8 |
| R5 | Rekomendasi "?" (`recommendation-columns.tsx:206`) | Rekomendasi | Rekomendasi = maks(0, Total Need + Safety Stock − Stok fisik − Total Open PO − Di QC) | Setara dengan maks(0, Total Need − (Net Stock + Total Open PO + Di QC)). Safety Stock diperhitungkan sekali; hasil positif berarti perlu beli. | BR8 |
| R6 | Materials "Total kebutuhan" (`material-summary.tsx:36`) | — | — | "Jumlah kebutuhan material seluruh produk selama horizon Forecast + Safety Stock (Safety Stock FC × BOM), dalam satuan material." | BR8 |
| R7 | `RM_ENGINE` column "Safety Stok (Avg {window}Bln)" (`rm/components/columns.tsx:307-311`) | unchanged | unchanged | Remove the sentence "Ditambah SS Outlet menjadi Total Safety Stock." The `RM_ENGINE` formula is outside this design: TBD <!-- verify --> | BR11 |

### Code differences

The current texts differ from the code here. The texts above replace them.

| Place | Current text | Code |
|---|---|---|
| `columns.tsx:316-318,324` | "Total Safety Stock = Safety Stock Forecast + Safety Stock Toko"; the cell shows FC + Toko | Total Demand adds FC Safety only (`forecast.mapper.utils.ts:162`). So Total Fc + the shown Safety Stock ≠ Total Demand |
| `columns.tsx:318` | "Safety Stock Forecast mengikuti model Forecast aktif dengan horizon {window} bulan" | MODEL does not use the window (`forecast.formula.utils.ts:32-36`; `forecast.run.shared.ts:180-188`) |
| `columns.tsx:212` | "% Safety = (SS Qty ÷ Forecast Bulan 1) × 100" | The denominator is the engine base M1, not the shown Forecast M1 (`forecast.formula.utils.ts:38-44`; `forecast.run.shared.ts:188`) |
| `forecast-sales-history.tsx:13` | "Sales History ({sales_history_months} bln)" | MODEL reads 14 months (`forecast.run.shared.ts:54,1039-1041`) |
| `forecast-periods-header.tsx:31`; `columns.tsx:200` | "Horizon Safety: {window} bulan" and the highlight, for every method | Only PERCENTAGE and Others use the window (`forecast.percentage.engine.ts:233-243`; `forecast.mutation.shared.ts:77-103`) |
| `material-summary.tsx:36`; `rm/components/columns.tsx:228,311` | Safety + SS Outlet = Total Safety Stock | Removed by D1 and D10 |

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` | `staleTime` | Decided |
|---|---|---|---|---|---|
| Forecast FG | paged (unchanged) | 25 | – | unchanged | existing (`use.forecast.ts:106`) |
| Forecast Others | paged (unchanged) | unchanged | – | unchanged | existing |

`sortBy=need_produce` keeps the paged mode. The server cuts the page after the order
([flow.md](flow.md#need-produce-sort)).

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
months that the filter shows. Column values: [api.md](api.md#report-columns). With AC1 data, print
shows SAFETY STOCK FC "200", SS TOKO (DI M1) "120", and SS GUDANG (DI M1) "160", as plain numbers.
RM, Recipe BOM, and materials reports show one "Safety Stock" column. MoM is not in the reports
(ASSUMPTION, README → Open questions).

## States

Standard loading, empty, error, and no-permission states (`docs/DESIGN.md`). Without
`forecast:settings` the field is disabled, like the other fields of the section (`canWrite`,
`operational-settings-section.tsx:22`).
