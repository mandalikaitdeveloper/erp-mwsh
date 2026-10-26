# Outlet Stock — Read-only FG Stock per Outlet

## 0. Meta

- Base: `/api/app/outlet/stock`. Source: `src/modules/application/outlet/stock/`.
- Contract: `packages/shared/src/outlet/stock/stock.schema.ts`. The BE file re-exports it. The FE imports it directly.
- Spec: `docs/superpowers/specs/2026-10-15-outlet-inventory-view-design.md`.
- Plan: `docs/superpowers/plans/2026-10-15-outlet-inventory-view.md`.
- Tests: `src/test/outlet/stock/` (helpers, service with the test DB, routes).
- Prisma models: `FGStock` (`fg_stocks`), `Outlet`, `FinishGood`, `FinishGoodCategory`, `FinishGoodSize`, `Unit`. No schema change and no migration.

This sub-module shows the FG stock of each outlet as of a month. It reads the existing
`fg_stocks` table. It does not write data.

## 1. Endpoints

| Method | Path | Permission | Success |
| --- | --- | --- | --- |
| GET | `/stock` | `outlet:stock:read` | 200 paginated summary, one row per active outlet |
| GET | `/stock/:slug` | `outlet:stock:read` | 200 detail of one active outlet: summary and FG rows |

- Both routes are read-only. There is no body, no mutation, no `logActivity`, and no `$transaction`.
- Both routes send `Cache-Control: no-store`.
- Summary and detail share one Redis sliding window of 30 requests per minute per account (namespace `outlet-stock`). The account is the subject of a valid Bearer token. The limiter falls back to the connection IP only for a request without a valid token, but `authenticate` rejects such a request with 401 before it gets to these routes. The limiter runs after the permission check and before validation. When the budget is used, the routes return 429 `RATE_LIMIT_EXCEEDED`. There is no temporary block.
- `outlet.route.ts` mounts `/stock` before `/:slug`. Thus an outlet with the slug `stock` cannot open at `GET /outlet/:slug`. The same risk exists for `sales` and `bardat`.
- `outlet:stock:read` is a new permission key ("Lihat stok FG per outlet"). A user with this key sees the stock of all outlets.
- `outlet:read` does not give access to these routes.
- Postman: folder `Outlet → Stock` (`Outlet Stock Summary`, `Outlet Stock Detail`).

## 2. Query

Summary (`QueryOutletStockSchema`):

| Field | Rule |
| --- | --- |
| `search` | Optional. Trimmed, maximum 100 characters. A blank value is absent. Matches outlet `code` or `name` (ILIKE, literal text). |
| `type` | Optional `OutletType`: `RETAIL`, `ONLINE`, or `POPUP`. |
| `period_month` | Optional `YYYY-MM`. The default is the current business month (Asia/Jakarta, #140). A future month is accepted. |
| `page`, `take` | Default `1` and `25`. `take` maximum is `100`. |
| `sortBy` | `code` (default), `name`, `sku_count`, `total_qty`, `last_updated_at`. |
| `sortOrder` | `asc` (default) or `desc`. |

Detail (`ParamOutletStockSchema` and `QueryOutletStockDetailSchema`):

| Field | Rule |
| --- | --- |
| `:slug` | Required `Outlet.slug`. Trimmed, minimum 1 character. |
| `search` | Optional. Trimmed, maximum 100 characters. Matches FG `code` or `name` (ILIKE, literal text). |
| `period_month` | Same rule as the summary. |
| `include_zero` | `true` or `false` as URL text. The default is `false`. |
| `page`, `take` | Default `1` and `25`. `take` maximum is `100`. |
| `sortBy` | `code` (default), `name`, `qty`, `updated_at`. |
| `sortOrder` | `asc` (default) or `desc`. |

The schemas use `zQueryNumber`, `zQueryBool`, and `zDate`. There is no `z.coerce.*`.

## 3. Response

Summary: `PaginatedResponse<ResponseOutletStockDTO, QueryOutletStockDTO>`, that is
`{ items, total, page, take, query }`. The `query` value echoes the validated query.

| Field | Type | Meaning |
| --- | --- | --- |
| `slug`, `code`, `name` | string | Outlet identity. The URL uses `slug`. |
| `type` | `OutletType` | Outlet type. |
| `sku_count` | integer ≥ 0 | Number of FG with as-of qty > 0. |
| `total_qty` | integer | Sum of as-of qty for FG with qty > 0. |
| `last_updated_at` | Date or `null` | `MAX(updated_at)` of all as-of rows of the outlet, for all qty values. `null` when the outlet has no row. |

Detail: `ResponseOutletStockDetailDTO`.

| Field | Meaning |
| --- | --- |
| `outlet` | `{ slug, code, name, type }` of the outlet. |
| `period_month` | The month that the service used, as `YYYY-MM`. |
| `summary` | `{ sku_count, total_qty, last_updated_at }`. Same rules as the summary row. `search` and `include_zero` do not change it. |
| `items[]` | `fg_slug`, `fg_code`, `fg_name`, `category_name`, `size`, `unit_name`, `qty`, `updated_at`. `category_name`, `size`, and `unit_name` can be `null`. |
| `total`, `page`, `take` | `total` counts the rows that match `search` and `include_zero`. |

The responses do not include internal IDs (`Outlet.id`, `FinishGood.id`, `location_id`), `deleted_at`, or `updated_by`.

## 4. Errors

| Status | Trigger |
| --- | --- |
| 200 | Success, also for an outlet or a period without stock rows |
| 401 | No token or a token that is not valid |
| 403 | The user does not have `outlet:stock:read`, or the account is not `ACTIVE` |
| 404 | Detail only: the outlet does not exist or is in the trash. Message: "Outlet tidak ditemukan" |
| 422 | Query or param is not valid (`validate`, `apps/api/src/lib/validator.ts`) |
| 429 | More than 30 requests per minute from one account to summary and detail together (`RATE_LIMIT_EXCEEDED`) |
| 500 | A `total_qty` sum is larger than `Number.MAX_SAFE_INTEGER`. The service stops instead of returning a wrong number. |

## 5. Data rules

- **As-of P:** for each `(fg_id, location_id)`, the service reads the newest `fg_stocks` row with `period_month <= P`. A row after P is not read.
- **P:** the first day of `period_month` in UTC. If `period_month` is absent, P is the first day of the current business month (Asia/Jakarta).
- **FG:** only rows of FG with `finish_goods.deleted_at IS NULL` count. The FG status is not filtered.
- **Outlet:** only outlets with `outlets.deleted_at IS NULL` show. A trashed outlet returns 404 on the detail route.
- **Balance limits:** `good_qty`, `reject_qty`, `physical_qty`, and `available_qty` are sums. They use `FGStockBalanceQuantitySchema`: an integer from 0 to `Number.MAX_SAFE_INTEGER`, without the 1,000,000,000 command cap.
- **Location:** `fg_stocks.location_id` is polymorphic. The service reads only rows where `location_id` is an outlet ID. Warehouse rows never show in an outlet row.
- **Counts:** qty 0 and negative qty do not count in `sku_count` and `total_qty`. Outlets without stock show `sku_count = 0`, `total_qty = 0`, `last_updated_at = null`.
- **Detail rows:** if `include_zero = false`, rows with qty ≤ 0 do not show. If `include_zero = true`, they show.
- **Sort:** `sortBy` maps to constant `Prisma.sql` fragments. The tie-breaker is `o.code ASC` (summary) or `f.code ASC` (detail). `last_updated_at` sorts with `NULLS LAST`. Sort and pagination occur in SQL.
- **Totals:** `SUM(qty)` is `bigint` in SQL. The service changes it to a JSON number after a safe-integer check.
- **SQL:** all queries are tagged `$queryRaw` templates with parameters. There is no `$queryRawUnsafe`. The service escapes `%`, `_`, and `\` in `search`.
- **Indexes:** `fg_stocks @@index([period_month, location_id, fg_id])` and the existing `outlets` indexes support the read. No new column is filtered or sorted.
- **Accuracy:** the stock is as accurate as the last monthly import or adjust. It is not real-time data.

## 6. Testing

| File | Scope |
| --- | --- |
| `src/test/outlet/stock/stock.utils.test.ts` | `resolvePeriodMonth`, `formatPeriodMonth`, `likePattern` |
| `src/test/outlet/stock/stock.service.test.ts` | `list` and `detail` on the test DB: as-of, rows after P, warehouse rows, deleted FG, trashed outlet, zero and negative qty, sort with pagination, int4 overflow |
| `src/test/outlet/stock/stock.routes.test.ts` | 401, 403, 200 with a `safeParse` of the shared schema, `Cache-Control: no-store`, 422, 404, 429, a year below 0100, and the `/:slug` mount order |

Run from `apps/api`: `NODE_ENV=test bun test --serial src/test/outlet/stock`.

## 7. Cross-references

- FE contract: [frontend-integration.md](./frontend-integration.md)
- Parent module: [Outlet](../README.md)
- FG stock in Inventory (not imported by this sub-module): `src/modules/application/inventory/fg/stock/`
