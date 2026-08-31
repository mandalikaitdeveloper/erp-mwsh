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

## Candidate Bucket Contract

All three bucket list endpoints accept the same optional query fields and return the same row schema. Bucket selection is in the path, not the query.

### List request

| Field | Type | Required | Rules/default |
|---|---|---|---|
| `month` | URL integer | no | `1..12`; current month when absent |
| `year` | URL integer | no | `2000..2100`; current year when absent |

### List response (`ResponsePurchaseRmCandidateBucketDTO[]`)

| Field | Type | Nullable | Meaning |
|---|---|---|---|
| `rm_slug` | `string` | no | RM public identifier |
| `rm_code` | `string` | yes | RM barcode/code |
| `rm_name` | `string` | no | RM name |
| `uom` | `string` | yes | Unit name |
| `month` | `integer` | no | Approved Work Order month |
| `year` | `integer` | no | Approved Work Order year |
| `approved_qty` | `number` | no | Approved quantity to order |
| `supplier_slug` | `string` | no | Preferred supplier identifier |
| `supplier_name` | `string` | no | Preferred supplier name |
| `source` | `"LOCAL" \| "IMPORT"` | no | Preferred supplier source |

### Supplier compare response (`ResponsePurchaseRmSupplierCompareDTO`)

| Field | Type |
|---|---|
| `rm_slug` | `string` |
| `rm_code` | `string \| null` |
| `rm_name` | `string` |
| `uom` | `string \| null` |
| `suppliers[]` | `{ supplier_slug, supplier_code, supplier_name, currency, unit_price, min_buy, lead_time, is_preferred }[]` |

Within `suppliers[]`, `currency` is `IDR | USD | CNY | EUR`; `min_buy` and `lead_time` are nullable, and all other fields are required.

### Scoped fragrance add request and response

`RequestPurchaseRmCandidateDraftActionSchema` is strict and discriminated by `currency`:

| Variant | Exact JSON body |
|---|---|
| IDR | `{ supplier_slug: string, qty: number, unit_price: number, currency: "IDR" }` |
| Foreign | `{ supplier_slug: string, qty: number, unit_price: number, currency: "USD" \| "CNY" \| "EUR", exchange_rate: number, exchange_rate_date: ISO date string }` |

The 201 response is the complete `ResponsePurchaseOrderDTO`, parsed by `ResponsePurchaseOrderSchema`. Unknown request fields, stringified numbers, missing foreign exchange fields, and exchange fields on the IDR variant are rejected with 400.

| Response fields | Type |
|---|---|
| `slug` | `string` |
| `po_number` | `string \| null` |
| `supplier` | `{ slug: string, code: string, name: string }` |
| `source`, `status`, `currency` | shared enums |
| `exchange_rate` | positive `number` |
| `exchange_rate_date` | date `\| null` |
| `version` | positive integer |
| `po_date` | date |
| `expected_delivery_date` | date `\| null` |
| `notes` | `string \| null` |
| `total_amount`, `total_amount_idr` | nonnegative `number` |
| `ordered_by`, `cancelled_by` | `string \| null` |
| `ordered_at`, `cancelled_at` | date `\| null` |
| `created_by`, `updated_by` | `string` |
| `created_at`, `updated_at` | date |
| `item_count` | nonnegative integer |
| `ordered_qty`, `net_received_qty`, `missing_qty`, `cancelled_qty`, `open_qty` | nonnegative `number` |
| `items`, `receipts`, `timeline` | optional collections in the common schema; present on this detail response |

### Current frontend mapping

| Endpoint | Service function | Query option | Hook |
|---|---|---|---|
| `GET /purchase/po/candidates` | `listCandidates` | `candidatesQueries.list` | `useRmCandidates` |
| `GET /purchase/po/candidates/fragrance` | `listFragranceCandidates` | `candidatesQueries.fragrance` | `useFragranceRmCandidates` |
| `GET /purchase/po/candidates/general/local` | `listGeneralLocalCandidates` | `candidatesQueries.generalLocal` | `useGeneralLocalRmCandidates` |
| `GET /purchase/po/candidates/general/import` | `listGeneralImportCandidates` | `candidatesQueries.generalImport` | `useGeneralImportRmCandidates` |
| `GET /purchase/po/candidates/:rm_slug/suppliers` | `listSuppliers` | `candidatesQueries.suppliers` | `useRmCandidateSuppliers` |
| `GET /purchase/po/candidates/fragrance/:rm_slug/suppliers` | `listFragranceSuppliers` | `candidatesQueries.fragranceSuppliers` | `useFragranceRmCandidateSuppliers` |
| `POST /purchase/po/candidates/fragrance/:rm_slug/add-to-draft` | `addFragranceCandidateToDraft` | mutation (no query option) | `useActionAddFragranceRmCandidateToPo` |

`candidatesKeys.bucket(bucket, query)` separates the three bucket caches under `candidatesKeys.all`; scoped add invalidates all candidate and PO keys.

The fragrance scoped compare/add path intentionally avoids `purchase:po:read`: a fragrance buyer with fragrance read+create can complete the workflow and receives a non-linked success notification. General compare and generic PO Detail remain legacy surfaces protected by `purchase:po:read`; only holders of that permission can navigate to `/purchase/po/:slug`. Without it, candidate lists remain read-only unless the user has the matching scoped create capability.

## Concurrency & Error Contract

- All lifecycle mutations send `expected_version`; a 409 (stale) means the FE
  must refetch and reapply intentional edits.
- Missing/invalid authentication is 401 (the FE refreshes once, then redirects if retry fails). Boundary parse failures are 400; permission/scope failures are 403; not-found is 404; stale state is 409; domain rule failures are 422.
- Candidate scope failures are intentionally generic 403: `Fragrance candidate access is not permitted`; generic create/replace scope failures use `Purchase Order draft write is not permitted`. FE must not infer whether an RM/supplier exists or is fragrance from this response.
- Scoped fragrance add returns 201 whether a new supplier draft is created or the latest supplier draft is updated. Refetch/invalidate candidate and PO caches after success.
- Scoped fragrance adds are serialized per supplier with a PostgreSQL transaction advisory lock. Lock ownership is isolated in `advisoryLockPrisma` on a dedicated pool capped at five connections; delegated PO transactions use the main pool. Therefore one supplier cannot lose concurrent additions, different suppliers can progress in parallel, and one API process can own/wait on at most five lock transactions (30-second outer transaction timeout). No table lock is used.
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

## Candidate Verification & References

```bash
# shared contracts
rtk bun test --cwd packages/shared src/purchase/po/candidates/bucket.schema.test.ts src/purchase/po/candidates/action.schema.test.ts

# backend bucket/scoped endpoint/auth/concurrency tests
rtk bun test --cwd apps/api src/test/purchase/po/candidates/

# frontend service/hooks/routes/components
rtk bunx --cwd apps/web vitest run src/test/purchase/po/candidates/
```

- Feature spec: [`../../../../../../docs/superpowers/specs/2026-08-29-po-candidates-split-design.md`](../../../../../../docs/superpowers/specs/2026-08-29-po-candidates-split-design.md)
- Implementation plan: [`../../../../../../docs/superpowers/plans/2026-08-29-po-candidates-split.md`](../../../../../../docs/superpowers/plans/2026-08-29-po-candidates-split.md)
- Backend scope and errors: [`README.md`](README.md), [`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md), [`../../../AUTH.md`](../../../AUTH.md)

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
