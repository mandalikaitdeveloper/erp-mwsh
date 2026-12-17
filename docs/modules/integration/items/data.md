# Integration API on items (S11) — Data

No table, column, index, constraint, or migration. ADR 0029 does not apply: no integration table holds an `fg_id`
(`integration_stock_documents.lines` is JSON with codes). Rules: [README](README.md#business-rules).

## Sources per path

| Path | Before | After | Key |
|---|---|---|---|
| Catalog FG feed and page | `finish_goods` + `finish_good_categories`, `finish_good_sizes`, `units` | `items` (`type = 'FG'`) + `item_categories`, `finish_good_sizes`, `units` | `items.sku` (unique over FG and RM) |
| Catalog filter options | `finish_good_categories`, `finish_good_sizes` | `item_categories`, `finish_good_sizes` | slug, size |
| Outlet stock | `fg_stocks` GOOD of the current month + `finish_goods` | `item_stock_balances` (`outlet_id`, GOOD and RETURN) + `items` (`type = 'FG'`) | `(item_id, outlet_id, stock_condition)` unique |
| Stock document lookup | `finish_goods.code` (Trash accepted) | `items.sku`, `type = 'FG'`, `deleted_at IS NULL` | SKU |
| Stock document post | `fg_stocks`, `stock_movements` (old ledger) | `item_stock_balances`, `item_stock_movements` through `postItemStockEntries` | see below |
| Stock document header | `integration_stock_documents` | unchanged | `(client_id, document_id)` unique |
| Managed outlet | `integration_stock_locations` (`removed_at IS NULL`) | unchanged; also read by the item outlet writers | `outlet_id` |

Indexes in use: `items_type_updated_at_live_idx` (feed full mode and page), `items (type, deleted_at, status,
updated_at)`, the SKU and name trigram indexes (`search`), `item_stock_balances (item_id, outlet_id, stock_condition)`
unique. The outlet stock list without `fg_codes` reads the balances of one outlet: the planner uses the outlet unique
key prefix only through `item_id`; the plan checks the query plan on the development data and adds no index unless the
plan shows a sequential scan over all balances (`backend-database`, no speculative index).

## Movement of a stock document line (BR11, BR14)

| Column | Value |
|---|---|
| `item_id`, `item_type` | the FG item of the SKU, `FG` |
| `outlet_id`, `warehouse_id` | the outlet of `location.code`, null |
| `stock_condition` | `RETURN` for kind `refund`; `GOOD` for every other kind |
| `qty` | the line `qty` (signed delta); a zero line writes no movement |
| `movement_type` | `IN` for a positive delta, `OUT` for a negative one (the ledger derives it) |
| `reason` | the kind |
| `actor` | `integration:<client code>` |
| `posting_group_id` | a new UUID per line (user Q11): two lines of one SKU and condition in one document would break the unique `(posting_group_id, item_id, outlet_id, stock_condition)` |
| `idempotency_scope` | `integration:<client id>`: 12 + 36 = 48 characters, because `integration_clients.id` is a Prisma `uuid()` text of 36 characters (`schema.prisma` `IntegrationClient.id @default(uuid())`); column `VarChar(64)` (`ItemStockMovement.idempotency_scope`). The old path uses the same scope on `stock_movements` today |
| `idempotency_key` | the line `movement_id`, lowercase |
| `request_hash` | the document request hash (64 hex characters; column 64) |
| document links (`condition_document_id`, …) | null; the one-document CHECK allows none |

The header keeps one `posting_group_id` of its own (column unique, not null). It names no movement after S11. The link
from a header to its movements is `(idempotency_scope, idempotency_key)` = `(integration:<client id>, lines[].movement_id)`.

`movement_id` uniqueness per client (BR14): the unique `item_stock_movements (idempotency_scope, idempotency_key)`
guards the new ledger. The old ledger gets no new row after S11, so a read of `stock_movements` with the same scope
before the post is enough for the old ids.

## Old rows

`finish_goods`, `fg_stocks`, and `stock_movements` rows of integration documents stay as they are until S12 (BR18,
ADR 0029). The integration readers do not read them. Replays of documents applied before S11 read only the header.
