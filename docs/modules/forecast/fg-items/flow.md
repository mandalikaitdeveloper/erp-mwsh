# Forecast FG on items — Flows

Status: planned. The forecast states (DRAFT, ADJUSTED, FINALIZED), the run queue, its Redis lock
`forecast:run:global:lock`, and the period advisory lock (`forecast.period-lock.shared.ts:13-35`) do not change (BR8).
Only the source of the planned items, their sales, and their stock change.

## Run (POST `/api/app/forecast/run`)

```mermaid
sequenceDiagram
    actor P as Planner
    participant W as apps/web
    participant A as apps/api
    participant Q as worker (BullMQ, forecast run)
    participant D as Postgres
    P->>W: Run (period, horizon, item_id?)
    W->>A: POST /forecast/run
    A->>A: requirePerm forecast:run, validate, lock NX (global run)
    A->>Q: enqueue {request with item_id?, actor}
    A-->>W: 202 job id
    Q->>D: period advisory lock per month
    Q->>D: eligible FG items: type FG, status ACTIVE, deleted_at NULL (BR1)
    Q->>D: lock forecast_groups, items, item param rows FOR UPDATE (ORDER BY item_id)
    Q->>D: sales: item_issuances SUM(qty) per item and month, all channels (BR2)
    Q->>D: stock: live GOOD balance at live Warehouses (BR3)
    Q->>D: outlet safety: outlet sales code = item SKU (BR9)
    Q->>D: write forecasts and fg_safety_stocks rows keyed by item_id; FINALIZED rows unchanged
    Q->>A: release lock in finally
```

| Step | Old (FG) | New (FG item) | Rule |
|---|---|---|---|
| Eligible set | `finish_goods` with ACTIVE or FAVOURITE | `items` type FG, ACTIVE, not in Trash | BR1 |
| Row lock | `finish_goods fg … FOR UPDATE OF fg`; params `ORDER BY p.fg_id` (`forecast.run.shared.ts:769-784`) | `items … FOR UPDATE`; params `ORDER BY p.item_id` | BR8 |
| Sales history | `fg_issuances` | `item_issuances` with `item_type = 'FG'`, summed over channels; quantity `Decimal(18,2)` read as a number | BR2 |
| Stock | GOOD `fg_stocks` row of the start month, Warehouses and outlets (`forecast.stock.shared.ts`) | live GOOD balance (`readItemStockBalances`, `lib/item-stock-ledger.ts:255`) summed over live Warehouses; outlets excluded; the same value for every start month | BR3, ADR 0023 |
| Prodev history seed | `prodev_sales_copies` by `fg_id` | not read until S9 | README ID3 |
| Others | `finish_goods.is_others` | `items.is_others` | BR11 |
| Category rules | FG category name and slug | item category name and slug | BR17 |
| Map keys | `fg_id|year|month` (`forecast.run.shared.ts:407,668`) | `item_id|year|month` | BR4 |
| Written rows | `fg_id` set | `item_id`, `item_type = 'FG'` set; `fg_id` NULL | BR4 |

Old FG rows are never read, locked, or written by the run, by reset, by finalize, or by history clear (BR5). Finalize
and unfinalize of a period change item rows only.

## Forecast Group on the FG item

```mermaid
sequenceDiagram
    actor E as Item editor (with forecast keys)
    participant W as apps/web Builder
    participant A as apps/api item/fg
    participant D as Postgres
    E->>W: step Forecast: group, role, z, lead time, safety %
    W->>A: POST /item/fg or PUT /item/fg/:id with forecast fields
    A->>A: requirePerm item:fg:write; forecast fields → also forecast:read + forecast:settings, else 403
    A->>D: $transaction: item write; param row upsert by item_id; group attach with version check (409 on mismatch)
    A->>A: logActivity
    A-->>W: 201 / 200
```

- The group attach reuses the rules of `inventory/shared/fg-group.shared.ts:45-114`, keyed by `item_id`: version
  check with `updateMany where {id, version}`, refuse an item that is in another group (409), and a history row.
- A create without forecast fields still writes a parameter row with the defaults (AC19b), so the run and Settings
  see the item.
- The FG item import runs the same rules per row in its worker. A filled forecast cell without the keys is a preview
  row error (AC18).

## Settings group save

Unchanged steps (`settings.service.ts:658-830`), keyed by `item_id`: version check, detach non-members (item rows
only), attach members (live FG items only, 422 otherwise), member params by `unnest(...)` on `item_id`, history row
with `item_id`, `sku`, `name`. Old FG member rows keep their `forecast_group_id`; they never count, show, or detach.

## Integration `forecast-groups`

Read only. GROUP sections list item param rows with a group; UNGROUPED lists live FG items without a group. The
member slug is built at read time (BR14). The S0.1 baseline test is saved before the service changes (BR15).

## Cross-module effects

| Module | Effect in S8 | Until |
|---|---|---|
| `forecast/rm` (FG_BOM mode, BOM projection, anchor groups) | reads old FG rows by `fg_id`; no new item rows reach it; the screens show old data or nothing | S3b |
| `forecast/discontinue` | reads old FG data; not moved | S9 |
| `prodev` (options, projection, recommendation, forecast) | reads old FG params and groups; Prodev groups on `forecast_groups` stay valid | S9 |
| `inventory/fg` | loses forecast fields (BR13); its clean step still checks old FINALIZED rows by `fg_id` | S12 |
| `outlet` upload | imports `recipeKeys` from the removed recipe feature; the import moves to a local key or goes | S8 (plan task) |
