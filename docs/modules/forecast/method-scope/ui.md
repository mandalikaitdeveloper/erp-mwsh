> History note (S12b, 2026-12-18): this file uses terms of the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM). S12 removes those masters. Read each hit of these terms as history. Items replace them (`docs/modules/item/`).

# Forecast Method Scope UI

Status: implemented on the feature branch ([plan](../../../plans/2026-11-17-forecast-method-scope.md)).

Every screen keeps its floorplan. Forecast FG, Forecast Others, and Forecast RM stay list reports.
Forecast Settings stays a settings page with one form. The change hides elements by method; it adds no action
and no message channel. DS-O rule: hide what the user can never use.

## Screen flow

```mermaid
flowchart LR
  Admin["Forecast admin"] --> Settings["Forecast Settings"]
  Planner["Planner"] --> FG["Forecast FG"]
  Planner --> Others["Forecast Others"]
  Planner --> RM["Forecast RM: Master RM and Recommendation"]
  FG -->|Print or CSV| FGReport["Forecast FG report"]
  Others -->|Print or CSV| OthersReport["Forecast Others report"]
  RM -->|Print| RMReport["Forecast RM report"]
```

## Forecast Settings

The `Jendela Waktu` card shows its inputs by the selected method and FG Forecast state (BR7).
The form reads the state from its own fields, so the card changes at once when the admin changes them before Simpan.
A hidden input keeps its value in the form and in the PUT body (BR9).

| State | Riwayat Penjualan | Window Safety Stock | Target Layanan Safety Stock Outlet | Safety Stock Gudang |
| --- | --- | --- | --- | --- |
| Percentage | show | show | show | show |
| Model, FG Forecast active | hide | hide | hide | hide |
| Model, FG Forecast inactive | hide | show | hide | hide |

When all four inputs are hidden, the card is hidden too. The lead time card stays.
The help text of a shown input names only what it controls in that state:

- Window Safety Stock, Percentage: "Bulan rata-rata Safety Stock FC metode Percentage (Forecast M1–M{n} setelah stok)."
- Window Safety Stock, Model with FG Forecast inactive: "Bulan rata-rata pemakaian untuk Safety Stock RM dan Resep BOM saat FG Forecast nonaktif."
- Target Layanan and Safety Stock Gudang, Percentage: "Safety Stock Toko dan Gudang hanya ditambahkan ke Forecast M1 metode Percentage."

```wireframe
Pengaturan Forecast @primary | Simpan
Metode: Model @muted | FG Forecast: aktif
Lead time @card
[x] Gunakan lead time dalam formula safety stock
FG MODEL: SS = Z × MAE × √(lead_time_days / 30) @muted
```

```wireframe
Pengaturan Forecast @primary | Simpan
Metode: Model @muted | FG Forecast: nonaktif
Jendela Waktu @card
Window Safety Stock (bulan) | 4
Bulan rata-rata pemakaian untuk Safety Stock RM dan Resep BOM saat FG Forecast nonaktif. @muted
```

## Forecast FG

The M1 cell shows `+Toko` and `+Gudang` only when the row gets them (BR3). The value comes from the API.
When the configured method is Model, the report column options and the default report columns omit
`SS TOKO (DI M1)` and `SS GUDANG (DI M1)` (D3). In Percentage they stay as today.
The Model label follows BR1 and BR2 with the placement of [model-label UI](../model-label/ui.md).
When FG Forecast is inactive, the list shows only the minimal column set without the Forecast column.
The label then sits under Nama FG, as in the print (accepted at the fe security checkpoint, 2026-11-17).

```wireframe
Forecast FG @primary | Print PDF
Forecast @table
Model · Regresi linear @muted
Nov 2026 | Des 2026 | Jan 2027
1.000 | 2.930 | 2.930
```

## Forecast Others

The list hides the `%Safety` column and the `Safety Stock FC` column (BR5). The web no longer has the % Safety edit popover; the PATCH endpoint stays (D2).
The M1 cell shows no `+Toko` or `+Gudang` note. The Total Demand hint reads "Total Demand = Total Fc".
The report column options and the default report columns omit Safety Stock FC, %Safety, SS TOKO, and SS GUDANG (D4).

```wireframe
Forecast Others @primary | Print PDF
Kode FG @table | Nama FG | Forecast | Total Fc | Total Demand | Stok | Need Produce
OTH-001 | Others A | 500 | 500 | 500 | 120 | 380
```

## Forecast RM

Master RM and Recommendation show the Model label by BR1 and BR2. The Recommendation rule of
model-label A2 stays: only `RM_ENGINE` rows get it. No other RM element changes.

## Elements

| Screen | Element | Action | API | Permission | Acceptance |
| --- | --- | --- | --- | --- | --- |
| Forecast Settings | Jendela Waktu inputs by state | Read, edit | GET /forecast/settings, PUT /forecast/settings | `forecast:read` or `forecast:rm:read`; `forecast:settings` to save | AC12, AC13, AC14, AC15 |
| Forecast FG | M1 `+Toko` and `+Gudang` note | Read | GET /forecast | `forecast:read` | AC5, AC6, AC7 |
| Forecast FG | SS TOKO and SS GUDANG report options | Print, CSV | POST /forecast/report/print, POST /forecast/report/csv | `forecast:read` | AC5, AC6 |
| Forecast FG | Model label | Read, print | GET /forecast, POST /forecast/report/print | `forecast:read` | AC1, AC4 |
| Forecast Others | List without safety columns and notes | Read | GET /forecast?is_others=true | `forecast:read` | AC8, AC10 |
| Forecast Others | Report without safety options | Print, CSV | POST /forecast/others/report/print, POST /forecast/others/report/csv | `forecast:read` | AC10 |
| Master RM and Recommendation | Model label | Read, print | GET /forecast/rm, POST /forecast/rm/report/print | `forecast:rm:read` | AC2, AC3, AC4 |
| Recipe BOM | BOM safety line | Read | GET /forecast/recipe | `forecast:recipe:read` | AC9 |
| Master RM | Safety Stock with FG Forecast inactive | Read | GET /forecast/rm | `forecast:rm:read` | AC11 |

## Permission matrix

| Actor | Read Settings | Save Settings | Read FG and Others | Read RM | Read Recipe BOM |
| --- | --- | --- | --- | --- | --- |
| `forecast:settings` with `forecast:read` | allow | allow | allow | deny | deny |
| `forecast:read` only | allow | deny | allow | deny | deny |
| `forecast:rm:read` only | allow | deny | deny | allow | deny |
| `forecast:recipe:read` only | deny | deny | deny | deny | allow |
| No forecast key | deny | deny | deny | deny | deny |

The permission keys do not change. Current bypass rules still apply.
