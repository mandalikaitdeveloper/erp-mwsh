# Purchase PO — Frontend Integration (BE → FE contract)

This doc captures the BE→FE contract. The authoritative Zod schemas live in
`@erp/shared`; the frontend imports them directly (no local mirror).

- PO: `@erp/shared/purchase/po/po.schema`
- Receipt (Plan 2): `@erp/shared/purchase/receipt/receipt.schema`
- Forecast Work Order list: `@erp/shared/forecast/rm/rm-forecast.schema`
- Open-by-RM: `ResponsePurchaseOrderOpenByRmSchema` / `ResponsePurchaseOrderOpenByRmDTO` from `@erp/shared/purchase/po/po.schema`
- Candidate bucket: `@erp/shared/purchase/po/candidates.schema` + `@erp/shared/purchase/po/candidates/bucket.schema`
- Scoped fragrance action: `@erp/shared/purchase/po/candidates/action.schema`; supplier compare response: `@erp/shared/purchase/po/suppliers.schema`

**Fork point:** the `feat(shared): add purchase order contracts` commit is the
official BE/FE fork. FE compiles against `@erp/shared`; it never awaits a
backend route or a running API.

## Endpoint Summary

| Method | Path | Permission | Status |
|---|---|---|---|
| GET | `/purchase/po` | `purchase:po:read` | 200 |
| POST | `/purchase/po` | `purchase:po:create` OR fragrance-create; scoped by capability | 201 |
| GET | `/purchase/po/:slug` | `purchase:po:read` | 200 |
| PUT | `/purchase/po/:slug` | `purchase:po:create` OR fragrance-create; scoped by capability | 200 |
| DELETE | `/purchase/po/:slug` | `purchase:po:delete` | 200 |
| PATCH | `/purchase/po/:slug/order` | `purchase:po:order` | 200 |
| PATCH | `/purchase/po/:slug/amend` | `purchase:po:order` | 200 |
| PATCH | `/purchase/po/:slug/cancel` | `purchase:po:order` | 200 |
| GET | `/forecast/rm/workorders` | `forecast:rm:read` | 200 |
| POST | `/purchase/po/:slug/receipts` | `purchase:receipt:create` | 201 |
| POST | `/purchase/po/receipts/:receipt_slug/reverse` | `purchase:receipt:reverse` | 201 |
| GET | `/purchase/po/open/by-rm/:rm_slug` | `purchase:po:read` | 200 |
| GET | `/purchase/po/candidates` | `purchase:po:read` | 200 |
| GET | `/purchase/po/candidates/fragrance` | `purchase:candidates:fragrance:read` | 200 |
| GET | `/purchase/po/candidates/general/local` | `purchase:candidates:general:read` | 200 |
| GET | `/purchase/po/candidates/general/import` | `purchase:candidates:general:read` | 200 |
| GET | `/purchase/po/candidates/:rm_slug/suppliers` | `purchase:po:read` | 200 |
| GET | `/purchase/po/candidates/fragrance/:rm_slug/suppliers` | `purchase:candidates:fragrance:read` | 200 |
| POST | `/purchase/po/candidates/fragrance/:rm_slug/add-to-draft` | fragrance read + create | 201 |

## Permission Model

| Key | Purpose |
|---|---|
| `purchase:po:read` | List/detail |
| `purchase:po:create` | Create/edit draft |
| `purchase:po:delete` | Delete draft |
| `purchase:po:order` | Order/amend/cancel |
| `purchase:receipt:create` | Post receipt (Plan 2) |
| `purchase:receipt:reverse` | Reverse receipt (Plan 2) |
| `purchase:po:read` | Forecast RM Open PO drill-down via Purchase-owned read endpoint |
| `forecast:rm:read` | Forecast Work Order picker and Forecast RM page |
| `purchase:candidates:general:read` | General local/import bucket pages |
| `purchase:candidates:fragrance:read` | Fragrance bucket and scoped compare |
| `purchase:candidates:fragrance:create` | Scoped fragrance add/create draft action; valid only with fragrance read |

No non-system Position is auto-granted; assignment is an explicit Position
management operation. Route guard / `<Can>` / sidebar all key on these keys.
Open PO drill-down is shown only when the account has `purchase:po:read`; the Forecast RM list can still show the server-owned aggregate field without granting the drill-down.

Role bundles:

| Bundle | Permissions | Effective draft capability |
|---|---|---|
| Buyer general | `candidates:general:read` + `po:read` + `po:create` | `GENERAL_ONLY` |
| Buyer fragrance | `candidates:fragrance:read` + `candidates:fragrance:create` | `FRAGRANCE_ONLY`; scoped compare/add needs **no `poRead` or `poCreate`** |
| Buyer combined | Both bundles | `BOTH` on generic create/replace |
| Legacy reader | `po:read` | Combined card/list and legacy supplier compare only |

Route guards/sidebar hide unavailable surfaces, but backend service classification remains authoritative. Assignment to non-system Positions is manual deployment work, not implied by registry presence.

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
- Candidate scope failures are intentionally generic 403: `Fragrance candidate access is not permitted`; generic create/replace scope failures use `Purchase Order draft write is not permitted`. FE must not infer whether an RM/supplier exists or is fragrance from this response.
- Scoped fragrance add returns 201 whether a new supplier draft is created or the latest supplier draft is updated. Refetch/invalidate candidate and PO caches after success.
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

## Open-by-RM Contract (Plan 3)

`GET /purchase/po/open/by-rm/:rm_slug` returns `ResponsePurchaseOrderOpenByRmSchema` and is owned by Purchase. It is the only FE drill-down source for Open PO source lines in Forecast RM.

Field ownership:

| Field | Owner | Meaning |
|---|---|---|
| `rm` | Purchase read model | Public RM snapshot for the requested slug |
| `ordered_qty` | Purchase | Sum of ordered quantities from open PO lines |
| `net_received_qty` | Purchase + receipt persistence | Normal receipts minus linked reversals |
| `cancelled_qty` | Purchase | Explicit cancelled remainder |
| `open_qty` | Purchase | `max(ordered_qty - net_received_qty - cancelled_qty, 0)` |
| `lines[]` | Purchase | PO-level drill-down, ordered by PO date/number |

The endpoint includes all PO months; Bulan PO is `po_date`, not receipt date. `DRAFT`, `RECEIVED`, and `CANCELLED` documents are excluded.

Minimal frontend service:

```ts
import {
  ResponsePurchaseOrderOpenByRmSchema,
  type ResponsePurchaseOrderOpenByRmDTO,
} from "@erp/shared/purchase/po/po.schema";
import { apiFetch } from "@/lib/api";

export const openByRm = (rmSlug: string): Promise<ResponsePurchaseOrderOpenByRmDTO> =>
  apiFetch(`/api/app/purchase/po/open/by-rm/${rmSlug}`, {
    schema: ResponsePurchaseOrderOpenByRmSchema,
  });
```

Query ownership:

```ts
export const purchasePoKeys = {
  all: ["purchase-po"] as const,
  openByRm: (rmSlug: string) => [...purchasePoKeys.all, "open-by-rm", rmSlug] as const,
};

export const poQueries = {
  openByRm: (rmSlug: string) => queryOptions({
    queryKey: purchasePoKeys.openByRm(rmSlug),
    queryFn: () => poService.openByRm(rmSlug),
    enabled: rmSlug.length > 0,
  }),
};
```

## Cache Invalidation

After order/amend/cancel and receipt/reversal, invalidate:

- `purchase-po`
- `purchase-receipt`
- `forecast-rm`
- `inventory-rm-stock`

Purchase lifecycle and receipt mutations must invalidate both `purchase-po` and `forecast-rm`; Forecast RM available/recommendation values depend on Purchase Open PO.

Scoped fragrance add also invalidates `purchase-po-candidates` (all buckets) and `purchase-po`, because adding the RM to an active draft removes it from candidate eligibility and creates/changes a draft.

## Forecast Integration

- Purchase UI reuses the Forecast-owned Work Order picker (`GET /forecast/rm/workorders`) for source allocations.
- Forecast RM owns `open_po_quantity`, `available_stock`, and `recommendation_quantity` on the RM page response; Purchase owns the drill-down endpoint and line-level Open PO math.
- Forecast page loads one page-wide Purchase Open PO aggregate server-side; FE must not N+1 `open/by-rm` for list rows.
- Open PO value is interactive only when `purchase:po:read` exists; otherwise render it as read-only aggregate text.

## Explicit Prohibitions

- No local wire-schema mirror; import `@erp/shared` directly.
- No cross-feature service import. Forecast UI may import Purchase PO query options; Purchase UI may import Forecast query options for Work Order picker.
- Normal receipt uses the PO `slug` (`ParamPurchaseOrderSchema`); reversal uses `receipt_slug` (`ParamPurchaseReceiptSchema`).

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
