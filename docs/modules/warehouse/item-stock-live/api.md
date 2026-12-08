# Item stock live balance — API

Status: implemented on branch `feature/live-stock` (records 2026-12-01; designed by ARC 2026-12-01). Plan: [2026-12-01-item-stock-live](../../../plans/2026-12-01-item-stock-live.md) (approved 2026-12-01). This file is the delta of the parent
[item stock api.md](../item-stock/api.md). An endpoint, rule, or error that this file does not name keeps the parent.

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/warehouse/stock/`; was `.../item-stock/`) and the
route files in `apps/api/src/modules/application/warehouse/stock/` (was `.../item-stock/`). Base path `/api/app/warehouse/stock` (was `/api/app/warehouse/item-stock`; changed on 2026-12-08 by the stock module refactor, [plan](../../../plans/2026-12-08-stock-module-refactor.md); read `item-stock` in a path of this file as `stock`, and the tab `/:slug/item-stock` as `/:slug/stock`);
`{T}` is `fg` or `rm`; `read` and `write` are the keys of the type (parent api.md → Keys).

Contract compatibility (H06): breaking. The month fields leave the Daftar, the tab, the adjust, and the reports, and
Ringkasan changes shape. The only consumer is `apps/web/src/features/warehouse/item-stock/` (now `features/warehouse/stock/`), changed in the same branch
after the contract lock (flow §6.2). No integration client reads these routes.

## Endpoints

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/{T}` | Daftar of the live balance. The query loses `period_month`; the response loses `period_month` and `last_balance` (README BR5) | `read` | 200 | 401, 403, 422, 429 | planned (changed) |
| GET | `/{T}/summary` | Ringkasan as a stock movement report of a month range (README BR7, BR15) | `read` | 200 | 401, 403, 422, 429 | planned (changed) |
| GET | `/{T}/:itemId/card` | Kartu Stok of one item at one Warehouse and one condition (README BR16–BR18) | `read` | 200 | 401, 403, 404, 422, 429 | planned (new) |
| POST | `/{T}/adjust` | The body loses `period_month`; the movement time is the posting time (README BR4). The response movement has `created_at` in place of `period_month` | `write` | 201, 200 (replay) | 400, 401, 403, 404, 409, 413, 422, 429 | planned (changed) |
| POST | `/{T}/report/csv`, `/{T}/report/print` | The report `query` loses `period_month` (README BR13) | `read` | 200 | as the parent | planned (changed) |
| POST | `/{T}/summary/report/csv`, `/{T}/summary/report/print` | The columns of the movement report (README BR13) | `read` | 200 | as the parent | planned (changed) |
| GET | `/api/app/warehouse/:slug/item-stock` | Tab "Stok" of the live balance. The query loses `period_month`; the response loses `period_month`. The rows keep `item_id` for the Kartu Stok link | `warehouse:stock:read` + Warehouse scope | 200 | 401, 403, 404, 422, 429 | planned (changed) |
| GET | `/{T}/locations` | unchanged | `read` | 200 | as the parent | exists |

Route order: `/{T}/:itemId/card` is the only path with a parameter in `stock.route.ts`. It goes after every static path
(`/locations`, `/summary`, `/report/*`, `/adjust`), so `summary` never matches `:itemId`. `:itemId` is the item `id`
(`z.guid()`, as the adjust body `item_id`); a value that is not a GUID answers 422.

## Request rules

- **Month range** (Ringkasan, Kartu Stok): `period_month` and `period_month_to`, `YYYY-MM` (`PeriodMonthSchema`).
  Both default to the current Asia/Jakarta month. `period_month_to` is at least `period_month`; the range is at most 12
  months (422 with the parent message). A month after the current month answers 422 ("Bulan tidak boleh melewati bulan
  ini"): the report has no future balance.
- **Daftar and tab query**: the parent fields without `period_month`. The schemas are strict for the body only; a query
  ignores an unknown key, so an old link with `period_month` still loads (ui.md → URL state).
- **Adjust body**: `item_id`, `location_slug`, `mode`, `qty`, `reason`, `idempotency_key`. The strict body refuses
  `period_month` and any other unknown field with 422 (README AC4, AB3).
- **Kartu Stok query**: `location_slug` (optional), `stock_condition` (`GOOD`, `HOLD`, `REJECT`; default `GOOD`),
  `period_month`, `period_month_to`, `page`, `take` (1–100, default 25), in `withListWindow` (ADR 0013). Without
  `location_slug` the service picks the default Warehouse (flow.md → Kartu Stok).
- **Summary query**: `search`, `period_month`, `period_month_to`, `page`, `take`, `sortBy` (`sku`, `name`), `sortOrder`,
  in `withListWindow`.

## Response shapes (names only)

| Endpoint | Top-level fields |
|---|---|
| Daftar | `items[]` (`item_id`, `sku`, `name`, `balances[]` (`location_slug`, `good_qty`, `hold_qty`, `reject_qty`, `total_qty`), `good_qty`, `hold_qty`, `reject_qty`, `total_qty`), `locations[]`, `total`, `page`, `take` |
| Ringkasan | `items[]` (`item_id`, `sku`, `name`, `opening_qty`, `in_qty`, `out_qty`, `closing_qty`, `available_qty`), `period_month`, `period_month_to`, `total`, `page`, `take` |
| Kartu Stok | `item` (`id`, `sku`, `name`), `locations[]` (`slug`, `name`), `location` (`slug`, `name`) or null, `stock_condition`, `period_month`, `period_month_to`, `summary` (`opening_qty`, `in_qty`, `out_qty`, `closing_qty`), `items[]` (`id`, `created_at`, `movement_type`, `reason`, `actor`, `in_qty`, `out_qty`, `balance_qty`), `total`, `page`, `take` |
| Tab | the parent shape without `period_month` |
| Adjust | `movement` (`id`, `item_id`, `location_slug`, `created_at`, `movement_type`, `qty`, `qty_before`, `qty_after`), `replayed` |

`actor` is the email of the account that posted, as the opname list shows `created_by` (`stock-opname.shared.ts:174`).
`created_at` is an ISO instant; the web shows it in Asia/Jakarta. `location` is null only when the item has no balance
row at any live Warehouse; `items[]` is then empty and `summary` holds zeros.

## Behavior rules

- **Ringkasan** (README BR7, BR15, flow.md → Reads): Saldo Awal is the balance at the start of `period_month`; Saldo
  Akhir is the balance at the end of `period_month_to`, or the live balance when it is the current month. Masuk and Keluar
  come from the movements in the range, netted per posting group and item, so a condition change adds nothing. Tersedia
  is GOOD at live STANDARD Warehouses at the end of the range. Every row holds Saldo Awal + Masuk − Keluar = Saldo Akhir.
- **Kartu Stok** (README BR16, BR17, BR18): the item must be live and of the route type, else 404
  `STOCK_ITEM_NOT_FOUND`. A `location_slug` that is not a live Warehouse with a balance row of the item answers 404
  `STOCK_LOCATION_NOT_FOUND`. The rows are the movements of the key in the range, oldest first. `balance_qty` is the
  running balance: Saldo awal plus the signed movements up to the row.
- **No Warehouse scope** on the `/{T}` routes, the Kartu Stok included (README BR18). The tab keeps its scope.
- **Rate limits**: the Kartu Stok shares the read limit of Daftar, Ringkasan, and the tab (60 per minute per account).
- **Reports**: the Ringkasan report has the columns `sku`, `name`, `opening`, `in`, `out`, `closing`, `available`
  (the keys of `ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS`), and the cap of 50,000 rows of the parent.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 404 | `STOCK_ITEM_NOT_FOUND` | Kartu Stok of a missing, trashed, or other-type item | planned |
| 404 | `STOCK_LOCATION_NOT_FOUND` | Kartu Stok `location_slug` without a balance row of the item at a live Warehouse | planned |
| 422 | `VALIDATION_ERROR` | range over 12 months, a month after the current month, `period_month_to` before `period_month`, `period_month` in the adjust body, `:itemId` not a GUID | planned |

The other errors of the parent stay.
