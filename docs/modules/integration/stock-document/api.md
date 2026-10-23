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
| POST | `/api/integration/v1/stock-documents` | Apply one stock document (idempotent) | scope `integration:stock:write`; outlet assigned to the client | 200 | 400, 401, 403, 409, 413, 422, 429, 503 | planned |
| GET | `/api/app/integration-clients/:code/stock-locations` | Outlets assigned to the client | `system:integration:read` | 200 | 401, 403, 404 | planned |
| POST | `/api/app/integration-clients/:code/stock-locations` | Assign one outlet (by `outlet_slug`) | `system:integration:manage` | 201 | 401, 403, 404, 409, 422 | planned |
| DELETE | `/api/app/integration-clients/:code/stock-locations/:outlet_slug` | Remove the assignment | `system:integration:manage` | 200 | 401, 403, 404, 409 | planned |

Changed behavior of existing endpoints at an assigned outlet (BR5):

| Endpoint | New answer | Status |
|---|---|---|
| FG stock adjust (`inventory/fg/stock`) | 409 `STOCK_LOCATION_INTEGRATION_MANAGED` | planned |
| FG reject create and reverse (`inventory/fg/stock/reject`) | 409 `STOCK_LOCATION_INTEGRATION_MANAGED` | planned |
| FG stock import (`inventory/fg/stock/import`) | row skipped; warning in the job result | planned |
| FG clean trash, outlet clean trash | rows a stock document references are kept | planned |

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
| 422 | `VALIDATION_ERROR` | Schema failure; header differs from `document_id`; more than 200 lines; wrong sign for the kind; `tenders` on another kind; `opening` without `qty_after`; warehouse location; unknown, trashed, or unassigned outlet; unknown `fg_code`; reused `movement_id`; second opening; period older than 6 months; `occurred_at` more than 10 minutes ahead. `details[]` names each path. | planned |
| 429 | `RATE_LIMIT_EXCEEDED`, `RATE_LIMIT_BLOCKED` | Over the client limit | implemented |
| 503 | `INTEGRATION_BUSY` | Database pool full; nothing written; `Retry-After` | planned |

Admin routes:

| Status | `code` | When | Status |
|---|---|---|---|
| 404 | `NOT_FOUND` | Unknown client code, or outlet slug unknown or in trash | planned |
| 409 | `STOCK_LOCATION_ALREADY_ASSIGNED` | The outlet already has a client | planned |
| 409 | `STOCK_LOCATION_NEGATIVE_BALANCE` | Remove while an FG GOOD balance at the outlet is negative | planned |
| 422 | `VALIDATION_ERROR` | Body or param schema failure | planned |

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

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-10-23 | New scope `integration:stock:write`; new endpoint `POST /stock-documents`; new admin routes `stock-locations`; new 409 answers at assigned outlets for FG adjust and reject | no (additive) | [plan](../../../plans/2026-10-23-pos-stock-documents.md) |
