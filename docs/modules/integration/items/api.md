# Integration API on items (S11) — API

Base path `/api/integration/v1` (API key, `authenticateIntegration`, rate limit per client). Source of truth after the
contract lock: `@erp/shared` (`packages/shared/src/integration/`) and the route files. Scopes, rate limits, body limits,
the 422 status of `validate` (`lib/validator.ts`), the response envelope, and every path stay. Rules:
[README](README.md#business-rules).

## Contract rule

- Breaking for integration clients (H06): the field changes ID1–ID11 of the README. Every other field keeps its name,
  type, and null rule. The Rollout section of the README is the client notice.
- FG catalog row (`ResponseIntegrationFGSchema`, `fg.schema.ts`): `slug` removed. `code` holds the item SKU (1–100
  characters, the `items.sku` width). `status` uses `ITEM_STATUS` (`ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE`) in place of
  `FG_STATUS`. `category` holds the item category name. `gender` stays non-null. `size` keeps its wire type `number | null`
  (baseline `catalog-fg-feed.shape.json`), although the item CHECK fills it on every FG item (H06: same null rule; T5). Same for the page row (`ResponseIntegrationFGPageRowSchema`).
- FG catalog page query (`QueryIntegrationFGPageSchema`, `/catalog/finished-goods/page` only; the feed has no `status`
  filter): `status` uses `ITEM_STATUS`; another value answers 422 "Status tidak valid" (BR5). `category_slug` keeps its
  form and matches `item_categories.slug`. The feed query keeps `codes` and `search` in their form.
- FG catalog cursor (planned; these names do not exist yet: the contract lock adds them to `catalog.schema.ts`): `IntegrationCatalogFgCursorSchema` and
  `encodeIntegrationCatalogFgCursor`, with the types `IntegrationCatalogFgFullCursor` (`{ m: "fg-full", k: <sku> }`) and
  `IntegrationCatalogFgIncrementalCursor` (`{ m: "fg-inc", u: <iso>, k: <sku> }`), base64url as today (BR3). A new
  `QueryIntegrationFGCatalogSchema` (the feed query) uses it in place of `QueryIntegrationCatalogSchema`. The outlet
  stock query uses it too (full mode only). Both refuse the old payload (`m: "full" | "inc"`, `s`) and any other text
  with 422 "Cursor tidak valid" (AC5). The outlet catalog keeps `QueryIntegrationCatalogSchema`,
  `IntegrationCatalogCursorSchema`, and `encodeIntegrationCatalogCursor` unchanged (`catalog.schema.ts:8-9, 50`;
  `catalog/outlet/outlet.schema.ts`), so its tokens and behavior stay (its baseline does not change).
- Outlet stock row (`ResponseIntegrationOutletStockItemSchema`): `fg_slug` removed; `fg_code` is the SKU; `fg_name`
  the item name; `qty` stays an integer (FG item stock holds whole numbers, item-stock BR3); `updated_at` nullable.
  The outlet stock query `cursor` takes the FG cursor in full mode; any other payload answers 422.
- Stock document request: unchanged. `lines[].fg_code` now names an item SKU (BR10). Response: unchanged.
- Stock document errors (new on this path): 400 `STOCK_INSUFFICIENT` with `details` per refused line, path
  `["lines", <n>, "qty"]` (BR12, `item-stock-ledger.ts:123-145`). 422 on `lines.<n>.fg_code` for an unknown, RM, or
  trashed SKU (BR10).

## Endpoints (changed)

| Method | Path | Change | Scope | Status |
|---|---|---|---|---|
| GET | `/catalog/finished-goods` | reads FG items; no `slug`; SKU cursor (BR1–BR3, BR5) | `integration:catalog:read` | planned ([plan](../../../plans/2026-12-17-item-s11-integration.md)) |
| GET | `/catalog/finished-goods/page` | reads live FG items; no `slug`; item status and category (BR4, BR5) | `integration:catalog:read` | planned ([plan](../../../plans/2026-12-17-item-s11-integration.md)) |
| GET | `/catalog/finished-goods/filter-options` | categories from `item_categories` (BR6) | `integration:catalog:read` | planned ([plan](../../../plans/2026-12-17-item-s11-integration.md)) |
| GET | `/outlets/:code/stock` | live item balance GOOD + RETURN; no `fg_slug`; SKU cursor (BR7–BR9) | `integration:outlet-stock:read` | planned ([plan](../../../plans/2026-12-17-item-s11-integration.md)) |
| POST | `/stock-documents` | posts to the item stock ledger at the outlet (BR10–BR15) | `integration:stock:write` | planned ([plan](../../../plans/2026-12-17-item-s11-integration.md)) |

Unchanged: `/catalog/outlets`, `/outlets`, `/outlets/:code`, `/forecast-groups`, `/warehouses`, `/warehouses/:slug`.

## Changes in other modules

| Endpoint | Change | Breaking (H06) | Status |
|---|---|---|---|
| `POST /api/app/warehouse/stock/outlet/adjust` | 409 `STOCK_LOCATION_INTEGRATION_MANAGED` at a managed outlet (BR16) | no (new refusal, same envelope) | planned ([plan](../../../plans/2026-12-17-item-s11-integration.md)) |
| `POST /api/app/warehouse/stock/outlet/condition`, `POST .../condition/:slug/reverse` | same 409 (BR16) | no | planned ([plan](../../../plans/2026-12-17-item-s11-integration.md)) |
| `POST /api/app/warehouse/stock/outlet/sales-import/preview` | a row of a managed outlet is an error row "Outlet dikelola client integrasi" (BR16) | no | planned ([plan](../../../plans/2026-12-17-item-s11-integration.md)) |
| `POST /api/app/warehouse/stock/outlet/sales-import/execute` (worker post), `POST .../sales-import/:slug/cancel` | the post or cancel refuses a managed outlet: 409 on cancel; the worker job ends FAILED with the same message (BR16) | no | planned ([plan](../../../plans/2026-12-17-item-s11-integration.md)) |
| Item transfers to and from an outlet | no change (BR16) | no | – |

Paths from `warehouse/stock/stock.route.ts:17-18`, `outlet/outlet.route.ts:64-78`, `outlet-sales/outlet-sales.route.ts:79-97`.

## OpenAPI and Postman

`lib/integration-openapi.ts` builds the document from the shared schemas; `bun run --cwd apps/api integration:openapi`
writes `docs/integration/openapi.v1.json`, and `openapi.test.ts` checks the drift. The Postman collection follows
`scripts/sync-postman.ts` (L044, L445: edit request bodies as raw lines). The web docs panel
(`features/integration-client/integration-docs.openapi.ts`) reads the JSON; its tests run when the JSON changes (L193).
