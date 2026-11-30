# Issuance mode — API

Status: planned ([2026-11-30-issuance-forecast-eligibility](../../plans/2026-11-30-issuance-forecast-eligibility.md))

No new endpoint. Every change is additive to an existing response or adds a rejection.

## Changed endpoints

| Method and path | Change | Permission | Rules |
|---|---|---|---|
| `GET /api/auth/me` | Response adds `account.features.rm_issuance_enabled: boolean` = `fg_forecast_active !== true`; a missing settings row gives `false` | authenticated (self-service) | BR5 |
| `GET /api/app/inventory/issuance/rm` (list), `GET /rekap`, `GET /export`, `GET /rekap/export`, `POST /report/print`, `POST /report/csv`, `POST /rekap/report/print`, `POST /rekap/report/csv` | Eligible RM = `deleted_at IS NULL`, both modes; `is_others` no longer filters | `inventory:rm-issuance:read` / `:export` | BR1, BR3 |
| `PUT /api/app/inventory/issuance/rm` (bulk save) | Inactive: accepts any non-deleted RM. Active: 409 `RM_ISSUANCE_DISABLED` | `inventory:rm-issuance:write` | BR2, BR3 |
| `POST /api/app/inventory/issuance/rm/lock` | Active: 409 `RM_ISSUANCE_DISABLED` (lock and unlock) | `inventory:rm-issuance:lock` | BR3 |
| `POST /api/app/inventory/issuance/rm/import/preview`, `POST /api/app/inventory/issuance/rm/import/execute` | Inactive: any non-deleted RM barcode is valid. Active: 409 `RM_ISSUANCE_DISABLED` | `inventory:rm-issuance:import` | BR2, BR3 |
| `GET /api/app/forecast/rm`, `GET /api/app/forecast/rm/:rm_slug`, report and CSV | `sales_history[]` items add `rm_issuance: number` and `bom_usage: number`; `actual_sales = rm_issuance + bom_usage`. Report and CSV keep `actual_sales` only | `forecast:rm:read` | BR8–BR11 |
| RM run (`forecast/rm/run`, queued) | Usage per BR8 (inactive) or BOM only (active); no request change | existing | BR9, BR11, BR13 |

Paths checked against `inventory/issuance/rm/issuance.route.ts`, `rm/import/import.route.ts`, `forecast/rm/rm-forecast.route.ts`, and `auth/auth.route.ts:23`.

## Error cases

| Code | Status | When |
|---|---|---|
| `RM_ISSUANCE_DISABLED` | 409 | An RM Issuance write while FG Forecast is active (BR3) |
| `RM_NOT_FOUND` | 404 | The RM is missing or deleted (unchanged) |
| `PERIOD_NOT_CLOSED` | 400 | The period is the current month or later (unchanged, BR7) |
| `ISSUANCE_LOCKED` | 409 | A locked row (unchanged) |

`RM_NOT_FORECASTABLE` is no longer thrown: `is_others` no longer decides eligibility.

## Contract changes

| Schema (`@erp/shared`) | Change | Compatibility |
|---|---|---|
| `packages/shared/src/forecast/rm/rm-forecast.schema.ts` → `forecastRmSalesHistorySchema` | Add `rm_issuance`, `bom_usage` (numbers, required) | Additive for readers; the API and web ship together |
| `packages/shared/src/auth/auth.schema.ts` | Add the `/api/auth/me` response schema part `features: { rm_issuance_enabled: boolean }`; the web `ResponseMeDTO` uses it instead of a local field | Additive |
