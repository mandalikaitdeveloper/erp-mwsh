# Forecast PERCENTAGE settings per Top 6 scope — Data

Status: planned. Source of truth: `apps/api/prisma/schema.prisma` → `ForecastSetting`
(`forecast_settings`, one row, `id = 1`).

## Changed table `forecast_settings`

Six new columns replace `warehouse_safety_stock_percentage` (user decision 2026-12-05: columns on
the settings row, not a new table).

| Column | Type | Default | CHECK (migration SQL) |
| --- | --- | --- | --- |
| `warehouse_safety_top6_percentage` | SMALLINT NOT NULL | 0 | `IN (0, 10, 20, 30, 40, 50, 60, 70)` |
| `warehouse_safety_top6_sales_window_months` | SMALLINT NOT NULL | 1 | `BETWEEN 1 AND 12` |
| `warehouse_safety_top6_application_months` | SMALLINT NOT NULL | 6 | `BETWEEN 1 AND 12` |
| `warehouse_safety_others_percentage` | SMALLINT NOT NULL | 0 | `IN (0, 10, 20, 30, 40, 50, 60, 70)` |
| `warehouse_safety_others_sales_window_months` | SMALLINT NOT NULL | 1 | `BETWEEN 1 AND 12` |
| `warehouse_safety_others_application_months` | SMALLINT NOT NULL | 3 | `BETWEEN 1 AND 12` |

Removed: `warehouse_safety_stock_percentage` and its CHECK
`forecast_settings_warehouse_safety_stock_percentage_check`.

`schema.prisma` does not show CHECK constraints (L261). The migration adds one named CHECK per
column: `forecast_settings_<column>_check`.

## Migration (data-preserving)

One migration, in this order, inside the migration transaction:

1. `ADD COLUMN` the six columns with their defaults.
2. `UPDATE forecast_settings SET warehouse_safety_top6_percentage = warehouse_safety_stock_percentage,
   warehouse_safety_others_percentage = warehouse_safety_stock_percentage` (README BR3, AC13).
3. `ADD CONSTRAINT` the six CHECKs.
4. `DROP CONSTRAINT` the old CHECK, then `DROP COLUMN warehouse_safety_stock_percentage`
   (user decision 2026-12-05).

No forecast row, history row, or other table changes. The rollback of the API to an earlier
release needs the old column back; the copied values make that restore lossless. Rollout note:
the API and the migration ship together (`migrate deploy` before the new API starts).

## Invariants

| Invariant | Enforced by |
| --- | --- |
| Percentage in the step set | DB CHECK + `WarehouseSafetyScopeSchema` |
| Sales window and application months 1–12 | DB CHECK + `WarehouseSafetyScopeSchema` |
| One settings row | existing `id = 1` default and the service `where: { id: 1 }` |

Delete strategy (D11): N/A, a settings row is never deleted.

## Other data read (no change)

- `fg_issuances` (monthly sum per FG): the Gudang average of months M−N to M−1 (README BR4).
- `forecast_groups`, `finish_good_forecast_params.forecast_group_id`, `fg_issuances`: the group rank
  of Sales M−1 (group-top6), now also read by the detail, the Need Produce sort, and the BOM
  projection.
- `forecast_config_history.before` and `.after` (JSON): the settings snapshot gains
  `warehouse_safety`; old rows keep `warehouse_safety_stock_percentage`.

## Seeds, scripts, fixtures (L137)

`grep` on 2026-12-05 finds the old column in no seed and no script. Test fixtures that set it:
`apps/api/src/test/forecast/` (mapper, safety-addition, routes, recipe, RM, anchor group, settings),
`apps/api/src/test/reports/forecast-reports.service.test.ts`, and the web settings tests. The plan
updates each of them.
