# Item master baseline: Integration API

Task T0 of `docs/plans/2026-11-15-item-master.md` (AC8, IM-INT-C01). These files record the
Integration API responses before the item master change. T19 compares the new responses with them.

- Base commit: `56cf3460c` (schema and code before T1).
- Database: the test slot `flamboyan_item_master_be_test`, migrated by the orchestrator (O3) to the base commit schema.
- Capture date: 2026-11-15. Business month at capture: 2026-11 (Asia/Jakarta).

## Files

| File | Endpoint | Parameters |
|---|---|---|
| `catalog-finished-goods-full.json` | `GET /api/integration/v1/catalog/finished-goods` | full sync, `take=100`, every page |
| `catalog-finished-goods-incremental.json` | same | `updated_since=2026-10-15T00:00:00.000Z`, `take=100` |
| `catalog-outlets-full.json` | `GET /api/integration/v1/catalog/outlets` | full sync, `take=100` |
| `catalog-outlets-incremental.json` | same | `updated_since=2026-10-15T00:00:00.000Z` |
| `outlet-stock.json` | `GET /api/integration/v1/outlets/:code/stock` | each live outlet: paged (`take=100`) and `fg_codes` = the first 100 live FG codes |
| `stock-document.json` | `POST /api/integration/v1/stock-documents` | no read path: the route has only `POST /`. Its effect shows in `outlet-stock.json` |
| `purchase-order-list.json` | `GET /api/integration/v1/purchase-orders` | every PO category scope, `take=100` |
| `purchase-order-detail.json` | `GET /api/integration/v1/purchase-orders/:po_number` | each listed PO, every PO category scope |

Format:
- The values are the service output as wire JSON: dates in ISO 8601, keys sorted at every depth.
- A file holds every page of a list in `items`, and the page count in `pages`.
- `server_time` is replaced with `"<server_time>"`. It is the only clock value of a response.
- An error is stored as `{ "error": { status, code, message } }` and does not stop the capture.

## Fixture dataset

The seed calls `resetDatabase()` (`src/test/setup.ts`), deletes every outlet (the reset keeps
them), and writes these rows with Prisma. Every code starts with `IMB-`. A raw SQL update then
sets each `created_at` and `updated_at` that a response shows to a fixed value.

| Rows | Values |
|---|---|
| Masters | units `imb-pcs`, `imb-gr`; FG category `imb-edp`; FG size 9100; RM categories `imb-oil`, `imb-pack`; `forecast_settings.fg_forecast_active = true` |
| FG | `IMB-FG-01` ACTIVE (WOMEN), `-02` FAVOURITE (MEN), `-03` PENDING, `-04` DISCONTINUE, `-05` NEW_LAUNCHING, `-06` ACTIVE Others, `-P` ACTIVE paired with `IMB-RM-P` and `count_fg_stock_in_rm_planning = true`, `-T` in Trash (2026-10-25). Unit `imb-pcs`. `updated_at`: 01 → 10-02, 02 → 10-20, 03 → 10-21, 04 → 10-05, 05 → 10-22, 06 → 10-03, P → 10-18, T → 10-25 |
| RM | `IMB-RM-01` (gr, oil, min stock 50), `-02` (pcs), `-P` (pcs, paired with `IMB-FG-P`), `-O` Others (gr), `-T` in Trash |
| Outlets | `IMB-OUT-1` RETAIL with phone, address, coordinates; `IMB-OUT-2` ONLINE; `IMB-OUT-T` in Trash. `updated_at` 2026-10-04 |
| Outlet stock (current business month) | OUT-1: FG-01 GOOD 12, FG-01 REJECT 3, FG-02 GOOD 0, FG-04 GOOD −2, FG-T GOOD 5; FG-03 GOOD 7 in the previous month. OUT-2: FG-P GOOD 4 |
| Suppliers | `IMB-SUP-L` LOCAL; `IMB-SUP-F` LOCAL fragrance. Warehouse `imb-wh-rm` (RAW_MATERIAL) |
| Purchase orders | `imb-po-01` ORDERED `PO-202610-IMB1` (RM-01 100; RM-02 50, 10 cancelled); `imb-po-02` PARTIALLY_RECEIVED `PO-202610-IMB2` (RM-P 20, no receipt); `imb-po-03` DRAFT without a number; `imb-po-04` RECEIVED `PO-202610-IMB4` |

The RM Recommendation baseline uses the same seed (`../../../forecast/rm/fixtures/item-master-baseline/`).

Limit: outlet stock reads the current business month. The seed writes the outlet stock rows in
the month of the seed run. A capture in a later month on the same seed gives empty stock pages.

## Regenerate

The scripts are scratch files under `/tmp/item-master/` and are not committed (plan T0).

1. Point `apps/api/.env.test` at a `_test` database at the base commit schema.
2. `bun /tmp/item-master/seed-baseline-fixtures.ts --env-file apps/api/.env.test` (resets the test database, then seeds).
3. `bun /tmp/item-master/capture-baseline.ts <out dir> --env-file apps/api/.env.test`.
4. Copy `<out dir>/integration/*.json` to this folder.

The capture opens every database session with `default_transaction_read_only=on` and calls only
read service functions. It refuses a database without `_test` in its name, unless
`BASELINE_ALLOW_DATABASE` equals that name (the read-only run on a copy of production).
Two captures of one seed, and captures of two seeds, were byte-identical on 2026-11-15.
