# Outlet Stock — Frontend Integration

Shared contract: `@erp/shared/outlet/stock/stock.schema`. There is no local wire mirror.
Permission: `PERMISSIONS.outlet.stockRead` (`outlet:stock:read`).

| Export | Use |
| --- | --- |
| `QueryOutletStockSchema`, `QueryOutletStockDTO` | Search params of `/outlet/stock` and the summary request |
| `ResponseOutletStockSchema`, `ResponseOutletStockDTO` | One summary row |
| `ParamOutletStockSchema`, `ParamOutletStockDTO` | `:slug` of the detail request |
| `QueryOutletStockDetailSchema`, `QueryOutletStockDetailDTO` | Search params of the stock card on `/outlet/$slug` |
| `ResponseOutletStockDetailSchema`, `ResponseOutletStockDetailDTO` | Detail body |
| `OUTLET_STOCK_SORT_KEYS`, `OUTLET_STOCK_DETAIL_SORT_KEYS` | Sort options |

Field rules, defaults, and data rules are in [README.md](./README.md) §2, §3, and §5.

## Endpoints

| FE route | API GET | Read key | Status codes |
| --- | --- | --- | --- |
| `/outlet/stock` | `/outlet/stock` | `outlet:stock:read` | 200, 401, 403, 422, 429 |
| `/outlet/$slug` (stock card) | `/outlet/stock/:slug` | `outlet:stock:read` | 200, 401, 403, 404, 422, 429 |
| `/outlet/$slug` (info card) | `/outlet/:slug` (existing) | `outlet:read` | 200, 401, 403, 404 |

The summary body is `PaginatedResponse<ResponseOutletStockDTO, QueryOutletStockDTO>`.
The detail body is `ResponseOutletStockDetailDTO`. Response dates are ISO strings on the wire; `zDate` changes them to `Date`.

## Service and query keys

The plan (Task 9) sets these names. The FE track owns the source in `apps/web/src/features/outlet/stock/`.

- `stock.service.ts`: `list(query)` calls `apiFetch` on `/outlet/stock`. `detail(slug, query)` calls `/outlet/stock/${encodeURIComponent(slug)}`. Both functions parse the body with the shared schema. If the body is not valid, they throw `ApiClientError(502, ...)`.
- `stock.queries.ts`: `OUTLET_STOCK_QUERY_ROOT = ["outlet-stock"]`.
  - `outletStockQueries.list(accountScope, query)` uses the key `["outlet-stock", accountScope, "list", query]`.
  - `outletStockQueries.detail(accountScope, slug, query)` uses the key `["outlet-stock", accountScope, "detail", slug, query]` and `retry: false`.
- `use.stock.ts`: `useOutletStockList(query)`, `useOutletStockDetail(slug, query, enabled)`, `useOutletStockSummaryTableState`, `useOutletStockDetailTableState`. The hooks use `skipToken` when the user does not have `outlet:stock:read`.
- `stock-access.ts`: `shouldFetchOutletStock({ canInfo, canStock, deletedAt })` decides if the detail stock query runs.

This scope is read-only. WRITE and ACTION hooks are N/A. There is no cache invalidation after a mutation, because there is no mutation.

## Permission and trash matrix on `/outlet/$slug`

The route guard accepts `outlet:read` or `outlet:stock:read` (any of). `GET /outlet/:slug` returns an outlet in the trash. `GET /outlet/stock/:slug` returns 404 for an outlet in the trash.

| User permission | Info card | Stock card |
| --- | --- | --- |
| `outlet:read` only | Shows, with the badge "Di trash" | Does not render (`<Can>`) |
| `outlet:stock:read` only | Does not render | Stock query returns 404 → one not-found page state |
| Both | Shows, with the badge "Di trash" | Stock query does not run (`deleted_at != null`). The card shows "Stok tidak tersedia untuk outlet di trash." |

If the user has both permissions and the outlet is active, but the stock query returns 404, the stock card shows "Outlet tidak ditemukan." The info card stays.
A super admin has both permissions.

## Edge cases

- Change of a filter or of `period_month` resets `page` to 1. The query key changes with `period_month`, so each month has its own cache entry.
- `search` is literal text. `%` and `_` do not act as wildcards.
- `include_zero` goes on the URL as `true` or `false`. Other values return 422.
- Summary and detail share 30 requests per minute per account (the subject of the Bearer token). If the API returns 429 `RATE_LIMIT_EXCEEDED`, wait for the window before you try again. Do not retry in a loop.
- Both routes send `Cache-Control: no-store`.
- `last_updated_at = null` means that the outlet has no stock row as of the month.
- The stock is as accurate as the last monthly import or adjust. Show "Update terakhir" from `last_updated_at`.

## UIT

Browser evidence: [outlet inventory view — visual evidence](../../../../../../docs/superpowers/reviews/evidence/outlet-inventory-view/README.md).

- The evidence covers spec §6.3, with all permission × trash combinations.
- It also covers spec §7: summary, detail with stock rows 25, 0 and -3, the qty 0 switch, the 375 px layout, and the stock-only header.
- The runs used the dev database read-only, with one temporary permission change that was restored.
- They also used a fixture on `flamboyan_test`, which was removed after each run.
