> History: the pair (FG with a paired RM) is removed in S12. This file describes the old behavior (status `removed`). See [`docs/modules/item/release/`](../../item/release/README.md).

# Paired FG stock — API

Status: implemented ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md))

No new endpoint. The FG setting is on the FG edit endpoint ([FG api](../../inventory/fg/api.md#paired-fg-stock-setting)).

## Changed responses

| Endpoint | Permission | Change | Status |
|---|---|---|---|
| `GET /api/app/forecast/rm` (Master RM and the Recommendation groups) | `forecast:rm:read` | Each RM row adds an optional `paired_fg_stock` object, present only when README PS1 applies: paired FG code, RM stock, FG stock (after the multiplier). `current_stock` becomes their sum (PS3, PS7) | implemented |
| `GET /api/app/forecast/rm/:rm_slug` (RM detail, Work Order dialog source) | `forecast:rm:read` | The same field and sum | implemented |
| `GET /api/app/forecast/rm/export`, `GET /api/app/forecast/rm/planning/report`, `POST /api/app/forecast/rm/report/csv` and `/report/print` | `forecast:rm:read` | The stock column is the sum; no new column | implemented |

The schema lives in `packages/shared/src/forecast/rm/`. The backend re-exports it. Additive only (H06).
