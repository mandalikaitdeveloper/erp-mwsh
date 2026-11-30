# Issuance mode — API

Status: implemented ([2026-11-30-issuance-forecast-eligibility](../../../plans/2026-11-30-issuance-forecast-eligibility.md))

No new endpoint. Every change is additive to an existing response, or adds a rejection. Paths
checked against `inventory/issuance/rm/issuance.route.ts`, `inventory/issuance/rm/import/import.route.ts`,
`forecast/rm/rm-forecast.route.ts`, `forecast/rm/run/run.route.ts`, and `modules/auth/auth.route.ts:23`.

## Auth

| Method and path | Change | Permission | Consumer | Rules |
|---|---|---|---|---|
| `GET /api/auth/me` | `account.features.rm_issuance_enabled: boolean` = `fg_forecast_active === false`; no settings row → `false` | authenticated | shell bootstrap, settings save refetch | BR5 |

Login and refresh responses do not carry the flag; the web reads it only from `/api/auth/me`.

## RM Issuance (`/api/app/inventory/issuance/rm`)

Eligible RM in both modes: `deleted_at IS NULL`. `is_others` never filters.

| Method and path | Change | Permission | Consumer | Rules |
|---|---|---|---|---|
| `GET /` (list) | eligible RM; `search` matches the name or the barcode (case-insensitive contains, as Master RM `rm.service.ts:94-95`) | `inventory:rm-issuance:read` | list page, RM picker | BR1, AC29 |
| `GET /rekap` | eligible RM; same `search` | `inventory:rm-issuance:read` | rekap page | BR1 |
| `GET /export`, `GET /rekap/export` | eligible RM; format unchanged (BARCODE, QTY) | `inventory:rm-issuance:export` | legacy service export (compatibility only) | BR1 |
| `POST /report/print`, `/rekap/report/print` | eligible RM; format unchanged | `inventory:rm-issuance:read` (`issuance.route.ts:23`, `:37`) | print buttons | BR1 |
| `POST /report/csv`, `/rekap/report/csv` | eligible RM; format unchanged | `inventory:rm-issuance:export` (`:30`, `:44`) | CSV buttons | BR1 |
| `PUT /` (bulk save) | inactive: any eligible RM; active: 409 `RM_ISSUANCE_DISABLED` | `inventory:rm-issuance:write` | dialog Catat | BR2, BR3 |
| `POST /lock` (`action` lock \| unlock) | active: 409 `RM_ISSUANCE_DISABLED` | `inventory:rm-issuance:lock` | dialog Kunci | BR2, BR3 |
| `POST /import/preview` | inactive: any eligible barcode is valid; active: 409 | `inventory:rm-issuance:import` | import page | BR2, BR3 |
| `POST /import/execute` | active: 409 | `inventory:rm-issuance:import` | import page | BR3 |
| `GET /import/status/:import_id` | a mode rejection in the worker gives `state: "failed"`, `failedReason: "RM_ISSUANCE_DISABLED"` (other failures keep `IMPORT_FAILED`) | `inventory:rm-issuance:import` | import progress panel | BR3 |

## Forecast RM

| Method and path | Change | Permission | Consumer | Rules |
|---|---|---|---|---|
| `GET /api/app/forecast/rm` | `sales_history[]` items add `rm_issuance`, `bom_usage`; `actual_sales = rm_issuance + bom_usage`; active mode drops Others RM outside every BOM-eligible recipe (also with `is_others=true`) | `forecast:rm:read` | Forecast RM list | BR8–BR11 |
| `GET /api/app/forecast/rm/:rm_slug?month&year[&horizon]` | same parts; active mode: an excluded Others RM → 404 | `forecast:rm:read` | no web consumer found; compatibility | BR11 |
| `GET /api/app/forecast/rm/planning/report` | JSON rows of the same list; same parts and scope | `forecast:rm:read` | planning report screen | BR8–BR11 |
| `POST /api/app/forecast/rm/report/print`, `/report/csv` | values from BR8; columns unchanged (total only) | `forecast:rm:read` | print and CSV buttons | BR10 |
| `GET /api/app/forecast/rm/export` | both modes unchanged: legacy row-per-month CSV (no usage column) and `export_mode=table` (column `sales-history` = `actual_sales` total, `rm-planning.report.shared.ts:145-151`) | `forecast:rm:read` | export button | BR10 |
| RM run (`POST /api/app/forecast/rm/run` → 202, `GET /api/app/forecast/rm/run/:jobId` → 200; `rm-forecast.route.ts:62`, `run.route.ts:23-27`, web `rm.service.ts:93-94`) | request and status contract unchanged. Global run: an RM with anchor usage 0 (an excluded Others RM in active mode included) is listed in `result.skipped_rms`. Targeted run of such an RM: 202, then the status answers 200 with `state: "failed"` and the existing generic `error` (the service throws `BadRequestError` at `rm-forecast.run.shared.ts:304`; a missing RM keeps its `NotFoundError`) | `forecast:rm:run` | Run dialog (inactive mode only) | BR9, BR11, BR13 |

## RBAC

| Method and path | Change | Permission | Consumer | Rules |
|---|---|---|---|---|
| `PUT /api/app/rbac/roles/:id/permissions` (`role.route.ts:20-27`) | request and response unchanged; while RM Issuance is off the server keeps the role's current `inventory:rm-issuance:*` keys and ignores submitted ones (flow.md → Role editor) | `system:role:manage` | role editor `PermissionsDialog` | BR4 |

## Error cases

| Code | Status | When |
|---|---|---|
| `RM_ISSUANCE_DISABLED` | 409 | An RM Issuance write while FG Forecast is active (BR3) |
| `RM_NOT_FOUND` | 404 | The RM is missing or deleted (unchanged) |
| `PERIOD_NOT_CLOSED` | 400 | The period is the current month or later (unchanged, BR7) |
| `ISSUANCE_LOCKED` | 409 | A locked row (unchanged) |

`RM_NOT_FORECASTABLE` is no longer thrown.

## Contract changes

| Schema (`@erp/shared`) | Change | Compatibility |
|---|---|---|
| `packages/shared/src/forecast/rm/rm-forecast.schema.ts` → `forecastRmSalesHistorySchema` | add `rm_issuance`, `bom_usage` (numbers, optional in the schema; the API always fills them) | additive (contract lock rule: new response fields are optional, `feature-plan` rule 2, L212) |
| `packages/shared/src/forecast/rm/rm-forecast.schema.ts` → `ResponseForecastRmSchema` | add optional `is_others` (BR15: the web hides the Run action on an Others RM row) | additive |
| `packages/shared/src/auth/auth.schema.ts` | new `ResponseAuthMeSchema` with an optional `account.features.rm_issuance_enabled` (the API always fills it; the web treats a missing value as `false`); the backend parses its `me` result with it; the web `ResponseMeDTO` comes from it instead of `features/auth/auth.schema.ts:43` | additive |
