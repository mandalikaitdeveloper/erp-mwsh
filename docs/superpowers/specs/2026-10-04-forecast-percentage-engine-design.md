# Forecast PERCENTAGE Engine for Finish Goods

**Date:** 2026-10-04
**Branch:** `feature/forecast-percentages` (base `main`)
**Status:** v6 — all open items answered by the owner (2026-10-04). Awaiting plan; no implementation until the plan is approved.

## 1. Purpose

Forecast Settings already stores everything a percentage-based forecast needs:
FG groups, member roles, `%EDAR`, monthly growth (`ForecastPercentage`) and the
`forecast_method` switch. The FG runner ignores all of it and always uses the
statistical models. This spec defines the calculation that makes
`forecast_method = PERCENTAGE` real.

The rule comes from the legacy ERP (`erp/api/.../forecast.service.ts`,
`computeForecastBatch`). It is re-expressed in terms of FG Group roles, so the
engine never looks at FG category, type or name.

## 2. Scope

### In scope

- A pure calculation engine and a `PERCENTAGE` branch in the FG run.
- Forecast and safety-stock rows written for PERCENTAGE runs.
- Rejecting manual ratio edits on PERCENTAGE rows.
- `EDAR_TOTAL_NOT_100` diagnostic computed per role over eligible members.
- Seed scale fix and a one-off repair of the dev database.
- Adding `PERCENTAGE` to `ForecastModel` and keeping it out of run requests.

### Out of scope

- ACUAN calculation and EDAR-versus-ACUAN comparison.
- RM forecast. RM runs never read `forecast_method` and are unchanged (D12).
- Others (`is_others`) forecast. It stays manual.
- Hampers mirroring from the legacy engine. `mirror_source_fg_slug` stays
  stored and editable but does not affect any number here.
- Auto-rebalancing EDAR when an FG changes status (legacy `balanceEdar`).
- Which FG statuses are forecast-eligible. This spec uses the existing
  `FORECAST_ELIGIBLE_FG_STATUSES` constant (`ACTIVE`, `FAVOURITE`).

## 3. Locked decisions

| # | Decision |
|---|---|
| D1 | Role is the only input that selects a formula. Category, type, size and name are not read by the engine. |
| D2 | Main Bottles of a group are summed, grown by the monthly growth, then split by `%EDAR`. |
| D3 | Vials use the same rule with their own pool (sum of Vial sales), independent of Main Bottles. |
| D4 | Atomizer final equals the grown Main Bottle pool, before the `%EDAR` split (reading "A"). |
| D5 | A missing growth record is different from `0`. `0` is flat growth. |
| D6 | PERCENTAGE adds no safety uplift to `final_forecast`. Safety stock is stored separately. |
| D7 | Manual ratio edits are rejected on PERCENTAGE rows. Correct via growth or EDAR, then re-run. |
| D8 | `ForecastModel` gains `PERCENTAGE`; PERCENTAGE rows store it in `model_used`. |
| D9 | A single-FG run computes the whole group and writes every eligible member. |
| D10 | `%EDAR` is used as stored. It is never normalised by the engine. |
| D11 | PERCENTAGE can only be selected and run while `fg_forecast_active = true`. |
| D12 | PERCENTAGE is FG-only. RM forecast never reads `forecast_method`. |
| D13 | `base_forecast` is the gross demand after the `%EDAR` split (`pool × EDAR`). It is never reduced by stock. In the legacy database this value lives in column `net_forecast` (API name `gross_forecast`); flam has no such column, so it is stored in `base_forecast`. |
| D16 | `final_forecast` is the net requirement: gross demand minus FG stock, allocated month by month. Stock is consumed in chronological order and the remainder carries into the next month (legacy `applyOpeningStockToForecastBatch`). |
| D17 | The growth chain stays gross. Stock allocation is applied afterwards and never feeds back into a pool. |
| D18 | `trend` is computed on gross demand, before stock allocation: `gross_i` against `gross_(i-1)`, and `gross_0` against `avg_f` (legacy `trend(final_forecast, input)` inside `computeForecastBatch`). |
| D19 | Stock allocation runs over the whole computed horizon, in month order, including months that are `FINALIZED` (legacy arithmetic). The flam write guard still skips `FINALIZED` rows, so they consume stock but are not rewritten. |
| D14 | PERCENTAGE computes no MAE, no MAPE and no model selection. Those columns stay empty. |
| D15 | MODEL-mode and RM-forecast behaviour is unchanged. The change is purely additive behind the method switch. |

## 4. Formula

Notation: `N = sales_history_months`, `W = safety_window_months`,
`g_i = growth(month i) / 100`, `M1` = first forecast month, anchor = `M1 - 1`,
`i = 0` is `M1`, `S_f` = opening stock of FG `f`.

**Step 1 — gross demand (chains on gross, D17):**

```
avg_f        = (Σ issuance of FG f over the N months ending at the anchor) / N
pool_MB(-1)  = Σ avg_f over eligible MAIN_BOTTLE members of the group
pool_V(-1)   = Σ avg_f over eligible VIAL members of the group
pool_X(i)    = pool_X(i-1) × (1 + g_i)                    // compounding

MAIN_BOTTLE  gross_i = pool_MB(i) × EDAR_f / 100
VIAL         gross_i = pool_V(i)  × EDAR_f / 100
ATOMIZER     gross_i = pool_MB(i)
SINGLE       gross_0 = avg_f × (1 + g_0);   gross_i = gross_(i-1) × (1 + g_i)

base_forecast_i = gross_i
```

**Step 2 — net requirement (stock allocation, D16), per FG in month order:**

```
remaining_(-1)   = max(0, S_f)
allocated_i      = min(remaining_(i-1), gross_i)
final_forecast_i = gross_i − allocated_i
remaining_i      = remaining_(i-1) − allocated_i

need_produce(M1) = final_forecast_0          // stock is already deducted; do not deduct again
```

- **`base_forecast` is gross demand after the `%EDAR` split.** It is the value the
  pools produce. It is not reduced by stock and stays comparable across months.
- **`final_forecast` is what has to be produced.** It is the repeated calculation:
  one FG's stock is spent on its earliest months first, so `final_forecast` rises
  as stock runs out. Once `remaining` reaches 0, `final_forecast = base_forecast`.
- **`M1` anchors the pools.** `M2…Mn` follow from `M1` through
  `pool_X(i) = pool_X(i-1) × (1 + g_i)`; they are not recomputed from sales.
  Stock only affects `final_forecast`, never the pools (D17).
- **No double deduction.** Legacy stores the stock-adjusted value in
  `final_forecast` and reads `need_produce` straight from it. Flam's
  `calculateNeedProduce` subtracts stock again, so the PERCENTAGE branch must not
  call it with the real stock: `need_produce` for `M1` is `final_forecast_0`, and `0`
  for later months (flam stores `need_produce` on the actionable month only).
- `S_f` is the FG stock the run already reads (`FGStock` for the start month,
  summed across warehouses). Stock is per FG; Atomizer, Main Bottle, Vial and
  Single each consume their own stock.
- `SINGLE` also applies to an FG that has no group.
- `trend_i` compares `gross_i` with `gross_(i-1)`; `trend_0` compares `gross_0` with `avg_f` (D18). It is computed before stock allocation and is not changed by it.
- Calculation uses unrounded numbers; the database rounds to `Decimal(18,2)` on write.
- The divisor is always `N`, even if the FG has fewer than `N` months of history (legacy behaviour).

### Legacy field mapping

The legacy `forecasts` table holds three demand values per row. Flam has two columns, so the spec maps them explicitly.

| Legacy value | Legacy column / API name | Flam |
|---|---|---|
| `input × (1 + g)` per FG (`base_forecast` in the legacy tooltip) | `base_forecast` | Not stored. It is only an intermediate of the legacy loop and no downstream consumer in this repo needs it. |
| `pool × EDAR`, gross demand after the split | `net_forecast` / `gross_forecast` | `base_forecast` (D13) |
| gross minus allocated stock | `final_forecast` | `final_forecast` (D16) |
| Need Produce | `need_produce` (M1 `final_forecast`) | `need_produce`, M1 only |

Legacy consumers confirm that `final_forecast` is the net, operational number: BOM and
recomendation-v2 sum `final_forecast` and the BOM code states "Forecast sudah berupa
kebutuhan produksi bersih setelah stok FG".

### Worked example

Group with Main Bottles EXT (avg 4,500, EDAR 60) and Parfum (avg 3,000, EDAR 40),
Vials EXT (avg 200, EDAR 70) and Parfum (avg 100, EDAR 30), one Atomizer.
Growth: month 1 = -5%, month 2 = +3%.

| Gross demand (`base_forecast`) | Month 1 | Month 2 |
|---|---|---|
| `pool_MB` | 7,500 × 0.95 = 7,125 | 7,125 × 1.03 = 7,338.75 |
| Main Bottle EXT (60%) | 4,275 | 4,403.25 |
| Main Bottle Parfum (40%) | 2,850 | 2,935.50 |
| Atomizer | 7,125 | 7,338.75 |
| `pool_V` | 300 × 0.95 = 285 | 285 × 1.03 = 293.55 |
| Vial EXT (70%) | 199.50 | 205.485 |
| Vial Parfum (30%) | 85.50 | 88.065 |

The Main Bottle gross figures reproduce the legacy test for the same percentages.

Stock allocation for Main Bottle EXT with stock 5,000:

| | Month 1 | Month 2 |
|---|---|---|
| `base_forecast` (gross) | 4,275 | 4,403.25 |
| stock available | 5,000 | 725 |
| allocated | 4,275 | 725 |
| `final_forecast` | 0 | 3,678.25 |
| `need_produce` | 0 | 0 |

With stock 1,000: `final_forecast` is 3,275 in month 1 (`need_produce = 3,275`) and
4,403.25 in month 2. The legacy test case (gross 1,000 / 1,400 / 1,200 with stock
2,000) yields final 0 / 400 / 1,200 and is reused as an engine test.

## 5. Run behaviour

### 5.0 Activation

PERCENTAGE runs only when both are true: `ForecastSetting.forecast_method =
PERCENTAGE` **and** `ForecastSetting.fg_forecast_active = true`.

- **Run:** if `forecast_method = PERCENTAGE` but `fg_forecast_active = false`, the
  FG run does not use the percentage engine. This state should be unreachable
  through the API (see "Settings validation" in section 7); if it exists in stored
  data, the run falls back to `MODEL` and the response message says so.
- **Scope:** only the FG run reads `forecast_method`. The RM run, Others forecast and
  every read endpoint ignore it.

### 5.1 Selection and eligibility

- Only FGs that are not deleted, not `is_others`, and have an eligible status
  (`FORECAST_ELIGIBLE_FG_STATUSES`) take part, as in the existing run.
- Non-eligible group members are excluded from every pool. A leftover `%EDAR`
  on them is ignored.
- A group with no eligible Main Bottle and no eligible Vial produces nothing.

### 5.2 Growth

- Growth is read from `ForecastPercentage` for each month of the horizon.
- A record with value `0` is used. A missing record for `M1` skips every FG
  with reason `GROWTH_NOT_CONFIGURED` (growth is global, so this affects the
  whole run).
- A missing record for any later month stops the horizon at that month. Months
  from there on are not written and existing rows for them are left untouched.

### 5.3 Skip reasons

| Reason | When |
|---|---|
| `GROWTH_NOT_CONFIGURED` | No growth record for `M1`. |
| `NO_SALES_HISTORY` | The value the FG's formula starts from (`pool_X(-1)` or `avg_f`) is 0. |
| `NO_FORECAST_ROLE` | FG is in a group but has no role. |
| `NO_POOL_SOURCE` | Atomizer in a group with no eligible Main Bottle. |

An FG with `%EDAR = 0` is not skipped; its final forecast is legitimately 0.
A Vial in a group without Main Bottles is calculated normally from its own pool.

### 5.4 Single-FG run

`fg_slug` resolves the FG's group. The group is calculated once and every
eligible member is written, so members never disagree. Members already
`FINALIZED` are not overwritten. An FG without a group is calculated alone.

### 5.5 Stored values per row

| Column | PERCENTAGE value |
|---|---|
| `model_used` | `PERCENTAGE` |
| `base_forecast` | `gross_i`, gross demand after the `%EDAR` split (D13) |
| `final_forecast` | `gross_i` minus allocated stock (D16); no safety uplift |
| `system_ratio` | `0` (the response schema requires a number; no model, so no ratio to report) |
| `additional_ratio` | `0` |
| `absolute_error`, `mape` | `null` (D14) |
| `status` | `DRAFT` for every month (section 13, item 11). Legacy marks `M1` `ADJUSTED`; flam keeps `ADJUSTED` for manual edits only. |
| `is_actionable` | `true` for `M1` only, as today |
| `need_produce` | `M1`: `final_forecast` (stock already deducted, never deducted twice); later months `0` |

### 5.6 Safety stock

`fg_safety_stocks` is written per row month with:

- `avg_forecast` = mean of `final_forecast` (net of stock, as legacy computes it) over a window of `min(W, remaining months)` months that starts at the row's own month. Legacy builds the same sliding window over the net `final_forecast`.
- `total_forecast` = the sum of those same months.
- `safety_stock_quantity` = `avg_forecast × safety_percentage / 100`.
- `safety_stock_ratio` = `0`, `mean_absolute_error` = `0` (no MAE is computed, D14), `additional_ratio` = `0`.
- `z_value_used` and `lead_time_used` copy the FG's parameters, unchanged.

### 5.7 No statistical accuracy metrics (D14)

PERCENTAGE does not call `runForecastEngine`, so no model, no MAE and no MAPE
exist for these rows. `auto_selection_metric` and `auto_mape_threshold` are not
read. `mean_absolute_error` stores `0`, `absolute_error` and `mape` store `null`.
The existing UI already renders a missing `mape` as `-`, so no placeholder is
invented. `fg_forecast_active` still decides whether PERCENTAGE may run (D11); it
does not select a metric in this mode.

### 5.8 Compatibility with MODEL and RM (D15)

The change is additive and sits behind `forecast_method`:

- **MODEL mode:** `runForecast` takes the existing path untouched. `BatchRow`,
  `processRunChunk` and the formula helpers keep their current behaviour; the new
  optional `final_forecast` on `BatchRow` is absent on every MODEL row, so the
  uplift (`resolveFinalForecast`) runs exactly as before.
- **RM forecast:** verified by reading the code. RM derives FG demand from
  `FGIssuance` through the recipe (`fetchBomSalesMap`, `fetchRmAvgSales`); it never
  reads the FG `forecasts` table. RM also reads `fg_forecast_active`, which this
  spec does not change. PERCENTAGE rows therefore cannot alter any RM number.
  `forecast_method` is not read by RM.
- **Others:** untouched.
- **Readers of FG `forecasts`** (list, export, summary) read generic columns and
  already tolerate `null` `mape` and a `model_used` value they have not seen.
- **Guard in the plan:** a regression test runs the same MODEL and RM inputs before
  and after the change and asserts byte-identical output.

### 5.9 Stock source

`S_f` is the `FGStock` the existing run already reads: `period_month` = start month,
summed over all `location_id`. This is the result of the latest stock opname, which
is taken at the start of the month, so the start-month row is always the right one.
The legacy `loadOpeningFinishedGoodsStock` (latest snapshot at or before the start
month, `FINISH_GOODS` warehouses only) is deliberately not ported, so MODEL and
PERCENTAGE show the same stock on one screen.

## 6. Architecture

- New pure module `forecast.percentage.engine.ts` next to `forecast.engine.ts`.
  No Prisma, no HTTP. Input: members (id, group, role, EDAR, `avg`), growth by
  month, horizon. Output: rows plus skip reasons.
- `runForecast` reads `ForecastSetting.forecast_method`. `MODEL` follows the
  current path. `PERCENTAGE` loads issuance, stock and growth, calls the engine,
  and hands rows to the existing `processRunChunk`.
- The percentage branch never calls `runForecastEngine`, `resolveMae` or the safety-stock formulas (D14).
- `BatchRow` gains an optional precomputed `final_forecast`. When present,
  `processRunChunk` skips `resolveFinalForecast` and forces `additional_ratio`
  and safety `additional_ratio` to 0. Locking, the `FINALIZED` guard and
  upserts stay shared.
- Calculation happens once before any write. Group members may land in different
  write chunks; that matches the existing fail-fast chunk behaviour.
- `sales_history_months` becomes read by the FG run for the first time, but only
  in PERCENTAGE mode. `MODEL` keeps its fixed 14-month window.

## 7. Contract and database

- Prisma: add `PERCENTAGE` to `enum ForecastModel` (migration, `ALTER TYPE ... ADD VALUE`).
- `@erp/shared`: add `PERCENTAGE` to `FORECAST_MODEL`. Introduce a run-request
  model schema that excludes it, used by the FG and RM run requests, so
  `POST /forecast/run` with `model_used: "PERCENTAGE"` returns 422. Response
  schemas keep accepting it.
- **Settings validation:** `RequestForecastSettingSchema` gains a rule that rejects
  `forecast_method = PERCENTAGE` when `fg_forecast_active = false`, with message
  `Mode Percentage hanya dapat dipakai saat FG Forecast aktif` on
  `path: ["forecast_method"]`. Turning `fg_forecast_active` off while the saved
  method is `PERCENTAGE` is rejected by the same rule, so the user must switch the
  method to `MODEL` first. Existing stored rows that already violate the rule are
  not rewritten; the run guard in section 5.0 covers them.
- **Settings UI:** the `PERCENTAGE` option is disabled with an explanation while the
  FG Forecast toggle is off, and the toggle's helper text stops saying it has no effect.
- `ForecastModel` is shared with `RMForecast.model_used`. RM rows never receive
  `PERCENTAGE`, and the RM run dialog must not offer it.
- The FG run dialog hides the model field when `forecast_method = PERCENTAGE`
  and labels PERCENTAGE rows "Percentage" wherever `model_used` is shown.
- Run response gains an additive, optional `skipped_details`
  (`{ fg: string; reason: string }[]`) so a skipped FG is explainable. Existing
  `skipped_fgs` is unchanged.

## 8. Manual edits

`updateManualForecast` and the safety-ratio mutation read the row's `model_used`.
For `PERCENTAGE` they return **409** with
`Forecast mode Percentage tidak mendukung penyesuaian manual. Ubah growth atau EDAR lalu jalankan ulang.`
Finalize, reset and bulk reset keep working. Re-running in `MODEL` mode
overwrites any non-final row, including PERCENTAGE rows.

## 9. EDAR diagnostic

`EDAR_TOTAL_NOT_100` is evaluated separately for `MAIN_BOTTLE` and `VIAL`,
counting only eligible members, and only when that role has at least one
eligible member. `ATOMIZER` and `SINGLE` carry no share. The message names the
role (`Total EDAR Main Bottle tidak sama dengan 100%`). The group list warning
count uses the same rule in SQL, so list and detail stay consistent.

Seed data shows why: summed over a whole group EDAR is 200% in 18 of 27 groups,
because Main Bottles and Vials each reach 100%. Per role the data is correct.

This is already implemented, tested and uncommitted in the working tree
(`settings.diagnostics.engine.ts`, `settings.service.ts`,
`settings.diagnostics.test.ts`). The plan should commit it as its own task.

## 10. Seed and dev database

### 10.1 Scale

`fg.json` stores EDAR, ACUAN and Safety as fractions (`0.6`, `1.25`), the legacy
unit. Flam stores percentage points (0–200). `seed.ts` writes them unconverted,
so after seeding EDAR `1` means 1%, not 100%. The engine would divide by 100 and
produce 1% of the pool.

Fix: `seed.ts` multiplies EDAR, ACUAN and Safety by 100. `fg.json` stays as the
legacy-unit source. In the dev database `erp_v1` this affects the 168 FG from
`fg.json`; the 30 `FG-MND-*` rows are already in percentage points and are not
touched.

### 10.2 EDAR over-allocation

After scaling, every group/role with an eligible member totals exactly 100%
**provided `PENDING` members carry EDAR 0**. Four `PENDING` FGs break this
(`PW110E-LAD`, `V2E-LAD`, `PW110P-IRR`, `PW110P-REM`). The seed sets EDAR to 0
for any FG whose status is not eligible. Five groups have no eligible Main
Bottle or Vial at all (`24HOURS`, `FEELING GOOD`, `ICON`, `LADY BOSS`,
`MORNING GRASS`) and are simply skipped by the engine.

### 10.3 Repair of `erp_v1`

A one-off, idempotent script (not a Prisma migration, because it only targets
seed-derived rows):

1. Take a `pg_dump` backup first.
2. Rescale a row only if its current value still equals the `fg.json` fraction
   for that FG code. Rows already in percentage points are skipped.
3. Set EDAR to 0 for non-eligible FGs.
4. Re-run the forecast-group seed step so Main Bottle and Vial roles are stored.
5. Report counts before and after, and verify per-role EDAR totals.

State on 2026-10-04: the role-rename migration is applied to `erp_v1`; roles are
138 `SINGLE`, 24 `ATOMIZER` and 36 unset. A backup exists at
`/var/folders/y7/byttg15936dc9ft51z8xdj2w0000gn/T/opencode/erp_v1_before_role_edar_fix_20261004_212610.dump`.
The unrelated `20261004204000_add_fg_lifecycle_statuses` migration is still
pending there and is outside this spec.

## 11. Testing

- Pure engine, bun test, no database: the section 4 worked example including stock allocation (stock 5,000 and 1,000) and the legacy case 1,000 / 1,400 / 1,200 with stock 2,000 giving 0 / 400 / 1,200; stock spent across months and carried over, per FG and in month order regardless of input order (legacy test); `trend` from gross, unaffected by stock;  stock larger than all demand giving all zeros; `need_produce` equal to `final_forecast` for `M1` and not deducted twice;  growth `0`
  versus missing; horizon stopping at a missing month; empty pool; EDAR 0; a
  non-eligible member excluded from the pool; a Vial group without Main Bottles;
  an FG without a group; an FG in a group without a role.
- Run integration on real Postgres: PERCENTAGE branch writes the expected rows;
  `FINALIZED` rows are not overwritten; a single-FG run writes the whole group;
  safety-stock rows; `MODEL` mode unchanged.
- Contract: run request rejects `PERCENTAGE`; response accepts it; enum parity.
- No metrics: a PERCENTAGE run leaves `mape` and `absolute_error` null, writes
  `mean_absolute_error = 0`, and never invokes `runForecastEngine` (spy).
- Non-interference: a golden test over fixed MODEL-mode inputs and a golden test over
  fixed RM inputs produce identical rows before and after the change, with
  `forecast_method` set to each value.
- Activation: settings schema rejects `PERCENTAGE` with `fg_forecast_active = false`
  and rejects switching the toggle off while the method is `PERCENTAGE`; a run with
  that stored combination falls back to `MODEL`; RM run output is identical whatever
  `forecast_method` holds.
- Mutation: manual and safety-ratio edits return 409 on a PERCENTAGE row and
  succeed on a MODEL row.
- Seed: scale conversion, EDAR 0 for non-eligible FGs, per-role totals of 100%
  over `fg.json`, repair script idempotency.
- Web: run dialog hides the model in PERCENTAGE mode; "Percentage" label; RM
  dialog never lists it.

## 12. Risks

- `ForecastModel` is shared with RM. Any code that enumerates it (dialogs,
  `ForecastModelKey`, parity checks) must be audited; the plan lists them.
- Growth is global, so a missing `M1` growth skips every FG. The run message
  must say so plainly rather than listing hundreds of FGs.
- A PERCENTAGE run replaces rows created in MODEL mode (and vice versa) when
  they are not final. Switching method mid-period is therefore destructive to
  draft rows. This is accepted and the run dialog should say so.
- `EDAR` is trusted as stored. A group whose eligible EDAR is not 100% yields
  over- or under-allocation with only a diagnostic as warning.

## 13. Assumptions — owner answers (2026-10-04)

| # | Assumption | Answer |
|---|---|---|
| 1 | `SINGLE` compounds month over month, as in legacy. | Confirmed: follow legacy. |
| 2 | `base_forecast` is the value after the `%EDAR` split and `M1` anchors the chain. | Confirmed. v4: `final_forecast` is that value net of stock, allocated repeatedly month by month as in legacy (D13, D16, D17). |
| 8 | PERCENTAGE uses no MAE or MAPE. | Confirmed (D14). |
| 9 | `need_produce` for `M1` equals `final_forecast`; later months store `0`. | Follows legacy (`needProduce = m1Forecast`) and flam's actionable-month storage. |
| 10 | `FINALIZED` months and stock allocation. | Follows legacy arithmetic (D19): allocation covers the whole horizon. Legacy `run()` has no `FINALIZED` guard and rewrites every row; flam keeps its shared guard, so finalized rows are skipped on write only. |
| 11 | `status` of new rows. | Confirmed: `DRAFT` for every month. |
| 12 | Stock source (section 5.9). | Confirmed: keep the flam read. The stock comes from the latest stock opname, so it always exists for the start month. |
| 13 | Differences from legacy you already approved. | Growth `0` is flat (legacy stops the horizon on `0` or missing). Pool per role from sales, Atomizer = grown Main Bottle pool, no Hampers mirroring. |
| 3 | More than one Atomizer in a group: each receives the full `pool_MB`. | OK. |
| 4 | Safety average uses `min(W, produced months)`. | OK. |
| 5 | Skip reasons exposed through optional `skipped_details`. | OK. |
| 6 | Auto-rebalancing EDAR on status change stays out of scope; only the diagnostic warns. | OK. |
| 7 | PERCENTAGE is active only while `fg_forecast_active = true`, and only for FG. | Confirmed: both (D11, D12). |

## 14. Acceptance criteria

- With `forecast_method = PERCENTAGE`, a run reproduces the section 4 example exactly.
- Within every group, eligible Main Bottle EDAR totals 100% and eligible Vial EDAR
  totals 100% on a freshly seeded database, with no warning from the diagnostic.
- `MODEL` mode output and RM forecast output are byte-for-byte unchanged for the same
  inputs, whatever `forecast_method` holds.
- PERCENTAGE rows have `final_forecast = base_forecast − allocated stock`, never negative; `trend` is computed on gross; null `mape`;
  null `absolute_error`; and `need_produce` equal to `final_forecast` on `M1` only.
- A PERCENTAGE row rejects manual and safety-ratio edits with 409.
- `PERCENTAGE` cannot be saved while `fg_forecast_active` is false, and the FG run never
  uses the percentage engine in that state. RM forecast is unaffected by `forecast_method`.
- `POST /forecast/run` with `model_used: "PERCENTAGE"` returns 422.
- A missing `M1` growth yields no rows and a clear message; `0` growth runs flat.
- `erp_v1` ends with roles stored, scaled percentages, and zero per-role EDAR totals
  other than 100%, verified by query.
- Typecheck, conventions, parity, and the affected test suites pass.

## 15. Planning clarifications and SOP compliance

Implementation tasks and the complete backend/frontend rule matrix are recorded in
[`2026-10-04-forecast-percentage-engine.md`](../plans/2026-10-04-forecast-percentage-engine.md).
These clarifications preserve the approved business decisions:

- MODEL regression compares the MODEL branch with its captured baseline; RM
  regression compares both FG method settings. Selecting Percentage intentionally
  changes FG outputs, so it is not a promise that FG outputs stay equal across methods.
- Regression comparisons exclude generated IDs and timestamps, never business values.
- Seed/dev EDAR correction is scoped to seed-derived rows. Do not zero or rescale
  unrelated user-entered percentages; preserve user-owned groups and prior results.
- Saved configurations remain permissive: diagnostic warnings do not automatically
  normalize EDAR. Eligible Main Bottle/Vial seed and repaired dev sets must total
  100% separately; subsequent configuration edits are reported by diagnostics.

| SOP rule | How the design satisfies it |
|---|---|
| Shared contract and base schema pairs (R005/CS1) | Canonical shared enum/request/response schemas; backend re-exports and consumer-only derived selections. |
| Mutation activity logging (R002) | Retain existing controller/worker activity calls and permissions. |
| Multiple mutations transactional (R003) | Preserve existing locked chunk transactions; dev repair uses one scoped transaction. |
| Single mutation error mapping (R007) | Preserve existing Prisma error mapping; no new unguarded single-mutation endpoint. |
| Standard responses and default routes (R004/R006) | Existing named success adapter, validators and default Hono exports remain. |
| Database isolation (D1) | Services own typed DB access; Percentage engine has no Prisma or HTTP dependencies. |
| Layer direction/naming/cycles (L1–L3/N1/N2/B1/C1/C2/S1) | Colocated pure engine and existing internal service boundaries; no cross-feature service import or repository layer. |
| Index design | Enum-only database addition; inspect existing group/FG/period indexes for new batch queries. |
| Raw SQL safety | Typed tagged-template SQL and guarded upserts; no interpolated unsafe SQL. |
| HTTP status mapping | Existing async 202 and auth statuses, schema 422 and manual-edit 409. |
| Type safety (R001/R008) | Prisma transaction/row types and explicit DTO outputs; no `any` or unchecked fixture casts. |
| Strict boundary schemas (R009/F007) | Strict shared JSON numbers/booleans; existing validated URL/date helpers, no coercion. |
| Backend tests | Pure arithmetic tests and real DB/Redis service/route tests, including rollback and idempotent repair. |
| Import pipeline | N/A — no new import endpoint; existing run queue retained. |
| Export CSV | No format change; existing FG export consumes stored gross/net values and is verified during integration. |
| Frontend type safety (F001/F006) | Shared DTOs and narrowed errors, no `any` or lazy output types. |
| Hook naming/generics (F002/F004) | Reuse query factories and typed run/settings mutation hooks. |
| Component size (F003 advisory) | Modify small leaf components; extract only if a touched component exceeds the advisory limit. |
| No schema mirror (F005) | Direct imports from the tested shared contract. |
| No cross-feature service/layer violations (FS1/FL1–FL3/FN1) | Existing feature paths and settings hooks; no cross-feature transport copy. |
| UI tests and visual evidence | Existing behavioral tests plus browser/keyboard/responsive checks in the implementation plan. |

The plan remains `PENDING` for execution mode and executor until the owner approves
the plan and explicitly selects a mode.
