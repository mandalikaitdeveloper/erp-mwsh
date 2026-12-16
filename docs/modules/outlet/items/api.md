# Outlet on items (S10) — API

Base path `/api/app/outlet`. Source of truth after the contract lock: `@erp/shared` (`packages/shared/src/outlet/`) and the
route files. Permissions, rate limits, body limits, the 422 validation status of `validate` (`lib/validator.ts:10`), the
upload preview and execute flow, and the grid stay.

## Contract rule

- The outlet files keep their wire names: `outlet_code`, `product_code`, `product_name`, `product_status`,
  `category_slug`. "Product" now means the FG item whose SKU equals `product_code` (BR1–BR4). No `item_id` field: the
  files hold codes only.
- Safety Stock `status` (query, echo, preferences) and `product_status` (detail and summary rows) use the item status
  values `ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE` (`ITEM_STATUS`, `packages/shared/src/enums.ts:9`) in place of
  `FGStatusEnumSchema`. The list holds 1 to 3 values, no duplicates; the default is `["ACTIVE"]`
  (`SAFETY_STOCK_DEFAULT_STATUS`). The error text "Status FG tidak valid" becomes "Status item tidak valid"; "Status FG
  tidak boleh duplikat" becomes "Status item tidak boleh duplikat" (BR5, AC8).
- `category_slug` keeps its form (1–50 slugs, each 1–100 characters). The service matches it to `item_categories.slug`
  (BR6). An unknown slug matches no row; it is not an error.
- The contract `@erp/shared/outlet/stock/stock.schema` and its test are removed (BR9). No other module imports it after
  S10 (the web imports leave with the old feature, see Changes in other modules).
- Permission registry: `PERMISSIONS.outlet.stockRead` (`outlet:stock:read`) is removed (BR12).
- Breaking for the web only (H06): no integration client reads these routes.

## Endpoints (changed)

| Method | Path | Change | Permission | Status |
|---|---|---|---|---|
| POST | `/sales/upload/preview`, `/bardat/upload/preview` | `product_code` must equal the SKU of a live FG item, any status (BR1) | `outlet:sales:upload`, `outlet:bardat:upload` | implemented |
| POST | `/sales/upload/execute`, `/bardat/upload/execute` | the master check of BR1 runs again; a change since the preview is 409 (BR2) | `outlet:sales:upload`, `outlet:bardat:upload` | implemented |
| GET | `/sales/grid`, `/bardat/grid` | `product_name` from the FG item with that SKU, in Trash too; `null` without one (BR3) | `outlet:sales:read`, `outlet:bardat:read` | implemented |
| GET | `/sales/safety-stock`, `/sales/safety-stock/summary` | lookup on live FG items; `status` and `product_status` per Contract rule; category on item categories; Others on `Item.is_others` (BR4–BR7) | `outlet:sales:read` | implemented |
| GET | `/stock`, `/stock/:slug` | removed; the paths answer 404 (BR9, AC12) | – | implemented |

## Changes in other modules

| Endpoint or reader | Change | Breaking (H06) | Status |
|---|---|---|---|
| `PUT /api/app/rbac/role/:id/permissions` | refuses `outlet:stock:read` as an unknown key with 422 after the registry change (`role.service.ts:54-64`); no code change (BR12, AC17) | no | implemented |
| Outlet item stock `warehouse/stock/outlet` endpoints | no change; the web screens call them from the new URLs (BR10) | no | implemented |
| FG Forecast Outlet Safety Stock (`forecast/internal/forecast.outlet-safety-stock.shared.ts`) | no change (BR13) | no | implemented |
| Integration `outlet-stock` (`apps/api/src/modules/integration/outlet-stock/`, mounted in `integration.routes.ts:11`, its own base path and API keys), stock documents | no change (S11, BR13); it does not use `/api/app/outlet/stock` or `outlet:stock:read` | no | implemented |

## Records

The plan's records task removes the folder "Outlet Stock" (`/api/app/outlet/stock`) from the Postman collection and
updates the Safety Stock request descriptions (`module-documentation` → ERP records). The legacy docs
`apps/api/docs/application/outlet/` stay as history; this folder supersedes their upload, view, safety-stock, and stock
parts on items.
