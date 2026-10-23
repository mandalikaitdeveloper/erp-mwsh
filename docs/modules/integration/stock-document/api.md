# Integration — Stock documents — API

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/integration/stock-document/`, `packages/shared/src/integration/client/`)
and the route files. This file lists endpoints, permissions, and error cases. It does not copy
Zod fields. Error envelope: `apps/api/docs/ERROR_HANDLING.md`. Consumer guide:
`docs/integration/README.md`; machine contract: `docs/integration/openapi.v1.json` (generated,
S24).

## Endpoints

| Method | Path | Purpose | Permission / scope | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/integration/v1/stock-documents` | Apply one stock document (idempotent) | scope `integration:stock:write`; outlet with an active assignment to the client | 200 | 400, 401, 403, 409, 413, 422, 429, 503 | planned |
| GET | `/api/app/integration-clients/:code/stock-locations` | Active assignments of the client, paged (D10) | `system:integration:read` | 200 | 401, 403, 404, 422 | planned |
| GET | `/api/app/integration-clients/stock-location-options` | Outlets that can be assigned: not in trash, no active assignment; search and paged | `system:integration:manage` | 200 | 401, 403, 422 | planned |
| POST | `/api/app/integration-clients/:code/stock-locations` | Assign one outlet (by `outlet_slug`) | `system:integration:manage` | 201 | 401, 403, 404, 409, 422 | planned |
| DELETE | `/api/app/integration-clients/:code/stock-locations/:outlet_slug` | End the active assignment (`removed_at`) | `system:integration:manage` | 200 | 401, 403, 404, 409 | planned |

The option route is registered before `/:code` so that `stock-location-options` is never read
as a client code.

## List queries

| Route | Param | Values | Default |
|---|---|---|---|
| `stock-locations` | `page`, `take` | page ≥ 1; take 1–100 | 1, 20 |
| `stock-locations` | order | outlet `code` asc, then assignment `id` (fixed) | — |
| `stock-location-options` | `search` | code or name, max 100 characters | empty |
| `stock-location-options` | `page`, `take` | page ≥ 1; take 1–100 | 1, 20 |
| `stock-location-options` | order | outlet `code` asc, then `id` (fixed) | — |

## Changed behavior of existing endpoints

| Endpoint | Change | Status |
|---|---|---|
| FG stock adjust (`inventory/fg/stock`) | 409 `STOCK_LOCATION_INTEGRATION_MANAGED` at an outlet with an active assignment | planned |
| FG reject create and reverse (`inventory/fg/stock/reject`) | same 409 | planned |
| FG stock import (`inventory/fg/stock/import`) | row of such an outlet skipped; warning in the job result | planned |
| FG stock list (`inventory/fg/stock`) | condition filter keeps `qty <> 0` instead of `qty > 0` (BR19) | planned |
| Outlet soft delete (`outlet`) | 409 `OUTLET_INTEGRATION_ASSIGNED` while an assignment is active | planned |
| Outlet stock view (`outlet/stock`) | default hides only `qty = 0`; negative rows show (BR19) | planned |
| Integration outlet stock (`GET /outlets/{code}/stock` without `fg_codes`) | lists `qty <> 0`, negative included (BR19) | planned |
| FG clean trash, outlet clean trash | keep rows with stock history or assignments (BR17); the response counts them as skipped | planned |

## `POST /stock-documents`

Headers: `Authorization: Bearer erp_<prefix>_<secret>`, `Idempotency-Key: <document_id>`,
`Content-Type: application/json`.

Request body (names only; types in `@erp/shared`): `document_id`, `kind`, `part` (`index`,
`count`), `source` (`system`, `brand`, `device_id`, `actor`), `location` (`type`, `slug`),
`occurred_at`, `recorded_at`, `ref` (`type`, `id`, `number`), `lines[]` (`movement_id`,
`fg_code`, `qty`, `qty_before`, `qty_after`, `unit_price`, `discount`, `reason`, `flags`,
`refund_of_movement_id`, `expected_qty`), `tenders[]` (`method`, `amount`), `customer_ref`.
Unknown fields are ignored (BR15).

Response `200`: `{ "status": "success", "data": { "document_id", "status": "applied" | "replayed", "movement_ids": [...] } }`.
`movement_ids` lists the line ids in line order, also for lines with a zero delta.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `INVALID_INPUT` | Malformed JSON | planned |
| 401 | `INTEGRATION_UNAUTHORIZED` | Missing, unknown, revoked, or expired key; a user token (S20) | implemented |
| 403 | `INTEGRATION_CLIENT_SUSPENDED` | Client suspended | implemented |
| 403 | `INTEGRATION_FORBIDDEN_SCOPE` | No `integration:stock:write` scope | planned |
| 409 | `IDEMPOTENCY_CONFLICT` | Same `document_id` with another request hash | planned |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 512 KB | planned |
| 422 | `VALIDATION_ERROR` | Schema failure; header differs from `document_id`; more than 200 lines; wrong sign for the kind; `tenders` on another kind; `opening` without `qty_after`; warehouse location; unknown or trashed outlet; outlet without an active assignment to the client; unknown `fg_code`; reused `movement_id`; second opening; period older than 6 months; `occurred_at` more than 10 minutes ahead. `details[]` names each path. | planned |
| 429 | `RATE_LIMIT_EXCEEDED`, `RATE_LIMIT_BLOCKED` | Over the client limit | implemented |
| 503 | `INTEGRATION_BUSY` | Database pool full; nothing written; `Retry-After` | planned |

Admin routes:

| Status | `code` | When | Status |
|---|---|---|---|
| 404 | `NOT_FOUND` | Unknown client code; outlet slug unknown or in trash; no active assignment to remove | planned |
| 409 | `STOCK_LOCATION_ALREADY_ASSIGNED` | The outlet already has an active assignment | planned |
| 409 | `STOCK_LOCATION_NEGATIVE_BALANCE` | Remove while a current FG GOOD balance at the outlet is negative | planned |
| 422 | `VALIDATION_ERROR` | Body, query, or param schema failure | planned |

## Differences from the POS draft `stock-documents.v1.yaml`

| Topic | POS draft | ERP contract | Status |
|---|---|---|---|
| 2xx envelope | `success: true` | `status: "success"` (H05, same as every ERP endpoint) | planned |
| `details[].path` | string, `lines[2].fg_code` | array, `["lines", 2, "fg_code"]` | planned |
| Body too large | 400 `INVALID_INPUT` | 413 `PAYLOAD_TOO_LARGE` | planned |
| Idempotency scope | `"pos:" + source.brand` | the client of the API key | planned |
| Validation before replay | "validates the whole document first" | replay first, then database checks (BR2) | planned |
| `location.type = warehouse` | accepted | 422 in phase 1 (K4) | planned |
| Trashed FG | 422 | accepted (K5) | planned |
| `opening` | delta like any other kind | absolute target before every other document (BR10) | planned |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-10-23 | New scope `integration:stock:write`; new endpoint `POST /stock-documents`; new admin routes `stock-locations` and `stock-location-options`; new 409 answers at assigned outlets; integration outlet stock list includes negative rows | no (additive; no field changes shape) | [plan](../../../plans/2026-10-23-pos-stock-documents.md) |
