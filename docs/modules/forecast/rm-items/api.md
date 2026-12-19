# RM Recommendation on items — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/forecast/rm/`,
`packages/shared/src/forecast/sign-off/`) and the route files under `apps/api/src/modules/application/forecast/rm/`.
This file lists the endpoints that change, their permissions, and their error cases. Error envelope and codes:
`apps/api/docs/ERROR_HANDLING.md`.

Status: S3b-1 implemented on `feature/item-s3b-rm-recommendation` ([plan S3b-1](../../../plans/2026-12-09-item-s3b1-rm-recommendation.md), PR #856); S3b-2 implemented on `feature/item-s3b2-rm-engine` ([plan S3b-2](../../../plans/2026-12-10-item-s3b2-rm-engine.md)). Every path, method, and permission key stays, except the rows marked "renamed" or "removed". No new
permission key (BR20). Mount: `/api/app/forecast/rm` (`forecast.route.ts:46`).

## Contract rule (BR19)

- An item is named by `item_id` (UUID) in each request body, query, and path. It replaces `rm_slug`, `rm_slugs`, and
  `selected_rm_slugs`, which become `item_id`, `item_ids` (max 500), and `selected_item_ids`.
- A response row names the item with `item_id`, `sku`, `name`, `item_type` (`FG` or `RM`), and `uom` (the item unit
  name). It replaces `rm_slug`, `rm_code`, `rm_name`.
- Fields that leave `ResponseForecastRmSchema` (L516): `in_qc_quantity` (BR8), `stock_last_balance` (BR8),
  `paired_fg_stock` (ID5). `ResponseRmPlanningSchema.anchor` leaves (BR12). Every other field keeps its name and
  meaning on item rows. `lead_time` and `moq` come from the preferred `item_suppliers` row (`lead_time`, `min_buy`);
  `z_value`, `safety_percentage`, and `total_need_horizon` from the item parameter row (defaults without a row, as today).
- `open_po_quantity`, `open_po_monthly`, `work_order_po_gaps`, and `prodev_reservation` stay in the wire. Since S4,
  `open_po_quantity` sums the open item PO lines (po-qc-items BR17; implemented). S12e (release BR23, implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md))): `open_po_monthly`
  and `work_order_po_gaps` come from the item PO lines too, with the queries of `main` (`fetchOpenPoMonthlyMap`: open
  quantity per `po_date` month in the window of `OPEN_PO_HISTORY_MONTHS` before and `OPEN_PO_HORIZON_MONTHS` after the
  anchor; `fetchWorkOrderPoGapMap`: approved GENERAL Work Order months whose allocated PO quantity, minus cancelled, is
  above 0 and differs from the Work Order quantity), in the item unit through the frozen line factor (`itemUnitQuantitySql`).
- S12e (release BR24, implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md))): with FG Forecast active, `sales_history` and `recipe_safety_stock_avg` hold the BOM usage
  (FG item issuance × item recipe line, BR23 without the RM issuance), as the `main` source `BOM_ONLY`. They are display
  fields in this mode: the planning step still sets `effective_safety_stock`, `net_stock`, `available_stock`, and
  `recommendation_quantity` from the BOM need (`rm-planning.read.shared.ts:123-128`), so no planned value changes.
- The detail adds `note` (the list already holds it); additive, no client breaks (release Q52).
- `sortBy: "code"` becomes `sortBy: "sku"`. `category_slugs` lists item category slugs.
- The shared constant `KERTAS_TESTER_SKU_PREFIXES = { FG: "KT", RM: "KA-" }` lives in `packages/shared/src/forecast/rm/`
  (BR11). The excluded SKU list `EXCLUDED_FORECAST_SKUS = ["FO-ALK"]` moves next to it (BR17).
- Report column keys `rm_code`, `rm_name` become `sku`, `name`; `in_qc` leaves (`rm-planning.schema.ts:24-29`).
- Breaking for the web app only. The web app changes in the same PR (H06). No integration endpoint reads this module.

## Recommendation (`rm-forecast.route.ts`)

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/`, `/export` | item rows only (BR1, BR3); identity per Contract rule; stock per BR8; query `temporary_view` stays (BR18) | `forecast:rm:read` | 200 | 401, 403 | implemented (S3b-1) |
| GET | `/:item_id` | renamed from `/:rm_slug`; detail of a planned item | `forecast:rm:read` | 200 | 401, 403, 404 | implemented (S3b-1) |
| GET | `/:item_id/model-history`, `/:item_id/open-po` | renamed from `/:rm_slug/…`. S12e (release BR23): `/open-po` lists the open item PO lines of the item whose `po_date` is in the queried month, with the columns, filter (open quantity above 0), and order of `main` (`po_date`, `po_number_sort`, line id); quantities and `uom` in the line unit as on `main` | `forecast:rm:read` | 200 | 401, 403, 404 | implemented (S3b-1); S12e `/open-po` lines implemented ([plan](../../../plans/2026-12-19-item-s12e-parity-fixes.md)) |
| GET | `/planning/report`, POST `/report/print`, `/report/csv` | `selected_item_ids`; columns per Contract rule; `temporary_view` stays | `forecast:rm:read` | 200 | 401, 403, 422 | implemented (S3b-1) |
| GET | `/workorders`, `/workorder/:item_id/history` | item Work Orders only; allocation info keeps `rm_slug` only on old rows (none for items until S4) | `forecast:rm:read` | 200 | 401, 403, 404 | implemented (S3b-1) |
| PUT | `/workorder` | body `item_id` replaces `rm_slug`; GENERAL Work Order of an item (BR13) | `forecast:rm:workorder-write` | 200 | 401, 403, 404, 409, 422 | implemented (S3b-1) |
| DELETE | `/workorder/:item_id` | renamed from `/workorder/:rm_slug` | `forecast:rm:workorder-write` | 200 | 401, 403, 404, 409 | implemented (S3b-1) |
| POST | `/workorder/:item_id/approve` | new (user, 2026-12-09, CODE review fe r1): approves the GENERAL Work Order of an item from the Recommendation, the same rules as the Purchase candidate approve (wo-signature BR12, BR25); body `RequestPurchaseRmCandidateApproveSchema`, response `ResponsePurchaseRmCandidateWorkOrderSchema` (reused, no new schema) | any of `purchase:po:{fragrance,local,import}:candidate-approve`; the service requires the key of the item's purchase bucket (BR10 group without the TESTER override); `forbidActAs` | 200 | 401, 403, 404, 409, 422 | implemented (S3b-1) |
| PUT, DELETE | `/workorder/:item_id/correction` | new (same decision): saves or clears the recommendation correction of an item (wo-signature BR29); bodies `RequestPurchaseRmCandidateCorrectionSchema` / `RequestPurchaseRmCandidateCorrectionDeleteSchema`, responses reused | any of `purchase:po:{fragrance,local,import}:candidate-correction`; the service requires the key of the item's bucket | 200 | 401, 403, 404, 409, 422 | implemented (S3b-1) |
| PUT | `/planning/override` | body `item_id` | `forecast:rm:adjust` | 200 | 401, 403, 404, 409, 422 | implemented (S3b-1) |
| DELETE | `/planning/override/:item_id` | renamed | `forecast:rm:adjust` | 200 | 401, 403, 404 | implemented (S3b-1) |
| PATCH | `/planning/visibility` | `item_ids` | `forecast:rm:adjust` | 200 | 401, 403, 404, 422 | implemented (S3b-1) |
| PATCH | `/planning/horizon`, `/total-need-horizon` | `item_ids` / `item_id`; writes `total_need_horizon` of the item parameter row (used by both modes) | `forecast:rm:adjust` | 200 | 401, 403, 404, 422 | implemented (S3b-1) |
| PATCH | `/manual-update`, `/safety-ratio`, `/safety-percentage` | body `item_id` / `item_ids`; item `rm_forecasts` rows and the parameter row (BR25); an extra `z_value` is ignored | `forecast:rm:adjust` | 200 | 401, 403, 404, 409, 422 | implemented (S3b-2) |
| PATCH | `/bulk-reset` | `item_ids`; item rows only; an unknown, Trash, or Others id is counted in `skipped_count` (no 404, as on `main`); 409 `WORK_ORDER_HAS_PURCHASE_ALLOCATIONS` when a Work Order of the period has a PO allocation | `forecast:rm:adjust` | 200 | 401, 403, 409, 422 | implemented (S3b-2) |
| DELETE | `/reset/:item_id` | renamed from `/reset/:rm_slug`; item rows only | `forecast:rm:adjust` | 200 | 401, 403, 404, 409, 422 | implemented (S3b-2) |
| PATCH | `/finalize`, `/unfinalize`; DELETE `/period` | no wire change; touch item rows only | `forecast:rm:finalize` / `unfinalize` | 200 | unchanged | implemented (S3b-1) |

## Run (`run/run.route.ts`) — S3b-2

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/run` | S3b-1 (until S3b-2): answers 409 `RM_ENGINE_NOT_ON_ITEMS` before any enqueue; the worker refuses a queued job without a write | `forecast:rm:run` | 409 | 401, 403, 409 | removed (S3b-2) |
| POST | `/run` | body `item_id?` replaces `rm_slug?`; plans items per BR22–BR24; FG Forecast active → 409 `RM_RUN_FG_FORECAST_ACTIVE`, nothing enqueued (new, AC33; `main` ran in FG mode); the worker and each run chunk check the mode again and write nothing when it turned active | `forecast:rm:run` | 202 | 401, 403, 404, 409, 422 | implemented (S3b-2) |
| GET | `/run/:jobId` | result field `skipped_rms` renamed `skipped_items` (SKUs); `processed_rm_count` and `skipped_rm_count` keep their names and count items; an item whose SKU cannot be read is counted only, and the success message names that count | `forecast:rm:run` | 200 | 401, 403, 404 | implemented (S3b-2) |

## Notes (`note/note.route.ts`)

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/notes/:item_id/history` | renamed from `/notes/:rm_slug/history` | `forecast:rm:read` | 200 | 401, 403, 404 | implemented (S3b-1) |
| PUT | `/notes/:item_id` | renamed; rules of rm-notes BR1–BR9 | `forecast:rm:adjust` | 200 | 401, 403, 404, 409, 422 | implemented (S3b-1) |

## Sign-off (`sign-off/sign-off.route.ts`)

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET, POST | `/sign-off`, `/sign-off/revoke`, `/sign-off/approver`, `/sign-off/approver/revoke` | no wire change; the fingerprint covers item Work Orders with the tuple `["wo", id, item_id, qty]` (BR14) | unchanged (wo-signature BR3) | 200 | unchanged | implemented (S3b-1) |

## Anchor groups (`anchor-group/anchor-group.route.ts`)

| Method | Path | Change | Status |
|---|---|---|---|
| all | `/anchor-groups/*` (list, detail, lookup, preview, create, update, delete) | removed; the router mount goes (AC16: the path falls to `GET /:item_id` and answers 422). The tables stay. Permission key `forecast:rm:anchor-groups` stays in the registry until S12 (S8 precedent for `forecast:recipe:*`) | implemented (S3b-1) |

## Unchanged

`/settings` (recommendation horizon per group), `/buffers/*`: no wire change.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 404 | `NOT_FOUND` | `item_id` is unknown, in Trash, or not planned (BR1: an FG item without "Rencanakan Pembelian") | implemented (S3b-1) |
| 409 | `CONFLICT` | note or Work Order `version` changed; a unit is DIAJUKAN or DIRILIS (wo-signature BR22) | existing rules |
| 409 | `ITEM_HAS_FORECAST` | permanent delete of an item with planning history (`item` Trash) | implemented (S3b-1) |
| 409 | `RM_RUN_FG_FORECAST_ACTIVE` | POST `/run` with FG Forecast active; message "Run RM hanya untuk mode RM Issuance. Forecast FG sedang aktif." (BR22, AC33) | implemented (S3b-2) |
| 422 | `VALIDATION_ERROR` | body out of range (existing rules) | existing rules |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-09 | RM Recommendation: `rm_slug` → `item_id`, RM identity → item identity, stock fields per BR8, anchor fields removed | yes, web app only, same PR | implemented (S3b-1) |
| 2026-12-09 | `/workorder/:item_id/approve`, `/workorder/:item_id/correction` added (reused Purchase candidate schemas) | no (additive) | implemented (S3b-1) |
| 2026-12-09 | `/anchor-groups/*` removed | yes, web app only, same PR | implemented (S3b-1) |
| 2026-12-09 | `KERTAS_TESTER_SKU_PREFIXES`, `EXCLUDED_FORECAST_SKUS` in `@erp/shared` | no (additive) | implemented (S3b-1) |
| 2026-12-10 | `ResponseForecastRmRunSchema.skipped_rms` → `skipped_items` (run result) | yes, web app only, same PR | implemented (S3b-2) |
