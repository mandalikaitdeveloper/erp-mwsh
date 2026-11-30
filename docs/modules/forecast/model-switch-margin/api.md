# Forecast Model Switch Margin — API

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/forecast/settings/` and `packages/shared/src/forecast/rm/`) and the route
files in `apps/api/src/modules/application/forecast/`. This file lists endpoints, permissions,
and error cases. Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/forecast/settings` | Global Forecast Settings; the response adds `auto_switch_margin` | `forecast:read` or `forecast:rm:read` (existing) | 200 | 401, 403 | implemented |
| PUT | `/api/app/forecast/settings` | Save the settings; the request adds optional `auto_switch_margin` (absent keeps the stored value, BR8) | `forecast:settings` (existing) | 200 | 401, 403, 422 | implemented |
| GET | `/api/app/forecast/rm/:rm_slug/model-history` | Model decisions of one RM, newest period first, at most 36 | `forecast:rm:read` (existing) | 200 | 401, 403, 404, 422 | implemented |
| POST | `/api/app/forecast/rm/run` (existing) | Queues a global or targeted Forecast RM run (202, existing status polling). In the RM mode the worker follows BR2–BR9 and BR13 | `forecast:rm:run` (existing) | 202 (unchanged) | unchanged | implemented |

The run request and response do not change. The client never sends a decision, a MAPE, or a
previous model; the server computes all of them (S10).

## Model history response

One object: `rm_slug`, `rm_code`, `rm_name`, and `items`. Each item: `year`, `month`,
`previous_model` (nullable), `previous_mape` (nullable), `best_model` (nullable), `best_mape`
(nullable), `chosen_model`, `chosen_mape` (nullable), `reason`, `margin_used`,
`threshold_used` (nullable), `updated_at`. Models use the existing `ForecastModel` enum without
`AUTO` and `PERCENTAGE`. `reason` uses the new `ForecastModelDecisionReason` enum (`data.md`).
MAPE values are percentages with 2 decimals: the values the run compared (BR13).

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 403 | `FORBIDDEN` | PUT settings without `forecast:settings`; model history without `forecast:rm:read` | implemented |
| 404 | `NOT_FOUND` | Model history of an unknown RM slug, or of an RM with `deleted_at` set | implemented |
| 422 | `VALIDATION_ERROR` | `auto_switch_margin` below 0, above 100, or with more than 2 decimals; `rm_slug` empty or longer than 150 | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-30 | `RequestForecastSettingSchema`: add optional `auto_switch_margin` (number 0–100, 2 decimals, no default; absent keeps the stored value) | no (additive, optional) | [plan](../../../plans/2026-11-30-forecast-model-switch-margin.md) |
| 2026-11-30 | `ResponseForecastSettingSchema`: add `auto_switch_margin` (optional in the lock, always filled by the server) | no (additive) | [plan](../../../plans/2026-11-30-forecast-model-switch-margin.md) |
| 2026-11-30 | `@erp/shared`: export `FORECAST_AUTO_SWITCH_MARGIN_DEFAULT = 2` (migration default and form display) | no (new) | [plan](../../../plans/2026-11-30-forecast-model-switch-margin.md) |
| 2026-11-30 | Settings history snapshot: add optional `auto_switch_margin`; snapshots written before it read as absent | no | [plan](../../../plans/2026-11-30-forecast-model-switch-margin.md) |
| 2026-11-30 | New `ResponseRmModelHistorySchema` and `ForecastModelDecisionReason` enum in `@erp/shared` | no (new) | [plan](../../../plans/2026-11-30-forecast-model-switch-margin.md) |
