# Issuance mode — Flows

Status: planned ([2026-11-30-issuance-forecast-eligibility](../../plans/2026-11-30-issuance-forecast-eligibility.md))

No schema change. The mode is `forecast_settings.fg_forecast_active` (singleton `id = 1`,
default `true`). A missing row counts as active.

## Mode table

| Concern | FG Forecast inactive | FG Forecast active |
|---|---|---|
| RM Issuance reads | every non-deleted RM | every non-deleted RM (API only; web shows the info page) |
| RM Issuance writes (save, lock, unlock, import preview, execute, worker) | every non-deleted RM | 409 `RM_ISSUANCE_DISABLED` |
| RM usage per month | RM Issuance (all channels) + BOM(FG Issuance, all channels) | BOM(FG Issuance, all channels) |
| Planning source on Forecast RM | `RM_ENGINE` (stored RM run); anchor-group RM keep `FG_BOM` | `FG_BOM` for every RM |
| Recommendation scope | unchanged | RM in a BOM-eligible recipe or a valid anchor group; Others RM outside both drop out |
| FG Issuance | `is_others` ignored; PENDING rejected | same |

## Usage source (one function)

`resolveRmUsageMap(db, rmIds, periods, mode)` in `forecast/rm/internal/` returns, per
`rm_id|year|month`, `{ rm_issuance, bom_usage }`:

1. `bom_usage` = `fetchBomSalesMap` for every RM in `rmIds` (unchanged formula: FG Issuance of
   ACTIVE and FAVOURITE FG × recipe quantity × size when `use_size_calc`).
2. `rm_issuance` = `fetchDirectIssuanceMap` for every RM in `rmIds` when the mode is inactive;
   `0` when active.
3. Usage = `rm_issuance + bom_usage`. No channel filter in either source.

Callers: the RM run (`rm-forecast.run.shared.ts`), the list and detail reads (`fetchSalesHistory`,
`fetchRmAvgSales` in `rm-forecast.read.shared.ts`), and the default demand order
(`LATEST_DEMAND_JOIN` in `rm-planning.scope.shared.ts`, which sums the two parts per RM in SQL
and groups by `rm_id`, so an RM with both parts gives one row). No caller selects a source by
`is_others` any more.

## RM Issuance write gate (one function)

`assertRmIssuanceEnabled(tx)` in `inventory/issuance/rm/` reads `fg_forecast_active` and throws
`ConflictError("RM Issuance nonaktif karena FG Forecast aktif", "RM_ISSUANCE_DISABLED")` when it
is not `false`.

- Save: called inside the existing Serializable transaction, so a concurrent settings save
  either commits first (the save then fails with 409) or conflicts (P2034 → the existing 409).
- Lock: called inside a transaction with the `updateMany`.
- Import preview and execute: called before the cache write and before the enqueue.
- Import worker: called inside the worker transaction before the upsert; a failure fails the job
  with `RM_ISSUANCE_DISABLED` and writes no row (AC10).

## Settings change

The settings save stays as it is: it writes the row and one history row, and nothing else
(BR12). The web refreshes the bootstrap `/api/auth/me` after a successful save, so the sidebar
and RM Issuance pages follow the new mode in the admin's session. Other sessions follow on their
next bootstrap. RM Issuance list queries are invalidated with the same save.

## Rollout (user-run, D4)

1. Deploy the branch.
2. Back up `rm_forecasts` and `rm_safety_stocks` rows for the months of the planned run.
3. Run the RM forecast for the open period only. The run never overwrites FINALIZED rows.
