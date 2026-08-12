# Purchase PO — Frontend Integration (BE → FE contract)

This doc captures the BE→FE contract. The authoritative Zod schemas live in
`@erp/shared`; the frontend imports them directly (no local mirror).

- PO: `@erp/shared/purchase/po/po.schema`
- Receipt (Plan 2): `@erp/shared/purchase/receipt/receipt.schema`
- Forecast Work Order list: `@erp/shared/forecast/rm/rm-forecast.schema`

**Fork point:** the `feat(shared): add purchase order contracts` commit is the
official BE/FE fork. FE compiles against `@erp/shared`; it never awaits a
backend route or a running API.

## Endpoint Summary

| Method | Path | Permission | Status |
|---|---|---|---|
| GET | `/purchase/po` | `purchase:po:read` | 200 |
| POST | `/purchase/po` | `purchase:po:create` | 201 |
| GET | `/purchase/po/:slug` | `purchase:po:read` | 200 |
| PUT | `/purchase/po/:slug` | `purchase:po:create` | 200 |
| DELETE | `/purchase/po/:slug` | `purchase:po:create` | 200 |
| PATCH | `/purchase/po/:slug/order` | `purchase:po:order` | 200 |
| PATCH | `/purchase/po/:slug/amend` | `purchase:po:order` | 200 |
| PATCH | `/purchase/po/:slug/cancel` | `purchase:po:order` | 200 |
| GET | `/forecast/rm/workorders` | `forecast:rm:read` | 200 |
| POST | `/purchase/po/:slug/receipts` | `purchase:receipt:create` | 201 |
| POST | `/purchase/po/receipts/:receipt_slug/reverse` | `purchase:receipt:reverse` | 201 |

## Permission Model

| Key | Purpose |
|---|---|
| `purchase:po:read` | List/detail |
| `purchase:po:create` | Create/edit/delete draft |
| `purchase:po:order` | Order/amend/cancel |
| `purchase:receipt:create` | Post receipt (Plan 2) |
| `purchase:receipt:reverse` | Reverse receipt (Plan 2) |

No non-system Position is auto-granted; assignment is an explicit Position
management operation. Route guard / `<Can>` / sidebar all key on these keys.

## Request Shapes (derived at route)

Action bodies derive from `RequestPurchaseOrderSchema` (`.pick` + `.required`).
Normal draft input requires `supplier_slug`, `po_date`, `items[]`; order/delete
require `expected_version`; amend requires `expected_version` + `reason` +
`items[]`; cancel requires `expected_version` + `reason` + `cancellations[]`.

Line item input:
```
{ item_slug?, rm_slug, ordered_qty, manual_qty, unit_price,
  expected_delivery_date?, notes?, override_reason?, allocations[] }
```
Allocation: `{ work_order_id, allocated_qty }`. Quantity is `0.01..1e9` (≤2 dp);
unit price same bounds; totals `≤ 9e13`.

## Concurrency & Error Contract

- All lifecycle mutations send `expected_version`; a 409 (stale) means the FE
  must refetch and reapply intentional edits.
- Boundary parse failures are 400; domain rule failures are 422; not-found 404;
  permission 403.
- Response quantity/status/source/totals are server-owned; the client never
  submits authoritative derived values.

## Response Highlights (`ResponsePurchaseOrderSchema`)

- `po_number` null until ORDERED.
- Per item: `ordered_qty`, `net_received_qty`, `cancelled_qty`, `open_qty`,
  `manual_qty`, `unit_price`, `line_total`, `line_total_idr`, `allocations[]`.
- `receipts[]` (Plan 2 contract already present): item `type`,
  `over_receipt_reason`, `reversal_reason`, `reversal_of_item_slug`,
  `reversed_by_item_slug`, `is_reversible`. `stock_movement_id` is
  persistence-internal and never crosses the wire.
- `timeline[]` is a typed discriminated union (ORDERED/AMENDED/REMAINDER_CANCELLED).

## Cache Invalidation

After order/amend/cancel and receipt/reversal, invalidate:

- `purchase-po`
- `purchase-receipt`
- `forecast-rm`
- `inventory-rm-stock`

## Explicit Prohibitions

- Open-by-RM calls are **not** allowed until Plan 3 mounts that route.
  `ResponsePurchaseOrderOpenByRmSchema` is committed as the locked Plan 3
  contract but currently returns 404.
- Normal receipt uses the PO `slug` (`ParamPurchaseOrderSchema`); reversal uses
  `receipt_slug` (`ParamPurchaseReceiptSchema`).

## Receipt Contract (Plan 2)

```ts
import {
  RequestPurchaseReceiptSchema,
  ResponsePurchaseReceiptSchema,
  type RequestPurchaseReceiptDTO,
  type ResponsePurchaseReceiptDTO,
} from "@erp/shared/purchase/receipt/receipt.schema";
```

Request (create): `expected_version`, `idempotency_key`, `warehouse_slug`,
`receipt_date`, `items[{ po_item_slug, qty, over_receipt_reason? }]`, `notes?`.

Request (reverse): `expected_version`, `idempotency_key`, `receipt_item_slug`, `reason`.

Retry semantics and invalidation: a network retry reuses the original
`idempotency_key`, `expected_version`, and canonical payload. Changing
`expected_version` under the same key is a different payload and receives 409.
Use the receive PO route with a PO `slug`; reversal uses `receipt_slug`.
