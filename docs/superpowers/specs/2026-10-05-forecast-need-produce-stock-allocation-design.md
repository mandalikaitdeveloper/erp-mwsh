# Forecast FG Need Produce and Remaining-Stock Allocation

Design approved by user in brainstorming (Q2 = legacy exact, Q3 = general formula
for every FG mode, stock source = latest snapshot, Others included, Q6 = Others
safety reserve excluded from Need Produce).
Branch: `feature/forecast-percentages` (current workspace; preserve unrelated
pending seed, Growth UI and parameter-column work).
Reference implementation: legacy `erp-v0.1.1`
`api/src/module/application/forecast/forecast.service.ts`
(`applyOpeningStockToForecastBatch`, `calculateStockSurplus`,
`loadOpeningFinishedGoodsStock`) and `app/.../forecast/table/column.tsx`
(`need_produce` column).

## Problem

Need Produce and monthly Forecast do not follow the agreed legacy rule.
PERCENTAGE allocates opening stock purely chronologically and shows `0` without
the remaining stock. MODEL and Others never allocate stock to M2..Mn. The UI
does not show remaining stock or how long it lasts. Opening stock only reads the
exact M1 snapshot, so a missing M1 row counts as zero.

## The general formula (single source of truth)

Inputs per FG: gross demand per period M1..Mn (`gross[]`) and opening stock.

```
gross       = gross[].map(v => max(0, v))
stock       = max(0, openingStock)
needProduce = max(0, gross[0] − stock)
remaining   = stock
for i in 0..n−1:
    allocated = min(remaining, gross[i])
    final[i]  = gross[i] − allocated
    remaining = remaining − allocated
surplus     = needProduce > 0 ? 0 : stock − gross[0]
coveredUntil: start r = stock; walk M1..Mn on gross; while r ≥ gross[i]:
              r −= gross[i]; coveredUntil = period i; stop at first shortfall
```

Superseding user correction, 2026-10-06 21:08–21:09: opening stock is consumed
once, chronologically, matching the current Legacy checkout. The earlier
instruction to restart from M1 after deducting its demand was incorrect.
FG reads/runs and BOM share one allocation helper; BOM retains its own rounding.

Acceptance examples (all must be unit tests):

| Stock | Gross M1..Mn | Need | Surplus | Covered until | Final M1..Mn |
| --- | --- | --- | --- | --- | --- |
| 1500 | 500, 300, 200, 500 | 0 | 1000 | M4 | 0, 0, 0, 0 |
| 300 | 500, 300, 200, 500 | 200 | 0 | — | 200, 300, 200, 500 |
| 10336 | 7522.56, 7447.33 | 0 | 2813.44 | M1 | 0, 4633.89 |
| 2000 | 1000, 1400, 1200 | 0 | 1000 | M1 | 0, 400, 1200 |
| 0 | 100, 100 | 100 | 0 | — | 100, 100 |
| 8649 | 7203, 7419 | 0 | 1446 | M1 | 0, 5973 |
| 2500 | 500, 200, 300, 500, 1500 | 0 | 2000 | M4 | 0, 0, 0, 0, 500 |

## Gross source per mode

| Mode | Gross = persisted `forecasts.final_forecast` meaning |
| --- | --- |
| PERCENTAGE | Growth × EDAR demand before stock (today's `base_forecast`). |
| MODEL | Unchanged MODEL result: `base × (1 + effective ratio)`, manual Final edits and ratios included. |
| Others | Manually entered forecast. |

Persisted `forecasts.final_forecast` becomes gross for every mode. The
PERCENTAGE engine stops persisting net values. No migration, column or index
change. Operational (allocated) values are projected, never stored, exactly as
the legacy read path did.

## Opening stock

One internal loader returns, per FG, the sum over locations of the latest
`fg_stocks` row with `period_month ≤ M1` (`DISTINCT ON (fg_id, location_id)
ORDER BY period_month DESC`). Parameterized `Prisma.sql`; served by the existing
`fg_stock_period_unique (fg_id, location_id, period_month)` index. It replaces
every exact-M1 stock read in forecast list/detail, run (MODEL and PERCENTAGE)
and mutations (manual edit, ratio edits, Others entry). The Stok column changes
accordingly.

## Backend flow

- Pure helper `internal/forecast.stock-allocation.utils.ts`:
  `allocateStock(gross, openingStock, periods) → { final, needProduce, surplus,
  coveredUntil }`. No Prisma. Unit-tested with the examples above.
- Read (`buildForecastResponse`, list and detail, all modes incl. Others): gross
  series from persisted `final_forecast` (preview gross when no row exists, as
  today), stock from the new loader, then the helper. Response:
  - monthly `gross_forecast` = gross; monthly `final_forecast` = allocated.
  - top-level `need_produce` = projected Need Produce (not the stale stored one).
  - `total_forecast` / `total_demand` use allocated values (legacy).
  - new `stock_surplus` and `stock_covered_until`.
- Run: PERCENTAGE engine replaces `allocateOpeningStock` with the helper,
  persists gross `final_forecast`, `need_produce = needProduce` on M1 (0 on
  other months) and computes safety from the allocated series (legacy safety
  source). MODEL keeps `resolveFinalForecast`; only `need_produce` comes from the
  helper (equal to today's value apart from the new stock source).
- Mutations (MODEL manual final/ratio edits, safety ratio, Others entry):
  persist gross as today; recompute M1 `need_produce` via the helper over the
  FG's writable series. Others no longer adds the safety reserve to Need Produce
  (safety reserve stays stored and displayed). This supersedes the Others spec
  rule `need_produce = max(0, final + safety_reserve − stock)`.
- Stored `need_produce` keeps `sortBy=need_produce` working; the displayed value
  is always the projected one.
- CSV: per-month rows gain `GROSS_FORECAST`; `FINAL_FORECAST` = allocated;
  `NEED_PRODUCE` = projected; new `KETERANGAN_PRODUKSI` =
  `PERLU PRODUKSI` or `STOK CUKUP - SISA <n>` + ` (s/d <Bln>'<YY>)` when covered.

## Shared contract (`@erp/shared` `forecast.schema.ts`)

Extend existing response schemas only (no new DTO pair):

| Field | Schema |
| --- | --- |
| `monthly_data[].gross_forecast` | `z.number().finite().nonnegative().nullable()` |
| `stock_surplus` | `z.number().finite().nonnegative()` |
| `stock_covered_until` | `z.object({ month: int 1–12, year: int }).nullable()` |

Strict numbers, no coercion. Existing fixtures gain the fields.

## Frontend

- Need Prod. column (regular FG and Others): `need_produce > 0` → orange number;
  otherwise green `✓ <stock_surplus>` plus `s/d <Bln> <YYYY>` when
  `stock_covered_until` is set. Header label `Produce <M1>`; tooltip formula
  `Produce = Maks(0, Forecast M1 sebelum stok − Stock SO)` and the legacy
  description text.
- Month cells keep showing `final_forecast` (now allocated); the existing month
  tooltip shows gross as "Forecast sebelum stok".
- Print (FG and Others) and the KPI "Total Selisih M1" use `need_produce` and
  the surplus label; remove `need-produce.ts` difference logic and Others'
  inline `final − stock`.
- No local wire mirror; data from the updated shared DTO only.

## Out of scope

Forecast RM and Recommendation (will reuse the same helper later), RM print,
permissions, routes, schema migration, forecast engine growth/EDAR math, MODEL
statistical models, seeder.

## Rollout

Existing PERCENTAGE rows store net `final_forecast`. Read projection uses
`base_forecast` as the canonical Percentage gross source for both historical
and new rows, including FINALIZED. No historical rewrite or mandatory rerun is
needed for correct projection. Future runs persist gross in both fields.
MODEL preserves persisted final/manual overrides; Others retains manual gross.
FINALIZED rows are never rewritten.

## Approved review follow-up — 2026-10-05

General print follows active/inactive settings. Active reports show actual
models/status per period, gross before stock, allocated final, and production
summary; Percentage rows include EDAR/Acuan/Safety parameters. Inactive reports
show sales history and MAPE. Periods are collected from all rows, sorted, and
split into sections of at most six periods, with repeated FG identity. Output
uses neutral grayscale, A4 landscape, repeating headers and signature blocks.

Forecast CSV is a report-only export with no import counterpart. All columns
are display-only: FG_SLUG, FG_CODE, FG_NAME, MONTH, YEAR, BASE_FORECAST,
GROSS_FORECAST, FINAL_FORECAST, MODEL_USED, STATUS, NEED_PRODUCE,
KETERANGAN_PRODUKSI, CURRENT_STOCK, RECOMMENDATION_QUANTITY. Numeric columns
remain raw, model/status remain enum tokens. UTF-8 BOM, CRLF and RFC 4180
escaping are retained. The 50,000-row cap counts FG × horizon before rendering.

## Edge cases

Zero/negative stock, zero gross months, gross exactly equal to stock, stock
covering the whole horizon (covered until Mn), horizon 1, missing forecast rows
(preview gross), FINALIZED periods inside the window (projected only), Others
without safety percentage, stock snapshot only in earlier months, multiple
locations, and decimal gross values.

## Testing

- Shared: new fields required/nullable, reject strings, NaN/Infinity, negatives,
  month outside 1–12 (RED first).
- Helper: all acceptance examples plus edge cases (RED first).
- Stock loader: integration with snapshots before M1, per-location latest, none.
- Service integration: run (MODEL + PERCENTAGE) persists gross and M1 need;
  list/detail project allocation, surplus and covered-until and parse through
  `ResponseForecastSchema`; Others need excludes safety reserve; mutation keeps
  need consistent; CSV columns and labels.
- Frontend: update strict fixtures; existing column/list tests updated for the
  new Need Prod. rendering logic. Presentation checked visually; browser
  verification follows the user's standing preference (skipped unless asked).
- Gates: shared/API/web `gate`, API/web builds, test-seed restore after DB tests.

## SOP Compliance — Backend

| Rule | Applies? | Satisfaction |
| --- | --- | --- |
| Schema in `@erp/shared` only (R005/CS1) | Yes | Extend `ResponseForecastSchema`; BE re-export unchanged. |
| Schema 4-pair + Iron Law (R005) | Yes | Existing pairs kept; fields added to Response only. |
| Mutation logActivity (R002) | Existing | No new handler; existing logged handlers unchanged. |
| ≥2 mutations → $transaction (R003) | Yes | Run and mutation recompute stay inside existing transactions. |
| Single mutation try/catch (R007) | Existing | Existing mapping kept. |
| ApiResponse (R004) | Existing | Controllers unchanged. |
| Route default export (R006) | Existing | Routes unchanged. |
| DB isolation (D1) | Yes | Loader in `internal/*.shared.ts` via passed db; helper is pure. |
| Layers/naming/cycles (L1-L3, N1/N2, B1, C1-C2, S1) | Yes | `*.utils.ts` pure helper, `*.shared.ts` loader inside forecast module. |
| Index design | Yes | Covered by existing unique `(fg_id, location_id, period_month)`; no new filter column. |
| Raw SQL safety | Yes | `Prisma.sql` + `Prisma.join`, typed row type. |
| HTTP status | Existing | Unchanged. |
| Type safety (R001) | Yes | Prisma payload types and shared DTO; no casts. |
| No z.coerce (R009/F007) | Yes | Strict numbers in new fields. |
| Testing | Yes | Helper unit, loader + service integration, shared contract. |
| Import pipeline | N/A | No import. |
| Export CSV | Yes | Existing CSV gains columns; no import counterpart to round-trip. |

## SOP Compliance — Frontend

| Rule | Applies? | Satisfaction |
| --- | --- | --- |
| Type safety (F001) | Yes | Shared `ResponseForecastDTO`, no casts. |
| Return type (F006) | Yes | Typed label helper return. |
| Mutation-hook naming (F002) | N/A | No new mutation. |
| Component ≤400 lines (F003) | Yes | Need Prod. cell extracted to a small component file. |
| useMutation generic (F004) | N/A | No new mutation. |
| No schema mirror (F005) | Yes | Fields come from `@erp/shared`. |
| No z.coerce (F007) | Yes | Display only. |
| Cross-feature service (FS1) | N/A | No service import change. |
| Layer direction (FL1-FL3) | Yes | Components consume DTO; no upward import. |
| Leaf-prefix naming (FN1) | Yes | Files stay in `features/forecast/components/`. |

## Acceptance

- Stock 1500, gross [500,300,200,500] shows Need Prod. `✓ 1.000 s/d Apr` and
  month cells `0, 0, 0, 0` in MODEL, PERCENTAGE and Others.
- Need > 0 shows the number and M1 = Need Produce, M2..Mn = gross.
- Stock uses the latest snapshot ≤ M1 per location.
- Others Need Produce excludes the safety reserve.
- Persisted `final_forecast` is gross; FINALIZED rows untouched.
- CSV and print match the table; strict responses parse.
