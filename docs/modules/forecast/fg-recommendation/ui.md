# FG Recommendation — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/fg-recommendation/`. Route: `apps/web/src/app/(application)/forecast/fg-recommendation.tsx`. QA report: `docs/qa/YYYY-MM-DD-fg-recommendation.md`.

## Screen flow

```mermaid
flowchart LR
  menu["Forecast menu"] -->|"Rekomendasi FG"| list["/forecast/fg-recommendation"]
  list -->|"Koreksi RM"| correction{{"Dialog Koreksi Rekomendasi"}}
  correction -->|"Simpan proposal"| list
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/fg-recommendation` | List Report of forecast-derived RM needs attributed to each eligible FG/RM pair | `forecast:fg-recommendation:read` | open correction dialog (server-resolved purchase-category correction permission) | implemented; visual browser check not run |

## Elements

### List Report `/forecast/fg-recommendation`

Floorplan: List Report. Keep the flat DataTable and group rows by FG with repeated FG identity, alternating group surface, and a strong group border. Keep FG and RM codes visible together on narrow screens; use labeled stacked cells or a horizontally scrollable table with sticky pair identity. Never separate RM from its FG attribution. Do not add category tabs.

```wireframe
Forecast menu → Rekomendasi FG
Cari FG atau RM [Kode atau nama]  Periode mulai [Bulan] [Tahun]
Horizon kebutuhan [4 bulan]  Horizon Open PO [3 bulan]  Reset
Material (n FG, n baris)                         [Kolom] [Ekspor ▾]
Pilih | FG | RM | M1…Mn | Kebutuhan FG | Total BOM RM* | FG lain* | Net Stock RM | Open PO RM | Rekomendasi Beli RM | Status WO | Aksi
       repeated code/name; FG group backgrounds and border
                                              < 1–20 dari N FG >
* Total BOM RM and FG contributors are shared RM context, repeated and not additive.
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Search | FG code/name, RM code/name | filter by contains search → `GET /api/app/forecast/fg-recommendation` | `forecast:fg-recommendation:read` | AC1, AC10 |
| Period and horizon controls | start period, need months, Open PO months | update URL and reload → same GET | `forecast:fg-recommendation:read` | AC7 |
| Pair table | FG identity, RM identity, monthly FG-attributed BOM need, FG total need; RM-wide shared BOM subtotal and contributors, RM stock, Open PO, recommendation, Work Order status and correction summary | page by FG group → same GET | `forecast:fg-recommendation:read` | AC1–AC6, AC13 |
| Row selection and export menu | stable pair or FG-placeholder identity; visible row values | export ALL filtered or SELECTED rows to CSV/PDF → `POST /api/app/forecast/fg-recommendation/report/csv`, `POST /api/app/forecast/fg-recommendation/report/print` | `forecast:fg-recommendation:read` | AC10–AC12 |
| Koreksi (RM action) | RM, period, shared correction proposal and version, Work Order state, category/scope context | open canonical Purchase Draft correction panel → `GET /api/app/purchase/po/candidates/{category}` and `PUT/DELETE /api/app/purchase/po/candidates/{category}/:rm_slug/correction` | server-resolved RM purchase-category correction permission and existing scope guards | AC8, AC9 |

The correction dialog reuses the canonical Purchase Draft correction panel and its candidate read/correction endpoints. Preserve the start period and RM scope. Do not submit a category supplied by this screen or create an FG/RM-specific correction record. Permission discovery is separate from FG Recommendation read access; hide the action when correction is not authorized.

## Permission matrix

| Action | Forecast reader only | Forecast reader + eligible purchase category correction permission |
|---|---|---|
| Read list and export (`forecast:fg-recommendation:read`) | allow | allow |
| Open/save/clear shared RM correction (`purchase:po:<category>:candidate-correction`) | deny | allow |

## List loading mode (FD04)

| Screen | Mode | Page size | Decided |
|---|---|---|---|
| FG Recommendation | paged by FG groups | 20 FG groups | approved discovery, 2026-12-03 |

## List state in the URL

| URL param | Control | Default |
|---|---|---|
| `search` | FG/RM code or name | empty |
| `start_month`, `start_year` | start period | current period per established Forecast behavior; no API default inferred here, contract lock must confirm actual resolver |
| `horizon` | need months | 4 |
| `po_months` | Open PO months | 3 |
| `page`, `take` | FG-group pagination | 1, 20 FG groups |

Changing search, period, horizon, or Open PO horizon clears selection and resets page to 1. Page navigation preserves filter state. URL serializes filters for sharing and reload.

## States

- First load: show `TableSkeleton` in the table region. Keep filters available.
- No eligible FG exists: show `Belum ada FG yang dapat ditampilkan.`
- Search has no match: show `FG atau RM tidak ditemukan. Ubah kata pencarian.`
- Eligible FG has no recipe: show a selectable `Belum ada resep` placeholder with FG identity and blank RM and amount cells.
- Forecast is absent for a period: show an explicit `Forecast belum tersedia` signal; never show it as zero. Shared RM subtotal shows known amount with `Total belum lengkap` when any eligible contributor is missing forecast.
- Known zero: show numeric zero. Missing data remains visibly distinct.
- Read error: show `Rekomendasi FG gagal dimuat.` and `Coba Lagi`.
- No read permission: route guard denies access; sidebar entry is hidden.
- Correction permission absent: omit row action. Category/scope denial or stale correction shows the canonical correction error; keep the pair list intact.
- During report generation, busy state stays on the chosen export action. During correction save, disable only dialog controls and show `Menyimpan...`.
- Shared RM recommendation and stock/planning columns are labeled as RM context. Pair contributions remain visually distinct. Shared totals are explicitly marked `Total bersama RM · bukan total baris`.
