# Forecast FG Top 6 Groups — API

Status: implemented ([plan](../../../plans/2026-12-05-forecast-group-top6.md)). Paths use the `/api/app` prefix. No new endpoint and no new
permission key. Every change is additive.

| Method | Path | Consumer | Permission | Success |
| --- | --- | --- | --- | --- |
| GET | /forecast | Forecast FG list | `forecast:read` | 200 |
| POST | /forecast/report/print | Forecast FG print | `forecast:read` | 200 |

## GET /forecast

Each row of `ResponseForecastSchema` gets `forecast_group_rank`: a positive integer or `null`.

- The rank is the position of the row's group among the groups with total sales M−1 greater
  than 0, ordered by total sales descending, then `name_key`, then `id` (BR1, BR2). M−1 is
  the anchor period minus one month, the same sales source as the list order
  (`groupSalesJoin`).
- `null` when the row has no group, or when its group has sales M−1 of 0 or no sales.
- The rank is computed over every group of the tab and period, before search, status filter,
  sort, and paging (BR3). Rows of one group always carry the same rank.
- The Others tab (`is_others`) returns `null` for every row: its list does not compute group
  sales (out of scope).
- `ResponseForecastGroupMembershipSchema` does not change, so the FG master response
  (`inventory/fg`) keeps its shape.

## POST /forecast/report/print

Follows the `model_used` pattern (`docs/modules/forecast/model-label/api.md`):

- The print request accepts three optional projection keys in `columns`:
  `forecast_group_id`, `forecast_group_name`, and `forecast_group_rank`. Each needs `fg_name` in
  the same request. One cell holds one primitive value, and every row key must match a
  response column (`packages/shared/src/report/report.schema.ts:28`, `:48-53`), so each value
  is its own column.
- With a key, the response `columns` list that key, and each row carries its value:
  `forecast_group_id` and `forecast_group_name` as a string or null, `forecast_group_rank` as a
  positive integer or null (same rule as the list). The renderer reads these values in the
  name cell and adds no physical column.
- Without these keys, the response keeps the current strict shape.

These routes reject the three keys and keep their shape:

- `POST /forecast/report/csv`
- `POST /forecast/others/report/print`
- `POST /forecast/others/report/csv`

The row cap, the selection checks, and the status codes stay the same.
See [acceptance criteria](README.md#acceptance-criteria).
