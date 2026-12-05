# Forecast PERCENTAGE settings per Top 6 scope — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/settings/`. Route:
`apps/web/src/app/(application)/forecast/settings.tsx`. QA report (black box per AC):
`docs/qa/<YYYY-MM-DD>-forecast-percentage-settings.md`.

Status: planned. The change replaces the "Jendela Waktu" card of the global settings panel
(`components/operational-settings-section.tsx`). No new screen, dialog, or route.

## Screen flow

```mermaid
flowchart LR
  menu["Sidebar: Pengaturan Forecast"] --> settings["/forecast/settings — Pengaturan Global"]
  settings -->|"Metode = Percentage"| pct["Kartu Percentage: alur hitung + 3 kelompok"]
  settings -->|"Metode = Model, FG Forecast nonaktif"| win["Field Rata-rata Safety Stock (window)"]
  pct -->|"Simpan"| settings
  win -->|"Simpan"| settings
  settings -->|"lihat hasil"| fg["/forecast — Forecast FG (+Toko, +Gudang per bulan)"]
```

Entry: the forecast admin opens `/forecast/settings` from the sidebar. The forecast user sees the
result in `/forecast`.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/settings` (`app/(application)/forecast/settings.tsx`) | Global forecast settings, PERCENTAGE card | `forecast:read` or `forecast:rm:read` | save (`forecast:settings`) | planned (changed card) |
| `/forecast` (`app/(application)/forecast/index.tsx`) | Forecast FG table; month notes "+Toko", "+Gudang" | `forecast:read` | – | planned (values change, no layout change) |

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
| Calculation steps 1–4 | static copy: Forecast, + Safety Stock Toko, + Safety Stock Gudang, − Stok | – | `forecast:read` | AC14 |
| Riwayat penjualan | `sales_history_months` | edit → `PUT /api/app/forecast/settings` | `forecast:settings` | – |
| Rata-rata Safety Stock FC | `safety_window_months` | edit → `PUT /api/app/forecast/settings` | `forecast:settings` | – |
| Target layanan (Toko) | `outlet_service_level` | edit → `PUT /api/app/forecast/settings` | `forecast:settings` | AC16 |
| Column header ★ Top 6 / Lainnya | scope names; Top 6 uses the `highlight` token | – | `forecast:read` | AC14 |
| % Safety Gudang (per scope) | `warehouse_safety.top6.percentage`, `warehouse_safety.others.percentage` | edit → `PUT /api/app/forecast/settings` | `forecast:settings` | AC1, AC12 |
| Rata-rata Sales (per scope) | `warehouse_safety.<scope>.sales_window_months` | edit → `PUT /api/app/forecast/settings` | `forecast:settings` | AC1–AC3, AC12 |
| Bulan penerapan + month bar (per scope) | `warehouse_safety.<scope>.application_months`; bar marks M1..Mn of M1–M12 | edit → `PUT /api/app/forecast/settings` | `forecast:settings` | AC4–AC6, AC14 |
| Scope note | static copy: the Top 6 definition and the Lainnya rule | – | `forecast:read` | AC5, AC7 |
| Contoh hitung | computed in the browser from the Top 6 values of the form (no API) | – | `forecast:read` | AC14 |
| Live note | static copy | – | `forecast:read` | AC9 |

Visibility (keeps today's rule, `operational-settings-section.tsx:30-33`):

- Method PERCENTAGE: the steps, the three groups, the scope table, and the example show.
- Method MODEL with FG Forecast inactive: only "Rata-rata Safety Stock FC" shows, with the copy of
  the AVG_SALES use.
- Method MODEL with FG Forecast active: the card is hidden.
- A hidden field keeps its value in the form and in the PUT body (AC14).
- Without `forecast:settings`, every select is disabled and shows the stored value.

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
| Rata-rata Sales help | Jumlah bulan terakhir sebelum periode (M−1 ke belakang). |
| Bulan penerapan help | Safety Stock Toko + Gudang ditambahkan ke Forecast M1 sampai bulan ini. |
| Scope note | Top 6 = 6 forecast group dengan Sales tertinggi di M−1 periode yang dibuka. FG lain dan FG tanpa group masuk Lainnya. |
| Example | Contoh Top 6: rata-rata Sales {avg} × {p}% = Gudang {g}. Toko + Gudang ditambahkan ke M1–M{n}. ({avg} is a fixed sample of 1.000) |
| Live note | Perubahan langsung terlihat di semua periode, termasuk periode final. Data forecast tersimpan tidak berubah. |
| % option 0 | Nonaktif |
| Month options | 1 bulan … 12 bulan |

### Forecast FG `/forecast` — month cell

No layout change. The "+Toko" and "+Gudang" notes show only in months that received an addition
(README BR12). The comment in `forecast-month-cell.tsx` that says "M1 only" is stale and gets fixed.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Month cell notes | `monthly_data[].safety_addition`, `safety_stock_outlet`, `safety_stock_warehouse` | read → `GET /api/app/forecast` | `forecast:read` | AC4, AC15 |

## Permission matrix

| Action (permission) | Forecast admin | Forecast user | RM planner |
|---|---|---|---|
| read settings (`forecast:read` or `forecast:rm:read`) | allow | allow | allow |
| save scope settings (`forecast:settings`) | allow | deny | deny |
| read Forecast FG with additions (`forecast:read`) | allow | allow | deny |
| read Recipe BOM, Forecast RM (`forecast:recipe:read`, `forecast:rm:read`) | allow | deny | allow |

## List loading mode

N/A: no list screen changes.
