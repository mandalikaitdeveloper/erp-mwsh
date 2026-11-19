# Sales Analytics — API

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/forecast/sales-analytics/`) and the route file
`apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.route.ts`, mounted
at `/sales-analytics` in `forecast.route.ts`. This file names endpoints, permissions, and error
cases; it copies no Zod fields. Error envelope: `apps/api/docs/ERROR_HANDLING.md`. Rules:
[README.md](README.md).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/forecast/sales-analytics` | Paged FG rows of the tab: months with qty and MoM, total; `periods` of the window (BR1–BR7, BR9–BR11). Consumer: `ui.md` table | `forecast:read` | 200 | 401, 403, 422 | implemented |
| GET | `/api/app/forecast/sales-analytics/summary` | Monthly totals of the tab with MoM (BR8). No search, sort, or page. Consumer: `ui.md` cards and footer | `forecast:read` | 200 | 401, 403, 422 | implemented |
| GET | `/api/app/forecast/sales-analytics/channels` | Every issuance channel: code, name, active flag (BR6, D1). Consumer: `ui.md` channel filter | `forecast:read` | 200 | 401, 403 | implemented |
| POST | `/api/app/forecast/sales-analytics/report/csv` | CSV of the tab, scope `ALL` or `SELECTED` by `fg_slug` (BR12). Consumer: Export, CSV Terpilih | `forecast:read` | 200 `text/csv` | 400, 401, 403, 409, 413, 422, 429 | implemented |
| POST | `/api/app/forecast/sales-analytics/report/print` | Table report JSON for print, same scope (BR12). Consumer: Print | `forecast:read` | 200 | 400, 401, 403, 409, 413, 422, 429 | implemented |

All query validation uses the default status 422 of `validate(...)` (`apps/api/src/lib/validator.ts:10`).
The report POSTs keep the 16 MiB body limit (`docs/modules/table-reports.md`).

## List query (shared by list, summary, and the report `query`)

| Param | Values | Default | Used by |
|---|---|---|---|
| `tab` | `all`, `hampers` | `all` | list, summary, reports |
| `start_year`, `start_month`, `end_year`, `end_month` | year 2020–2099, month 1–12; all four or none; end ≤ latest closed period; 1–24 months (BR5) | none → BR4 window | list, summary, reports |
| `channel_codes` | comma-separated codes, 1–100, unique, each 1–40 characters; every code must exist (BR6) | none → all channels | list, summary, reports |
| `search` | 1–100 characters; FG name or code, case-insensitive | none | list, reports |
| `sort_by` | `total_quantity`, `fg_name`, `fg_code` (BR10) | `total_quantity` | list, reports |
| `sort_order` | `asc`, `desc` | `desc` | list, reports |
| `page`, `take` | page ≥ 1; take 1–100 (D10) | 1, 25 | list only |

The query schema is strict: an unknown key gets 422.

## Response

| Endpoint | Data (names) |
|---|---|
| list | `PaginatedResponse` (`packages/shared/src/types.ts:1-7`, D10): `items[]`, `total`, `page`, `take`, `query`, plus `periods[]` (`year`, `month`). Each item: `fg_slug`, `fg_code`, `fg_name`, `category_name` (null when the FG has no category), `fg_size` (null), `unit_name` (null), `months[]` (`year`, `month`, `quantity`, `percentage` or null, `trend`), `total_quantity` |
| summary | `periods[]`; `summary[]`: `year`, `month`, `quantity`, `previous_quantity`, `difference`, `percentage` or null, `trend` |
| channels | `data[]`: `code`, `name`, `is_active` |
| report print | `ResponseTableReportSchema.safeExtend({ periods, total_row })`, as the FG issuance report (`packages/shared/src/inventory/issuance/fg/issuance.schema.ts:121`). `rows` holds FG rows only (≤ 50,000, `total === rows.length`); `total_row` holds the TOTAL ALL cells |
| report csv | FG rows, then one TOTAL ALL line |

`trend` is `UP`, `DOWN`, or `STABLE` (BR7). `percentage` is rounded to one decimal on the server.

## Report columns

Fixed keys: `fg_code`, `fg_name`, `category_name`, `fg_size`, `unit_name`, then per period
`qty_<yyyy>_<mm>` and `mom_<yyyy>_<mm>`, then `total_quantity`. A `columns` request may name a
subset. An unknown static key fails the shared schema with 422. A period key outside the
resolved window gets 400 (`docs/modules/table-reports.md` → Errors).
Cell types: `qty_*` and `total_quantity` integers; `mom_*` a number with one decimal, or null
(CSV: empty cell; print: "—"); text cells string or null.
The TOTAL ALL row has `fg_code` = "TOTAL ALL FG" or "TOTAL ALL HAMPERS" and the BR8 totals.

Each report handler writes one activity log row after the service succeeds (S02, S18). Both
report POSTs run behind `rateLimiter` 30 per minute per account (S15).

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 422 | `VALIDATION_ERROR` | Range over 24 months, start after end, end after the latest closed period, partial period, `take` > 100, `sort_by` or column outside the whitelist, unknown key | implemented |
| 422 | `VALIDATION_ERROR` | `channel_codes` names a code that does not exist (service check) | implemented |
| 400 | `BAD_REQUEST` | Report FG rows over 50,000 (`assertReportSize`, `apps/api/src/lib/table-report.ts:4-6`), or a period column outside the resolved window | implemented |
| 429 | `RATE_LIMIT_EXCEEDED` | More than 30 reports per minute per account (`apps/api/src/middleware/rate.limit.ts:163`; the limiter is off under `NODE_ENV=test`, `:110`) | implemented |
| 409 | `CONFLICT` | A `SELECTED` slug is outside the current tab scope or filter (`assertSelectedMembership`, `table-report.ts:10-15`) | implemented |
| 413 | `PAYLOAD_TOO_LARGE` | Report body over 16 MiB | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-16 | New `packages/shared/src/forecast/sales-analytics/` contract and five endpoints | no (additive) | [2026-11-16-forecast-sales-analytics](../../../plans/2026-11-16-forecast-sales-analytics.md) |
