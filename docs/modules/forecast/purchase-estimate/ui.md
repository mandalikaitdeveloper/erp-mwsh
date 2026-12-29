# Estimasi Pembelian — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/recommendation/purchase-estimate/` (new). Route:
`apps/web/src/app/(application)/forecast/purchase-estimate.tsx` (new). QA report (black box per AC):
`docs/qa/<YYYY-MM-DD>-ppic-purchase-estimate.md`.

Status of every item in this file: `implemented (docs/plans/2026-12-29-ppic-purchase-estimate.md)`. Rules and examples: [README](README.md). Endpoint:
[api.md](api.md). Fields and migrations: [data.md](data.md). Release step and take-down: [flow.md](flow.md).

## Screen design decisions

| ID | Decision | Choice | Alternatives | Rule or source |
|---|---|---|---|---|
| U1 | Task | PPIC prepares and prints the priced purchase estimate of one approved Recommendation unit and month for the budget sign-off. Manager SC reads it. A few times per month per unit | – | README Purpose |
| U2 | Floorplan | List report: title, filter row (Bulan, Unit), summary card, table with its toolbar. The page has no primary action: it is a read-only report | Object page per unit; a tab in the unit panel | DS-F01, DS-F02, DS-B01; user R1 Q1 (own page, not the unit panel) |
| U3 | Place | Own route `/forecast/purchase-estimate`. Sidebar item "Estimasi Pembelian" in the group PPIC, after "Discontinue" (`sidebar.config.ts:305-311`), before "Pengaturan Forecast" | A child of "Forecast RM" | README BR1; L237 (the answer names the place: route, menu, key) |
| U4 | Unit filter | One `Select` "Unit" with three option groups: "Rekomendasi RM" (FFO, FP Import, FP Local, Kertas Tester), "Prodev" (one option per Projection of the month), "Discontinue". The options come from `unit_options` of the read, so the page needs no Prodev key | A tab bar per unit kind; a second read for the options | README BR2; DS-O02 (more than 8 options possible: select); AB4 |
| U5 | Month filter | `MonthPicker` (`components/ui/form/month-picker.tsx`). Default: the current month. A change applies at once. No reset action: both filters always hold a value | A month range | README BR2, AC3; DS-G01 |
| U6 | Summary card | One `Card` above the table. Left: unit label, stage pill, label "Alur lama" (BR7). Middle: the total block (U7). Right: the three signature boxes in a compact form (name and time, no image) | Totals in the table footer only | README BR5, BR6; DS-F02 (the summary sits between filter row and table) |
| U7 | Total block | Title "Grand Total Estimasi", or "Subtotal Estimasi" when a row has no price, with "<n> WO dihitung, <m> WO tanpa harga tidak dihitung". One line per currency "Total <CUR>". Then "Setara IDR ≈ Rp…" or the warning text "Kurs <CUR, …> belum tersedia". Then one rate line per used rate. Last the estimate note (U13) | The old candidate texts ("kandidat") | README BR4, BR5; old print `candidates-print.ts:121-133`, `candidates.totals.ts:111-117` |
| U8 | Table columns | SKU (bold, first, cannot hide), Nama Item, Supplier Utama, Qty WO (with the unit name), Teralokasi, Sisa, Min. Order, Harga/Unit, Estimasi, Setara IDR (with the rate label under the value). The column "Status WO" of the old print goes: every row is APPROVED | Keep "Status WO" | README BR3, BR4; DS-G02, DS-G03 (numbers right) |
| U9 | Selection and row actions | None. The report covers the whole unit. "Cetak terpilih" of the old page goes, because the signatures belong to the whole unit | Row checkbox and "Print PDF (<n>)" | `print-signature.ts:8` (`PARTIAL_PRINT_NOTE`); README BR6 |
| U10 | Toolbar | `ListReportToolbar` (`components/ui/table/list-report-toolbar.tsx`): "Muat Ulang Estimasi", column settings, "CSV", "Print PDF". CSV and Print PDF are direct buttons. They are disabled with a `Tooltip` reason while the unit has no rows (BR9) | A "Unduh" menu | DS-B02; `frontend-design/references/list-and-table.md:57`; README BR8, BR9 |
| U11 | CSV | Built in the browser from the one read. Visible columns in display order, raw numbers (no thousands separator); a raw number loses the unit and the currency that the cell shows, so the CSV adds "Satuan" right after Qty WO and "Mata Uang" right after Harga/Unit when that column is visible (T25 finding); UTF-8 BOM, CRLF, every text cell through `escapeSpreadsheetFormula` (`packages/shared/src/lib/spreadsheet-formula.ts:15`). Rows only; the totals stay in the print. Download through `downloadTableReportCsv` (`apps/web/src/lib/utils/table-report.ts:9`). File name `estimasi-pembelian-<unit>-<yyyy>-<mm>.csv` | Server `POST …/report/csv` (table-reports contract) | README BR8, AC11, AB3 (logic test); one read already holds every row and every server-computed amount (S10). Coding guideline 3: one use stays in the feature folder |
| U12 | Print | Built in the browser from the same read. Layout of the old print (`candidates-print.ts:140-217`) with the columns of U8, DS-P01 grayscale, A4 landscape, repeating table header. The signature block comes from `printSignatureBoxes` (`print-signature.ts:107`). Open it through the print host as the Recommendation print does (`apps/web/src/lib/utils/print-host.ts`) | A server print projection | README BR6, BR7; DS-P01; `docs/modules/table-reports.md` → print popup rules (L057) |
| U13 | Estimate note | "Estimasi dari harga supplier utama di master supplier. Harga dan kurs PO dapat berbeda." on the page and the print. The old note names "Tambah ke PO" (`candidates.totals.ts:103`), which this job removes | Keep the old note | README BR4; Practice (a budget estimate states its price basis) |
| U14 | Money | The server computes every amount (row estimate, IDR value, totals). The browser only formats. The format helpers `formatCandidateAmount` and `formatCandidateUnitPrice` (`candidates.totals.ts:35-43`) move into the new feature with new names, because the candidates folder goes | Compute in the browser as the old page did | S10, FD09, FD08 |
| U15 | Touched screens | Sidebar; the Recommendation unit panel of a finished legacy unit (label "Alur lama", no old action, BR12); the history label of the new event (BR17). `/purchase/candidates` and its redirects go (BR14) | – | README BR12, BR14, BR17 |
| U16 | UI text | Indonesian, DS-W01–W04, title case for titles, columns, and buttons. Terms "Estimasi Pembelian" and "Alur lama" are user-approved (README C12) | – | `AGENTS.md` → Language; FU08 |

## Screen flow

Entry points: PPIC and Manager SC open the sidebar item "Estimasi Pembelian".

```mermaid
flowchart LR
  side(["Sidebar PPIC: Estimasi Pembelian"]) --> page["/forecast/purchase-estimate"]
  page -->|"Bulan, Unit"| page
  page -->|"CSV"| csv[["CSV file"]]
  page -->|"Print PDF"| print[["Print host: A4 landscape"]]
  rm["/forecast/rm unit panel"] -->|"tab Riwayat"| hist[["Event Dipindahkan dari alur lama"]]
  old["/purchase/candidates"] --> nf["Not-found page"]
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/purchase-estimate` (`app/(application)/forecast/purchase-estimate.tsx`) | Priced purchase estimate of one unit and month, CSV, print | `forecast:rm:purchase-estimate:read` | CSV, Print PDF (same key) | implemented |
| `/forecast/rm` unit panel, legacy branch (`recommendation-unit-panel.tsx:265-278`) | Read-only display of a finished legacy unit | unchanged (`forecast:rm:read`, `prodev:read`) | none (old actions removed) | implemented |
| `/purchase/candidates` and its three redirect routes | – | – | – | removed (BR14) |

## Elements

### Page `/forecast/purchase-estimate`

Floorplan: list report (U2).

```wireframe
Sidebar @sidebar | Estimasi Pembelian @primary
Bulan | Unit
Unit, Tahap, Alur lama | Grand Total Estimasi, Setara IDR, Kurs, Catatan | Dibuat, Diketahui, Disetujui
Muat Ulang @muted | Kolom @muted | CSV @muted | Print PDF @muted
Table @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Sidebar item "Estimasi Pembelian" | – | open → `/forecast/purchase-estimate` | `forecast:rm:purchase-estimate:read` (hidden without it) | AC1, AC2 |
| Route guard | – | `requirePermission(store, PERMISSIONS.forecastRm.purchaseEstimateRead)`; redirect as every guarded route | same | AC2 |
| Bulan | `month`, `year` from the URL | change → `GET /api/app/forecast/recommendation/unit/purchase-estimate?kind&key&month&year` | same | AC3 |
| Unit | `unit_options[].label`, the selected `unit` | change → same read | same | AC3, AC10 |
| Summary: unit | `label`, `stage`, `flow`, `legacy_finished` (label "Alur lama" when `flow` = `LEGACY`) | – | same | AC10, AC12 |
| Summary: totals | `totals.by_currency`, `totals.idr_total`, `totals.missing_rate_currencies`, `totals.rate_sources`, `totals.priced_count`, `totals.unpriced_count` | – | same | AC5, AC6, AC7, AC8 |
| Summary: signatures | `maker.signer_name`, `maker.signed_at`, `maker_stale`, `approver.signer_name`, `approver.signed_at` | – | same | AC9, AC10 |
| Reason text (BR9) | `rows_state`, `stage` | – | same | AC12 |
| Table row | `sku`, `name`, `supplier_name`, `quantity`, `unit_name`, `allocated_qty`, `remaining_qty`, `min_buy`, `unit_price`, `currency`, `estimate`, `idr_value`, `rate` | – | same | AC4, AC5, AC6 |
| Muat Ulang Estimasi | – | refetch the same read | same | – |
| CSV | the visible columns of the table rows | browser CSV (U11), no endpoint | same | AC11 |
| Print PDF | the visible columns, the totals, the note, the signatures | browser print (U12), no endpoint | same | AC9, AC10 |

### Recommendation unit panel, finished legacy unit (touched)

Floorplan: unchanged (panel of `/forecast/rm`, the Prodev tab, `/forecast/discontinue`).

```wireframe
Unit label | Alur lama @muted
Sign-off view (read only)
Table @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Label "Alur lama" | `flow` = `LEGACY` and `legacy_finished` = true of `GET unit` | – | unchanged | AC10 |
| Sign-off view | `GET /forecast/rm/sign-off`, `GET /prodev/projections/:id/sign-off`, `GET /forecast/discontinue/sign-off` (kept) | none: sign, revoke, approver sign, approve, and correction controls go | unchanged | – |
| Tab "Riwayat" row | `event` = `LEGACY_MOVED` → "Dipindahkan dari alur lama", `occurred_at`, `actor_name` | `GET /api/app/forecast/recommendation/unit/history` (unchanged route) | unchanged | AC17 |

### Sidebar group Purchase (touched)

| Element | Change | AC |
|---|---|---|
| Item "Kandidat WO Lama" (`sidebar.config.ts:375-381`) | removed with `LEGACY_CANDIDATE_KEYS` | AC20 |

## Permission matrix

Roles from README → Actors. "Other" is a role without the new key, for example Gudang. A system position passes
every check; it is not listed.

| Action (permission) | PPIC | Manager SC | Purchase | Other |
|---|---|---|---|---|
| See the sidebar item and open the page (`forecast:rm:purchase-estimate:read`) | allow | allow | deny | deny |
| Read prices and totals of any unit (`forecast:rm:purchase-estimate:read`) | allow | allow | deny | deny |
| CSV (`forecast:rm:purchase-estimate:read`) | allow | allow | deny | deny |
| Print PDF (`forecast:rm:purchase-estimate:read`) | allow | allow | deny | deny |
| Open `/purchase/candidates` (removed) | deny | deny | deny | deny |

PPIC and Manager SC get the key from the grant migration and the release runbook (README BR10, [api.md](api.md#keys)).
Purchase gets it only when an administrator adds it in the RBAC editor.

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` | `staleTime` | Decided |
|---|---|---|---|---|---|
| `/forecast/purchase-estimate` | all rows of the unit and month in one read, no paging | – | – | 30 s | user 2026-12-29 (R4) |

The table renders every row. A unit holds the WOs of one planning group, Projection, or Discontinue month, so the
row count is bounded by the items of that unit. The table does not sort or filter in the browser (FU06); the server
orders by `sku`, then `work_order_id`.

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `month` | Bulan | current month (WIB) |
| `year` | Bulan | current year (WIB) |
| `kind` | Unit | `RM_GROUP` |
| `key` | Unit | `FFO` |

An invalid value falls back to the default through the lenient search helper of `@/lib/list-search`. A Projection id
that the server answers with 404 shows the state "Projection tidak ditemukan" (below).

## States

| State | Region | Text and channel |
|---|---|---|
| Loading | summary card and table | `Skeleton` in the card, `TableSkeleton` in the table (DS-M04) |
| Load failed | page body | `Alert` destructive "Estimasi Pembelian tidak dapat dimuat." with "Coba Lagi" |
| Approval not active (503 `RECOMMENDATION_NOT_RELEASED`) | page body | `Alert` with the existing text of `recommendation.errors.ts` |
| Projection not found (404) | page body | `Alert` "Projection tidak ditemukan. Pilih unit lain." |
| Unit not approved (BR9) | summary card and table | stage pill plus "Unit belum disetujui Manager SC" in the card; the table empty text says the same; CSV and Print PDF disabled with that reason |
| Unfinished legacy unit (`rows_state` `LEGACY_OPEN`; none exists after the move) | summary card and table | "Unit alur lama belum selesai" in the card and as the table empty text; CSV and Print PDF disabled with that reason (T26 finding) |
| Approved unit without rows | table | "Tidak ada WO yang disetujui pada unit ini" |
| Row without a price (BR4) | row | "Belum ada harga" in Harga/Unit; "-" in Estimasi and Setara IDR |
| Foreign row without a rate | row | Setara IDR "-" with "Kurs <CUR> belum tersedia" under it |
| Stale live rate | rate line | "kurs live <tanggal> (stale)" (`RATE_STALE_MS`, `apps/api/src/lib/exchange-rate.ts:16`) |
| Stale level-1 signature | signature box | `STALE_NOTE` of `print-signature.ts:15` |
| No permission | route | the standard guard redirect of `requirePermission` (FS01, FQ04) |

There is no write, so DS-M07 does not apply.

## Print layout

| Part | Content |
|---|---|
| Page | A4 landscape, grayscale (DS-P01), 24 px margin, repeating table header |
| Header | Title "Estimasi Pembelian", the unit label with its month, once (`label` of the read, "FFO Januari 2027"), the stage, "Alur lama" when it applies, the print time, and the account that prints |
| Table | The visible columns of U8 in the same order, one row per WO, numbering column "#" first |
| Footer row | The total block of U7: title, counts, one line per currency, Setara IDR or the missing-rate text, the rate lines, the estimate note (U13) |
| Signatures | Three boxes in one row. New flow: `printSignatureBoxes(signerBox(maker view), approver)` (`print-signature.ts:87-111`): "Dibuat Oleh" = level 1, "Diketahui Oleh" = level 2, "Disetujui Oleh" = "( Direktur / CSCO )". Finished legacy unit (BR7): "Dibuat Oleh" empty with "( PPIC )", "Diketahui Oleh" empty with "( Manager SC )", "Disetujui Oleh" = "( Direktur / CSCO )" |
| Escape | Every value through `escapeHtml` (`print-signature.ts:25`), FS03 |

The captions "( PPIC )" and "( Manager SC )" are new constants beside `DIRECTOR_CAPTION` (`print-signature.ts:13`).
