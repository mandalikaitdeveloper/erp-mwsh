# Integration — Stock documents — API

> Item master (2026-11): a stock document posts to `item_stocks` through the ledger under the item lock. The SKU resolves through `item_sku_registry`; the wire shape is unchanged. The quantity bound is `Decimal(18,2)`, no longer a 32-bit integer ([item master](../../inventory/item-master/README.md): IM8, IM23). Text below that names `fg_stocks` describes the state before the release.

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/integration/stock-document/`, `packages/shared/src/integration/client/`,
`packages/shared/src/integration/scope.ts`) and the route files. This file lists endpoints,
permissions, and error cases. It does not copy Zod fields. Error envelope:
`apps/api/docs/ERROR_HANDLING.md`. Consumer guide: `docs/integration/README.md`; machine
contract: `docs/integration/openapi.v1.json` (generated, S24).

## New endpoints

| Method | Path | Purpose | Permission / scope | Success | Errors | Plan |
|---|---|---|---|---|---|---|
| POST | `/api/integration/v1/stock-documents` | Apply one stock document (idempotent) | scope `integration:stock:write`; plan 2: outlet set on the client | 200 | 400, 401, 403, 409, 413, 422, 429, 503 | 1 |
| GET | `/api/app/integration-clients/stock-location-options` | Outlets not in trash, each with `assigned_client_code` (`null` = free), from one query; `search`, `page`, `take` ≤ 100, order outlet `code` then `id`. The dialog compares the code with the edited client | `system:integration:manage` | 200 | 401, 403, 422 | 2 |

The option route is registered before `/:code`, so `stock-location-options` is never read as a
client code.

## Changed endpoints

| Method | Path | Change | Plan |
|---|---|---|---|
| POST, PUT | `/api/app/integration-clients`, `/api/app/integration-clients/:code` | `scopes` accepts `integration:stock:write` | 1 |
| POST, PUT | same | Body accepts `stock_outlet_codes` (0–500 outlet codes, the full desired set). `PUT` stays partial: an absent field keeps the set, except that removing the scope ends every outlet. Errors: 404 unknown or trashed outlet, or an outlet whose code changed during the save; 409 `STOCK_LOCATION_ALREADY_ASSIGNED`; 422 outlets without the scope | 2 |
| GET | `/api/app/integration-clients/:code` (and the POST, PUT answers) | Response adds `stock_outlets` (`code`, `name`), at most 500 | 2 |
| GET | `/api/integration/v1/outlets/{code}/stock` | Without `fg_codes`, lists `qty <> 0`, negative included | 1 |
| GET | `/api/app/outlet/stock/:slug` | Hides only `qty = 0` by default | 1 |
| GET | `/api/app/inventory/fg/stock` | Condition filter keeps `qty <> 0` | 1 |
| POST | `/api/app/inventory/fg/stock/adjust` | 409 `STOCK_LOCATION_INTEGRATION_MANAGED` at an outlet of a client | 2 |
| POST | `/api/app/inventory/fg/stock/rejects`, `.../rejects/:slug/reverse` | same 409 | 2 |
| POST | `/api/app/inventory/fg/stock/import/execute` | Rows of an outlet of a client are skipped with a warning | 2 |
| DELETE | `/api/app/outlet/:slug` | 409 `OUTLET_INTEGRATION_ASSIGNED` while a client holds the outlet | 2 |
| PUT | `/api/app/outlet/:slug` | 409 `OUTLET_CODE_LOCKED_BY_INTEGRATION` when the body changes `code` while a client holds the outlet (BR20) | 2 |
| DELETE | `/api/app/outlet/clean`, `/api/app/inventory/fg/clean` | Keep outlets with an assignment row, active or ended, and FG with an FG stock movement | 2 |

Unchanged and used by the POS: `GET /api/integration/v1/catalog/finished-goods`,
`GET /api/integration/v1/catalog/outlets`.

## `POST /stock-documents`

Headers: `Authorization: Bearer erp_<prefix>_<secret>`, `Idempotency-Key: <document_id>`,
`Content-Type: application/json`.

Request body (names only; types in `@erp/shared`): `document_id`, `kind`, `part` (`index`,
`count`), `source` (`system`, `brand`, `device_id`, `actor`), `location` (`type`, `code`),
`occurred_at`, `recorded_at`, `ref` (`type`, `id`, `number`), `lines[]` (`movement_id`,
`fg_code`, `qty`, `qty_before`, `qty_after`, `unit_price`, `discount`, `reason`, `flags`,
`refund_of_movement_id`, `expected_qty`), `tenders[]` (`method`, `amount`), `customer_ref`.
Only `document_id`, `kind`, `location`, `occurred_at`, `lines[].movement_id`,
`lines[].fg_code`, and `lines[].qty` are required. Unknown fields are ignored (BR15).
Limits live in `stock-document.schema.ts`. Two choices of the build: a line `qty` is bounded
like the FG adjust qty (±1,000,000,000), and
`tenders[].method` is free text, because tenders are information only.

Response `200`: `{ "status": "success", "data": { "document_id", "status": "applied" | "replayed", "movement_ids": [...] } }`.
`movement_ids` lists the line ids in line order, also for lines with a zero delta.

## Error cases

| Status | `code` | When | Plan |
|---|---|---|---|
| 400 | `HTTP_EXCEPTION` | Malformed JSON. The global error handler answers it for every route; the design said `INVALID_INPUT` (corrected at T5) | 1 |
| 400 | `STOCK_QTY_OUT_OF_RANGE` | A balance of the posting would leave the `Decimal(18,2)` range of `item_stocks.qty` (absolute value above 9,999,999,999,999,999.99, IM8); nothing is written (security review F1, 2026-10-26) | 1 |
| 401 | `INTEGRATION_UNAUTHORIZED` | Missing, unknown, revoked, or expired key; a user token (S20) | existing |
| 403 | `INTEGRATION_CLIENT_SUSPENDED` | Client suspended | existing |
| 403 | `INTEGRATION_FORBIDDEN_SCOPE` | No `integration:stock:write` scope | 1 |
| 409 | `IDEMPOTENCY_CONFLICT` | Same `document_id` with another request hash | 1 |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 512 KB | 1 |
| 422 | `VALIDATION_ERROR` | Schema failure; header differs from `document_id`; more than 200 lines; warehouse location; unknown or trashed outlet; unknown `fg_code`; reused `movement_id`. Plan 2 adds: outlet not set on the client (422, not 404: SOP S05 exception; one message on `location.code` for unknown, trashed, and foreign outlets); wrong sign for the kind; period older than 6 months; `occurred_at` more than 24 hours ahead. `details[]` names each path | 1, 2 |
| 429 | `RATE_LIMIT_EXCEEDED`, `RATE_LIMIT_BLOCKED` | Over the client limit | existing |
| 503 | `INTEGRATION_BUSY` | Database pool full; nothing written; `Retry-After` | 1 |

## Differences from the POS draft `stock-documents.v1.yaml`

| Topic | POS draft | ERP contract | Who adapts |
|---|---|---|---|
| 2xx envelope | `success: true` | `status: "success"` (H05, same as every ERP endpoint) | POS (required; user decision 2026-10-24) |
| `details[].path` | string | array, `["lines", 2, "fg_code"]` | POS (optional; without it the POS shows "HTTP 422") |
| Body too large | 400 `INVALID_INPUT` | 413 `PAYLOAD_TOO_LARGE` | none in practice: POS splits at 200 lines |
| Malformed JSON | 400 `INVALID_INPUT` | 400 `HTTP_EXCEPTION` | none: the status is the same |
| `tenders[].method` | enum `cash`, `card`, `transfer`, `qris` | free text, 1–30 characters | none |
| Idempotency scope | `"pos:" + source.brand` | the client of the API key | none |
| Validation before replay | "validates the whole document first" | replay first, then database checks (BR2) | none |
| `location.type = warehouse` | accepted | 422 | none: POS holds unmapped warehouse documents |
| Trashed FG | 422 | accepted | none |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-10-24 | Scope `integration:stock:write`; `POST /stock-documents`; readers include negative rows | no (additive) | plan 1 |
| 2026-10-24 | `stock_outlet_slugs` and `stock_outlets` on the client contract; `GET .../stock-location-options`; new 409 answers at outlets of a client | no (additive) | plan 2 |
| 2026-10-26 | Outlet key is the code: `location.slug` → `location.code`, `stock_outlet_slugs` → `stock_outlet_codes`, `stock_outlets` and options without `slug`; new 409 `OUTLET_CODE_LOCKED_BY_INTEGRATION` on outlet update | yes for POS (not yet live; POS informed by the user) | PR #171 review |
