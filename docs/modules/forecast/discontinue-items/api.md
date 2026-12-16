# Forecast Discontinue on items (S9b) — API

Base path `/api/app/forecast/discontinue`. Source of truth after the contract lock: `@erp/shared`
(`packages/shared/src/forecast/discontinue/`) and the route files. Permissions, body limits, the export limiter, and
the sign-off routes stay.

## Contract rule

- An item is named by `item_id` (UUID), as in rm-items api → Contract rule. `fg_slug` → `fg_item_id`,
  `anchor.rm_slug` / `anchor_rm_slug` → `anchor_item_id`, `recipe_rms` → `recipe_materials`.
- Rows carry `item_id`, `sku`, `name`, and for a material `item_type` and `uom`. `fg_code`, `fg_name`, `rm_code`,
  `rm_name`, `rm_slug`, `fg_slug`, and the `in_qc` field leave (ID2, ID6). Report column keys `rm_code`, `rm_name` →
  `sku`, `name`.
- The anchor quantity rule stays (> 0, ≤ 999,999,999, at most 6 decimals); its unit is the anchor item's stock unit (BR4).
- Skip code `RM_PERIOD_FINALIZED` → `ITEM_PERIOD_FINALIZED` (finalized item period, BR9).
- Breaking for the web only (H06).

## Endpoints (changed)

| Method | Path | Change | Permission | Status |
|---|---|---|---|---|
| GET | `/fg` | DISCONTINUE FG items with a counted item recipe line (BR1, BR2); sort `sku`, `name` | `forecast:rm:read` | planned |
| GET | `/fg/:fg_item_id/loss` | renamed from `/fg/:fg_slug/loss`; loss per material item (BR6, BR7) | `forecast:rm:read` | planned |
| PUT | `/anchors` | body `fg_item_id`, `anchor_item_id`, quantity, month, year (BR4) | `forecast:rm:adjust` | planned |
| DELETE | `/anchors/:fg_item_id` | renamed | `forecast:rm:adjust` | planned |
| GET | `/material` | rows per material item (BR8); sort `sku`, `name`, `total_need` | `forecast:rm:read` | planned |
| POST | `/material/work-orders` | rows by `item_id`; item Work Orders source DISCONTINUE (BR9) | `forecast:rm:workorder-write` | planned |
| POST | `/material/report/csv` | columns per Contract rule | `forecast:rm:read` | planned |
| GET, POST | `/sign-off`, `/sign-off/revoke`, `/sign-off/approver[/revoke]` | unchanged routes; content over item Work Orders (BR13) | unchanged | planned |

## Changes in other modules

| Endpoint or reader | Change | Breaking (H06) | Status |
|---|---|---|---|
| Purchase candidates | Discontinue item Work Orders are candidates with label "Discontinue" (BR11) | no (values) | planned |
| Forecast RM General readers | exclude DISCONTINUE item Work Orders (BR10; the existing `generalWorkOrderSql` filter) | no | planned |
| Item RM note endpoints | no change; the Discontinue screen calls them (BR12) | no | planned |
