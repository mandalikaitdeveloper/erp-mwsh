# Outlet Sales Safety Stock — Read-only (Stage 1)

## 0. Meta

- Base: `/api/app/outlet/sales/safety-stock`; source: `src/modules/application/outlet/safety-stock/`.
- Contract: `packages/shared/src/outlet/safety-stock/safety-stock.schema.ts`; BE re-export, FE direct import.
- Spec: `docs/superpowers/specs/2026-10-09-outlet-sales-safety-stock-design.md`. Plan: `docs/superpowers/plans/2026-10-09-outlet-sales-safety-stock.md`.
- Tests: `src/test/outlet/safety-stock/` (weeks, calculation, service with DB, routes).
- Storage: existing `OUTLET_JSON_STORAGE_DIR`; reads `sales/YYYY-MM.json` only. No Prisma model, migration, env or cache.

## 1. Endpoints

| Method | Path | Permission | Success |
| --- | --- | --- | --- |
| GET | `/sales/safety-stock` | `outlet:sales:read` | 200 detail per outlet × FG |
| GET | `/sales/safety-stock/summary` | `outlet:sales:read` | 200 summary per FG, all outlets |

Read-only. No body, no mutation, no `logActivity`. Responses send `Cache-Control: no-store`.

Detail and summary share a Redis sliding window of 30 requests/minute per trusted
connection IP, after permission checks and before file reads. Exhaustion returns
429 `RATE_LIMIT_EXCEEDED`; retry after the window expires. No temporary ban or
automatic client retry. Users behind one proxy/NAT share its budget. No cache or
capacity guarantee; multiple IPs can still generate aggregate load.

Postman: `Outlet → Sales Safety Stock` detail/summary requests. Browser checklist:
`docs/testing/outlet-sales-safety-stock-fe-uit.md` (not executed; user declined).
BARDAT is not read. Reuses the Sales read permission; no new permission key.

## 2. Query

| Field | Rule |
| --- | --- |
| `month`, `year` | required; 1–12 and 2000–2100 |
| `service_level` | one of `80, 85, 90, 95, 97.5, 98, 99, 99.5, 99.9`; default `80` |
| `status` | comma-separated `FGStatus` values; default `ACTIVE,FAVOURITE`; must not be empty |
| `category_slug` | comma-separated FG category slugs (max 50, no duplicates); optional |
| `include_others` | `true` or `false`; default `true` |
| `outlet_code`, `product_code`, `search` | optional, trimmed; blank means absent. `outlet_code` has no effect on summary |
| `page`, `take` | default `1` and `50`; `take` max `100` |
| `sortBy`, `order` | optional sort key (see §5); `order` `asc` or `desc`, default `asc` |

Service level is the only Z input. The backend maps it to Z from the fixed table; a free Z is not accepted.

## 3. Calculation

Weeks are Monday–Sunday. A week belongs to the month that contains its Thursday, so a
month owns 4 or 5 weeks and every day lands in exactly one week. Example: October 2026
owns 28 Sep–4 Oct, 5–11, 12–18, 19–25 Oct, and 26 Oct–1 Nov. November 2026 owns 2–8, 9–15,
16–22, 23–29 Nov; 30 Nov belongs to December.

For each outlet × FG pair with at least one Sales row in the owned weeks:

```
total_sales      = Σ weekly totals
weekly_average   = total_sales / n           (n = 4 or 5)
std_dev          = sqrt( Σ (w − weekly_average)² / (n − 1) )   sample SD
safety_stock     = ROUND(std_dev × Z)        no rounding before the final ROUND
buffer_weeks     = safety_stock / weekly_average   (null when average is 0)
```

Summary per FG: `safety_stock = Σ ROUND(std_dev_outlet × Z)`, `total_sales = Σ total_sales_outlet`,
`sales_to_stock_ratio = total_sales / safety_stock` and `buffer_percentage = safety_stock / total_sales × 100`,
each only when both sides are positive, otherwise `null`.

Flags that do not change the numbers:

- `insufficient_history`: fewer than 3 weeks with quantity > 0 (`MIN_ACTIVE_WEEKS`, a provisional threshold pending approval).
- `weeks[].incomplete`: the week ends after today (Asia/Jakarta), or it needs a neighbor month file that is absent.

Neighbor month files are read only when an owned week crosses the boundary.

## 4. Reconciliation

`calendar_month_sales` is the filtered sum of the selected month's file. `counted_week_sales` is the
filtered sum of rows inside the owned weeks. `delta = counted − calendar`. A non-zero delta is
expected at month boundaries (for example, 30 Nov is in the calendar file but counted in December).

## 5. Sorting

Status groups come first: `ACTIVE`/`FAVOURITE`, then `NEW_LAUNCHING`, then `DISCONTINUE`/`PENDING`.
Within a group, `sortBy` (default `product_code`), then outlet code (detail) and product code.
Null values sort last regardless of `order`.

Detail keys: `product_code`, `outlet_code`, `total_sales`, `weekly_average`, `standard_deviation`,
`safety_stock`, `buffer_weeks`. Summary keys: `product_code`, `total_sales`, `safety_stock`,
`sales_to_stock_ratio`, `buffer_percentage`. A key that belongs to the other endpoint falls back to
`product_code`, and the response `query` echo shows the effective value.

## 6. Response

Both endpoints return `month`, `year`, `service_level`, `z_value`, `weeks`, `revisions`, `has_data`,
`data`, `total`, `page`, `take`, `reconciliation`, `excluded_unknown_products`, and `query` (echo).
Detail adds `excluded_unknown_outlets`. Shapes are defined in the shared contract and validated before sending.

- `has_data: false`: the selected month has no file. `data` is empty, `total` is 0, and every revision is `null`.
- `excluded_unknown_*`: outlets or FG codes that are missing from master or soft-deleted. They are excluded and counted, not guessed.

## 7. Errors

| Status | Trigger |
| --- | --- |
| 200 | Snapshot valid, selected month absent (`has_data: false`), or filter with no results |
| 401 | Not authenticated |
| 403 | Missing `outlet:sales:read` |
| 422 | Invalid query (level, month, empty status, bad list, etc.) |
| 502 | Storage integrity failure (corrupt, duplicate, wrong-period file). Sanitized; no path or stack in the body |

## 8. Known differences from legacy

Legacy `forecast/safety-stock` (HEAD `894a786`) uses 4 fixed weeks (days 1–28) and drops days 29–31.
This module keeps all days by the Thursday rule, so results for the same month can differ by design.
No numeric parity is claimed. Legacy filters products by hard-coded type slugs; this module filters by
`status`, `category_slug`, and `include_others`, because the FG model here has no product-type field.

## 9. Open decisions

- `MIN_ACTIVE_WEEKS = 3` is a provisional threshold, not yet approved.
- Excluding unknown outlets and soft-deleted FG is a design choice (legacy has no equivalent rule).
- Stage 2 (display in Forecast FG, and whether the sum affects Need Produce) is a separate spec.
