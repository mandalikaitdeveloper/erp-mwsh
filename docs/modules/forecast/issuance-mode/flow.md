# Issuance mode — Flows

Status: implemented ([2026-11-30-issuance-forecast-eligibility](../../../plans/2026-11-30-issuance-forecast-eligibility.md))

No schema change. The mode is `forecast_settings.fg_forecast_active` (singleton `id = 1`,
default `true`). A missing row counts as active.

## Mode table

| Concern | FG Forecast inactive | FG Forecast active |
|---|---|---|
| RM Issuance reads (API) | every non-deleted RM | every non-deleted RM (web shows the info page) |
| RM Issuance writes (save, lock, unlock, import preview, execute, worker) | every non-deleted RM | 409 / terminal job failure `RM_ISSUANCE_DISABLED` |
| RM usage per month | RM Issuance (all channels) + BOM(FG Issuance, all channels) | BOM(FG Issuance, all channels) |
| Planning source on Forecast RM | `RM_ENGINE` (stored RM run); anchor-group RM keep `FG_BOM` | `FG_BOM` for every RM |
| Forecast RM scope (list, `is_others=true` list, reports, detail) | unchanged | RM in a BOM-eligible recipe or a valid anchor group; Others RM outside every BOM-eligible recipe drop out (detail → 404) |
| FG Issuance | `is_others` ignored; PENDING rejected | same |

Anchor groups already reject Others RM (`anchor-group.read.shared.ts:29`), so an Others RM is in
scope in active mode only through a recipe of an ACTIVE or FAVOURITE FG.

## Usage source (one function)

`resolveRmUsageMap(db, rmIds, periods, mode)` in `forecast/rm/internal/` returns, per
`rm_id|year|month`, `{ rm_issuance, bom_usage }`:

1. `bom_usage` = `fetchBomSalesMap` for every RM in `rmIds` (formula unchanged: FG Issuance of
   ACTIVE and FAVOURITE FG × recipe quantity × size when `use_size_calc`).
2. `rm_issuance` = `fetchDirectIssuanceMap` for every RM in `rmIds` when inactive; `0` when active.
3. Usage = `rm_issuance + bom_usage`. No channel filter in either source.

Callers (each one stops choosing a source by `is_others`):

| Caller | Today | Then |
|---|---|---|
| RM run `fetchRmUsageMap` (`rm-forecast.run.shared.ts:576-583`) | BOM for regular, RM issuance for Others | `resolveRmUsageMap` |
| List and detail history `fetchSalesHistory` (`rm-forecast.read.shared.ts:257-268`, `:528`, `:747`) | same split | `resolveRmUsageMap`, parts kept for the tooltip |
| Safety average `fetchRmAvgSales` (`rm-forecast.read.shared.ts:281`) | same split | `resolveRmUsageMap` |
| Default demand order, scope list `LATEST_DEMAND_JOIN` (`rm-planning.scope.shared.ts:145-171`, used only without a sort and outside FP_IMPORT, FP_LOCAL, TESTER, `:285`) | latest FG month + latest RM month, Others only | one reference month; inactive: both parts summed per RM; active: BOM only; one row per `rm_id` |
| Order of the `is_others=true` list and report (`rm-forecast.read.shared.ts:386-396`, `:419-503`) | `sortBy=need_produce` → by `need_produce`; else, when any RM issuance month exists → demand of the latest month, also with `sortBy=code`; else → barcode or `updated_at` fallback | the same three steps; step 2 uses the reference month and the mode usage, and applies when any RM of the filtered set (evaluated before pagination) has usage in that month; step 3 keeps its sort field and direction and adds `rm.id ASC` as the tie-breaker in the list and the report (today the list orders by `updated_at` only, `rm-forecast.read.shared.ts:494-505`) |

Reference month of a demand order: the month before the read period (the run anchor). In the
scope list, an RM with no usage in that month sorts after the others, by `rm.id`. No other month
fills it.
Unchanged: the accepted sorts `code` and `need_produce` (`rm-forecast.schema.ts:39`; `updated_at`
is an internal fallback, not a sort a client can send), the Others precedence above, and the
name or anchor-first order of the FP_IMPORT, FP_LOCAL, and TESTER groups
(`rm-planning.scope.shared.ts:120-134`).

## Others RM and the run (BR15)

The RM run selects only RM with `is_others = false` (as the FG run does, `forecast.run.shared.ts:1025`, `:1033`). A targeted run of an Others RM answers like a missing RM. An Others RM keeps its usage history (BR8) and its safety, and the planner sets its forecast by hand (`updateManualRmForecast` accepts an Others RM without a stored run row).

## Run snapshot

The RM run reads `fg_forecast_active` once, before it selects the RM. That one value decides
the usage source, the Others scope, the accuracy metric (MAE or MAPE), and the persisted run safety stock. The persisted rule is
unchanged: while active, `rm_safety_stocks.safety_stock_quantity` = Z × MAE × lead-time factor,
and `safety_stock_ratio` = quantity ÷ the rounded M1 `base_forecast` × 100 when it is > 0, else 0;
both use the unrounded MAE and are rounded to 2 decimals only when stored (`schema.prisma:2489`, `:2515`)
(`forecast.formula.utils.ts:32-36`, `:47-53`); while inactive both are stored as 0 (`rm-forecast.run.shared.ts:160-162`, `:429-431`,
`:507-508`). The read-side safety of BR9 (window average) is a separate value. Settings changed
during the run apply to the next run.

## RM Issuance write gate (one function)

`assertRmIssuanceEnabled(tx)` in `inventory/issuance/rm/` runs
`SELECT fg_forecast_active FROM forecast_settings WHERE id = 1 FOR SHARE` and throws
`ConflictError("RM Issuance nonaktif karena FG Forecast aktif", "RM_ISSUANCE_DISABLED")` when
the row is missing or the value is not `false`.

| Path | Where the gate runs | Result of a concurrent toggle |
|---|---|---|
| Save (`PUT /`) | first statement of the existing transaction | the settings `UPDATE` waits for the save, or the save waits and then reads the new value (or gets P2034 → existing 409) |
| Lock (`POST /lock`) | first statement of a new transaction around `updateMany` | same |
| Import preview, execute | plain read, no lock (no row is written) | the worker decides |
| Import worker | first statement of ONE transaction that runs every chunk (max 5,000 rows) | all rows or none; a settings save waits until the import commits |

A worker rejection throws BullMQ `UnrecoverableError` (no retry). The `failed` handler treats an
`UnrecoverableError` as final and releases the execute lock (`issuance-import.worker.ts:98-113`
today releases it only after the last attempt). The status endpoint maps the rejection to
`failedReason: "RM_ISSUANCE_DISABLED"`.

## Role editor while RM Issuance is off

`role.service.ts` update (`:198-217`) reads the mode with `SELECT fg_forecast_active FROM
forecast_settings WHERE id = 1 FOR SHARE` after the role row lock. Lock order: `RBAC_GRANT`, the
role row, then the settings row. The settings save locks only the settings row, so no cycle.

- Off: saved set = the submitted keys without `inventory:rm-issuance:*`, plus the role's current
  `inventory:rm-issuance:*` keys read under the role row lock. A concurrent grant made while
  on survives a later save made while off.
- On: unchanged full-set replace.

The web, while the scope is hidden: leaves RM Issuance keys out of the diff; sends the target
role's loaded RM Issuance keys unchanged in the payload; drops the source role's RM Issuance keys
at copy time. An editor loaded while off and saved after the mode turned on therefore sends the
keys it loaded. A grant made by another admin in that window can be lost: that is the existing
lost-update behavior of every role key (the update has no version check), not a new one.

## Settings change

The settings save stays as it is: it writes the row and one history row, and nothing else
(BR12). Its `UPDATE` takes the row lock that the write gate shares.

The web, after a successful save:
1. fetches `GET /api/auth/me` fresh (no cached value);
2. hydrates the flag through the same session guard as the shell bootstrap (`auth.shell.ts:87-96`);
3. invalidates the RM Issuance list and rekap queries.

A failed refetch keeps the old flag and shows a warning `Alert` with "Muat Ulang" on the settings
page (DS-M07). Other sessions follow on their next bootstrap. A 409 `RM_ISSUANCE_DISABLED` is
authoritative: the web sets the flag to false for the current session at once, then refetches
`/api/auth/me`; a failed refetch keeps the false value. Only the response of the current session
updates the flag (session guard).

## Rollout (user-run, D4)

1. Deploy the branch.
2. Back up `rm_forecasts` and `rm_safety_stocks` rows for the months of the planned run.
3. Run the RM forecast for the open period only. The run never overwrites FINALIZED rows.
