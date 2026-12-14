# Integration — Purchase orders — API

> **Removed** (item slice S4-1, BR19): every endpoint below answers 404. See [PO and QC on items](../../purchase/po-qc-items/README.md). This file stays as history.

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/integration/purchase-order/`, `packages/shared/src/integration/scope.ts`)
and the route files in `apps/api/src/modules/integration/purchase-order/`. This file lists
endpoints, scopes, and error cases. It does not copy Zod fields. The fields, types, and example
data are in contract v1 (`iqc-mandalika` → `docs/integration/erp-purchase-order-api.md` §4.3, §7).
Auth, rate limit, and the error envelope are the Integration API v1 rules
([`docs/integration/README.md`](../../../integration/README.md) → Autentikasi, Error).

Scope for both routes: any one of `integration:purchase-order:fragrance:read`,
`integration:purchase-order:import:read`, `integration:purchase-order:local:read`. The client
reads only the POs of the categories it holds ([README.md#business-rules](README.md#business-rules) BR2–BR5).

| Method | Path | Purpose | Scope | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/integration/v1/purchase-orders` | Open numbered POs of the client's categories, cursor pages | any PO category scope | 200 | 400, 401, 403, 422, 429 | implemented |
| GET | `/api/integration/v1/purchase-orders/{po_number}` | One numbered PO of the client's categories, any numbered status | any PO category scope | 200 | 400, 401, 403, 404, 422, 429 | implemented |

## List query

| Param | Values | Default |
|---|---|---|
| `take` | integer 1–100 | 50 |
| `cursor` | opaque `next_cursor` of the previous page, full mode only | none |

The query schema is strict: any other param gets 422. Order: `slug` ascending (keyset).

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 401 | `INTEGRATION_UNAUTHORIZED` | Key missing, wrong format, unknown, revoked, or expired; a user token | implemented |
| 403 | `INTEGRATION_CLIENT_SUSPENDED` | The client is suspended | implemented |
| 403 | `INTEGRATION_FORBIDDEN_SCOPE` | The client holds none of the three PO category scopes | implemented |
| 404 | `NOT_FOUND` | Detail: unknown `po_number`, or a PO outside the client's categories (one answer for both) | implemented |
| 422 | `VALIDATION_ERROR` | Bad `take`, bad or incremental `cursor`, unknown query param, empty or over-long `po_number` | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-05 | New endpoints from contract v1 (`iqc-mandalika`), with three PO category scopes in place of `integration:purchase-order:read` | no (not deployed; response shape unchanged) | [plan](../../../plans/2026-11-05-integration-purchase-order.md) |
