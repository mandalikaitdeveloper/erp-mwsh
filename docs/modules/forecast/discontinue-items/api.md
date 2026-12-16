# Forecast Discontinue on items (S9b) — API

Base path `/api/app/forecast/discontinue`. Source of truth after the contract lock: `@erp/shared`
(`packages/shared/src/forecast/discontinue/`) and the route files. Permissions, body limits, the 400 validation status
of these routes (`discontinue.route.ts:21-35`, `material.route.ts:23-25`; the sign-off routes keep the 422 default of `validate`, `sign-off/sign-off.route.ts:13-20`), the export limiter, and the sign-off routes stay.

## Contract rule

- An item is named by `item_id` (UUID), as in rm-items api → Contract rule. A row of the FG view, a `breakdown[]`
  entry, and a material row carry `item_id`, `sku`, `name`; a material also `item_type` and `uom`.
- `fg_item_id` is used only where the request names the FG item of an anchor: the path params `/fg/:fg_item_id/loss`
  and `/anchors/:fg_item_id`, and the anchor save body (`fg_item_id`, `anchor_item_id`). It replaces `fg_slug`;
  `anchor_item_id` replaces `anchor_rm_slug`.
- `anchor` becomes `{ item_id, sku, name, uom, quantity, equivalent_fg, valid }` (so an invalid anchor still shows); `recipe_rms` becomes
  `recipe_materials`; `skipped[]` becomes `{ item_id, sku, code }`; the CSV `selected_ids` hold item UUIDs.
- `fg_code`, `fg_name`, `rm_code`, `rm_name`, `rm_slug`, `fg_slug`, and the `in_qc` field leave (ID2, ID6). Report
  column keys `rm_code`, `rm_name` → `sku`, `name`; `in_qc` leaves the report keys. Sort keys of the material list:
  `sku`, `name`, `total_need`, `recommendation`.
- The anchor quantity rule stays (> 0, ≤ 999,999,999, at most 6 decimals); its unit is the anchor item's stock unit (BR4).
- The Work Order save body stays `{ month, year, idempotency_key }` (strict; the server computes the rows).
- Skip code `RM_PERIOD_FINALIZED` → `ITEM_PERIOD_FINALIZED` (BR9).
- Breaking for the web only (H06).

## Endpoints (changed)

| Method | Path | Change | Permission | Status |
|---|---|---|---|---|
| GET | `/fg` | DISCONTINUE FG items with a counted item recipe line (BR1, BR2); sort `sku`, `name` | `forecast:rm:read` | implemented |
| GET | `/fg/:fg_item_id/loss` | renamed from `/fg/:fg_slug/loss`; loss per material item (BR6, BR7); 404 for an unknown or non-FG item | `forecast:rm:read` | implemented |
| PUT | `/anchors` | body `fg_item_id`, `anchor_item_id`, quantity, month, year (BR4) | `forecast:rm:adjust` | implemented |
| DELETE | `/anchors/:fg_item_id` | renamed | `forecast:rm:adjust` | implemented |
| GET | `/materials` | rows per material item (BR8) | `forecast:rm:read` | implemented |
| POST | `/materials/work-orders` | item Work Orders source DISCONTINUE (BR9) | `forecast:rm:workorder-write` | implemented |
| POST | `/materials/report/csv` | columns and `selected_ids` per Contract rule | `forecast:rm:read` | implemented |
| GET, POST | `/sign-off`, `/sign-off/revoke` | unchanged routes; content over item Work Orders (BR13) | `forecast:rm:read`, `forecast:rm:finalize` | implemented |
| POST | `/sign-off/approver`, `/sign-off/approver/revoke` | unchanged routes | any `purchase:po:{fragrance,local,import}:candidate-approve` | implemented |

## Changes in other modules

| Endpoint or reader | Change | Breaking (H06) | Status |
|---|---|---|---|
| Purchase candidates: `candidates.open-work-orders.shared.ts:20` (list, approvers), `candidates.service.ts:175,201` (bulk approve), `:401-402` (`work_order_source` per row, no correction on DISCONTINUE), `:540` (add-to-draft scope) | open to DISCONTINUE item Work Orders with the label "Discontinue" (BR11) | no (values) | implemented |
| Forecast RM General readers and `approveItemWorkOrder` (`forecast/rm/rm-forecast.service.ts:441-454`) | read and approve GENERAL item Work Orders only (BR10; S9a data → Reference check) | no | implemented |
| Item RM notes `PUT /api/app/forecast/rm/notes/:item_id`, `GET …/history` | no change; the Discontinue screen calls them (BR12) | no | implemented |
| Sign-off content (`forecast/internal/sign-off/sign-off-content.shared.ts`, DISCONTINUE part) | item Work Orders only, `wo.item_id IS NOT NULL` (BR13) | no | implemented |
| Item permanent delete `HAS_FORECAST_SQL` (`item/item-trash.service.ts:188`) | counts `discontinue_anchors.item_id` and `.anchor_item_id` | no | implemented |

## Records

The path and field renames above update the Postman collection (`module-documentation` → ERP records) in the records task of the plan.
