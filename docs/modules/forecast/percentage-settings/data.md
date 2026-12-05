# Forecast PERCENTAGE settings per Top 6 scope — Data

Status: implemented ([plan](../../../plans/2026-12-05-forecast-percentage-settings.md)). Source of truth: `apps/api/prisma/schema.prisma` → `ForecastSetting`
(`forecast_settings`, one row; the existing CHECK `forecast_settings_id_check` keeps `id = 1`,
`20260728000000_harden_forecast_database_contract/migration.sql:33`).

## Changed table `forecast_settings`

Six new columns replace `warehouse_safety_stock_percentage` (user decision 2026-12-05: columns on
the settings row, not a new table).

| Column | Type | Default | CHECK name | CHECK |
| --- | --- | --- | --- | --- |
| `warehouse_safety_top6_percentage` | SMALLINT NOT NULL | 0 | `fs_wsafety_top6_pct_check` | `IN (0, 10, 20, 30, 40, 50, 60, 70)` |
| `warehouse_safety_top6_sales_window_months` | SMALLINT NOT NULL | 1 | `fs_wsafety_top6_window_check` | `BETWEEN 1 AND 12` |
| `warehouse_safety_top6_application_months` | SMALLINT NOT NULL | 6 | `fs_wsafety_top6_months_check` | `BETWEEN 1 AND 12` |
| `warehouse_safety_others_percentage` | SMALLINT NOT NULL | 0 | `fs_wsafety_others_pct_check` | `IN (0, 10, 20, 30, 40, 50, 60, 70)` |
| `warehouse_safety_others_sales_window_months` | SMALLINT NOT NULL | 1 | `fs_wsafety_others_window_check` | `BETWEEN 1 AND 12` |
| `warehouse_safety_others_application_months` | SMALLINT NOT NULL | 3 | `fs_wsafety_others_months_check` | `BETWEEN 1 AND 12` |

Each column name is under 50 bytes and each CHECK name under 32 bytes, below the PostgreSQL limit of
63 bytes. `schema.prisma` does not show CHECK constraints (L261).

Removed in migration 2: `warehouse_safety_stock_percentage` and its CHECK
`forecast_settings_warehouse_safety_stock_percentage_check`.

## Migrations (data-preserving)

Both migrations ship in this PR and run in one `migrate deploy` (user decision 2026-12-05: no dead
column after the release; review r1 F1: the contract lock stays additive).

**Migration 1 — contract lock (ARC, O4):**

1. `ADD COLUMN` the six columns with their defaults.
2. `UPDATE forecast_settings SET warehouse_safety_top6_percentage = warehouse_safety_stock_percentage,
   warehouse_safety_others_percentage = warehouse_safety_stock_percentage` (README BR3, AC13).
3. `ADD CONSTRAINT` the six CHECKs.

**Migration 2 — contract final (ARC, O7, after the `be` and `fe` tracks merge):**

1. `DROP CONSTRAINT forecast_settings_warehouse_safety_stock_percentage_check`.
2. `DROP COLUMN warehouse_safety_stock_percentage`.

No forecast row, history row, or other table changes.

## Rollout note

The user owns the deploy mechanics. Constraints only:

- Ship the API, the worker, and the web app in one release.
- Before `migrate deploy`, stop the old API and stop job intake of the old worker, then let its active
  jobs finish. The FG and RM run jobs read the whole settings row (`forecast.run.shared.ts:698`,
  `rm/internal/rm-forecast.run.shared.ts:780`; workers in `worker.ts:93`), and migration 2 drops a
  column of that row.
- Run `migrate deploy` before the new API and the new worker start.
- An open browser tab of the old web app fails to parse the new settings response, also on the
  settings GET and the horizon PUT. It must reload. A horizon save from such a tab can succeed on the
  server while the tab shows a failure.
- Rollback boundary: a rollback recreates the old column as `SMALLINT NOT NULL DEFAULT 0` with its CHECK
  `forecast_settings_warehouse_safety_stock_percentage_check`, before the old API and worker start, and
  fills it from `warehouse_safety_others_percentage`. Before the first scoped save, both percentages equal
  the global value at the backfill and the four month fields keep their defaults, so the rollback loses nothing. After a scoped save, the rollback keeps only the
  Lainnya percentage; the other five values are lost.

## Invariants

| Invariant | Enforced by |
| --- | --- |
| Percentage in the step set | DB CHECK + `WarehouseSafetyScopeSchema` |
| Sales window and application months 1–12 | DB CHECK + `WarehouseSafetyScopeSchema` |
| One settings row | `forecast_settings_id_check` + the service `where: { id: 1 }` |
| One writer at a time | Inside the write transaction: `INSERT (id, updated_at) VALUES (1, now()) ON CONFLICT (id) DO NOTHING` creates the singleton row (`updated_at` has no DB default, `20260724102552_add_forecast_module/migration.sql:70`), then `SELECT … FOR UPDATE` locks it before the before image (README AB4, AC28) |
| History order equals write order | `forecast_config_histories.id` is an autoincrement (`schema.prisma:678`, `@@map` at `:694`) allocated at insert, under the row lock, so settings writes get increasing ids. The history list orders by `id DESC` instead of `created_at DESC, id DESC` (`settings.service.ts:1358`); `created_at` stays for display and filters |

Delete strategy (D11): N/A, a settings row is never deleted.

## Other data read (no change)

- `fg_issuances.qty` (`Int`, `schema.prisma:2447`), monthly sum per FG: the Gudang sum and count of
  months M−N to M−1 (README BR4).
- `forecast_groups`, `finish_good_forecast_params.forecast_group_id`, `finish_goods`: the group rank
  of Sales M−1 (group-top6), now also read by the detail, the Need Produce sort, and the BOM projection.
- `forecasts.is_others_snapshot` and `status`: the effective classification of a FINALIZED period
  (README BR13).
- `forecast_config_histories.before` and `.after` (JSON): the settings snapshot gains `warehouse_safety`;
  old rows keep `warehouse_safety_stock_percentage`.

## Seeds, scripts, fixtures (L137)

`grep` on 2026-12-05 finds the old column in no seed and no script. Test fixtures that set it:
`apps/api/src/test/forecast/` (mapper, safety-addition, routes, recipe, RM, anchor group, settings),
`apps/api/src/test/reports/forecast-reports.service.test.ts`, `packages/shared/src/forecast/settings/settings.schema.test.ts`,
and the web settings and FG tests. The plan updates each of them.
