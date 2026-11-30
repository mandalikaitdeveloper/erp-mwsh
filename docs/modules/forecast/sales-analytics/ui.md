# Sales Analytics — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/sales-analytics/`.
Route: `apps/web/src/app/(application)/forecast/sales-analytics.tsx`. QA report (black box per
AC): `docs/qa/<YYYY-MM-DD>-forecast-sales-analytics.md`. Endpoints: [api.md](api.md). Rules:
[README.md](README.md).

> **Update 2026-11-30 ([item ui-revisions](../../item/ui-revisions/ui.md)):** the shared table toolbar shows "CSV" and "Print PDF" as direct buttons for the filtered rows; "CSV Terpilih" sits in the "Aksi" menu with selected rows. The report logic is unchanged.

## Screen flow

```mermaid
flowchart LR
  menu["Sidebar: PPIC → Forecast FG → Sales Analytics (forecast:read)"] --> list["/forecast/sales-analytics (tab Semua FG)"]
  list -->|"tab Hampers"| hampers["/forecast/sales-analytics?tab=hampers"]
  hampers -->|"tab Semua FG"| list
  list -->|"Export / Print / CSV Terpilih"| file[["CSV download or print window"]]
  hampers -->|"Export / Print / CSV Terpilih"| file
```

Entry point: the planner opens the sidebar item "Sales Analytics" in PPIC → Forecast FG, after
"Forecast Others" (`apps/web/src/components/layout/sidebar.config.ts:155-178`; ASSUMPTION in README). Status: implemented.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/sales-analytics` (`app/(application)/forecast/sales-analytics.tsx`) | List report of FG issuance per month with MoM; tabs "Semua FG" and "Hampers" | `forecast:read` (route guard) | CSV, print, selected CSV (`forecast:read`) | implemented |

## Elements

### List `/forecast/sales-analytics`

Floorplan: list report (DS-F01, DS-F02). No primary action: the screen is read-only. The tab
is a category tab row (`docs/DESIGN.md` → List header with category and status tabs).

```wireframe
Sidebar @sidebar | Sales Analytics @primary
"Qty pengeluaran FG per bulan dan pertumbuhan month-over-month." @muted
Kategori [ Semua FG @primary | Hampers ]
Cari nama/kode | Dari Bulan | Sampai Bulan | Channel (multi) | Reset filter
TOTAL ALL MoM FG: Card Mei 2026 "12.400 qty ▲ Naik 400 qty (+3,3%)" | Card Jun 2026 | ... (one per month)
Toolbar: "128 FG" | "3 dipilih" | ... | Kolom | Ekspor ▾ (Export hasil filter, Print hasil filter; Baris Terpilih: CSV Terpilih)
Table @table: [ ] | Produk (kode, nama, kategori, ukuran) | Mei 26 (qty, MoM) | ... | Total Qty
Footer @table: TOTAL ALL FG | per month total + MoM | grand total
< 1 2 3 > · 25 per halaman @muted
```

Order: title, tabs, filter row, total cards, table toolbar, table (DS-F02: the cards sit below
the filter row that controls them). The table toolbar holds the result count on the left, the
selection count, and column settings and the "Ekspor" popover on the right (DS-B02). The popover
holds the filtered scope and, while rows are selected, the "Baris Terpilih" group with "CSV
Terpilih" (`apps/web/src/components/ui/table/list-report-toolbar.tsx` → `selectedReports`). The labels "Export hasil filter" and "Print hasil filter" name the filtered
scope; "CSV Terpilih" names the selected scope.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tab Semua FG / Hampers | – | switch `tab` → `GET /api/app/forecast/sales-analytics` and `GET .../summary` | `forecast:read` | AC2, AC3 |
| Total cards (one per month, below the filter row) | `summary[].year`, `month`, `quantity`, `previous_quantity`, `difference`, `percentage`, `trend` | read `GET /api/app/forecast/sales-analytics/summary?tab&start_*&end_*&channel_codes` | `forecast:read` | AC11 |
| Search | – | filter → list `?search` (summary does not refetch) | `forecast:read` | AC11 |
| Dari Bulan, Sampai Bulan (`MonthPicker`) | default window from the server `periods` | filter → list and summary `start_year`, `start_month`, `end_year`, `end_month` | `forecast:read` | AC4–AC6 |
| Channel (`MultiSelect`) | `channels[].code`, `name`, `is_active` (inactive marked "nonaktif") | options ← `GET /api/app/forecast/sales-analytics/channels`; filter → list and summary `channel_codes` | `forecast:read` | AC7, AC8 |
| Table row | `items[].fg_slug` (key), `fg_code`, `fg_name`, `category_name`, `fg_size`, `unit_name` | – | `forecast:read` | AC1, AC2 |
| Month cell (one column per `periods[]`) | `months[].quantity`, `months[].percentage` ("—" when null), `months[].trend` (color) | – | `forecast:read` | AC9, AC10 |
| Total Qty column | `total_quantity` | sort → `?sort_by=total_quantity` | `forecast:read` | AC12, AC13 |
| Produk header | – | sort → `?sort_by=fg_name` or `fg_code` | `forecast:read` | AC13 |
| Footer row | summary per month and Σ `summary[].quantity` | – (from the summary query) | `forecast:read` | AC11, AC15 |
| Toolbar result count, pagination | `total`, `page`, `take` | → list `?page&take` | `forecast:read` | AC15 |
| Export hasil filter, Print hasil filter (table toolbar, right) | – | `POST /api/app/forecast/sales-analytics/report/csv` and `POST .../report/print`, scope `ALL` | `forecast:read` | AC16, AC18 |
| Row checkbox + selection count; CSV Terpilih in the Ekspor popover group "Baris Terpilih" | selected count | `POST /api/app/forecast/sales-analytics/report/csv`, scope `SELECTED` with `selected_ids` = `fg_slug` | `forecast:read` | AC16 |

Row label: `fg_name` + `category_name` + size. Size shows `fg_size` + `unit_name`. A null
`category_name` is left out; a null `fg_size` shows "—"; a null `unit_name` shows the size only. The frontend computes no quantity or MoM, and no total except the footer grand total: Σ of the
server `summary[].quantity` values, display only (frontend security finding 1). It formats only (BR7, BR8).

## Permission matrix

| Action (permission) | Planner (`forecast:read`) | Other roles |
|---|---|---|
| Open screen, list, summary, channel options (`forecast:read`) | allow | deny |
| CSV, print, selected CSV (`forecast:read`) | allow | deny |

The sidebar item and the route guard need `forecast:read`. The backend `requirePerm` is the
authority (BR13).

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` | `staleTime` | Decided |
|---|---|---|---|---|---|
| Sales Analytics list | paged | 25 (options 10, 25, 50, 100) | – | 30 s | 2026-11-16, user (Q7) |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `tab` | category tabs (`all` → absent, `hampers`) | absent (`all`) |
| `search` | search input (debounced) | empty |
| `start_year`, `start_month`, `end_year`, `end_month` | month pickers | absent (server default window, BR4) |
| `channel_codes` | channel multi-select, comma-separated | absent (all channels) |
| `sort_by`, `sort_order` | sortable headers | absent (`total_quantity`, `desc`) |
| `page`, `take` | pagination | 1, 25 |

A change of `tab`, period, channels, or search resets `page` to 1 and clears the row
selection (`docs/modules/table-reports.md`). The reset action shows only while a filter is
active (DS-G01).

## Forms

None. The screen is read-only.

## States

| State | Text |
|---|---|
| Loading | `TableSkeleton`; cards show skeletons |
| Empty, no FG in the tab | Headline "Belum ada FG di kategori ini"; description "FG muncul di sini setelah tercatat di Master FG."; no action |
| Empty, search or filter | Headline "Tidak ada FG yang cocok"; description "Ubah pencarian atau filter periode dan channel."; action "Reset filter" |
| No period (should not happen) | "Tidak ada periode untuk ditampilkan." |
| Load failed (list or summary) | "Data Sales Analytics gagal dimuat. Silakan muat ulang." with a retry button; the other part stays visible |
| No permission | standard 403 page (route guard) |

Each empty case has its own text (DS-G06) and a headline that names the object (DS-W05). MoM "—" with the hint "MoM — (basis 0)" in the cell
(BR7).
