# Purchase PO — Frontend Integration (BE → FE contract)

This doc captures the BE→FE contract. The authoritative Zod schemas live in
`@erp/shared`; the frontend imports them directly (no local mirror).

- PO: `@erp/shared/purchase/po/po.schema`
- Receipt (Plan 2): `@erp/shared/purchase/receipt/receipt.schema`
- Forecast Work Order list: `@erp/shared/forecast/rm/rm-forecast.schema`
- Open-by-RM: `ResponsePurchaseOrderOpenByRmSchema` / `ResponsePurchaseOrderOpenByRmDTO` from `@erp/shared/purchase/po/open-by-rm.schema`
- Open-lines: `QueryPurchaseOrderOpenLinesSchema` / `QueryPurchaseOrderOpenLinesDTO` + `ResponsePurchaseOrderOpenLineSchema` / `ResponsePurchaseOrderOpenLineDTO` from `@erp/shared/purchase/po/open-lines.schema`
- Candidate bucket: `@erp/shared/purchase/po/candidates.schema` + `@erp/shared/purchase/po/candidates/bucket.schema`
- Scoped fragrance action: `@erp/shared/purchase/po/candidates/action.schema`; supplier compare response: `@erp/shared/purchase/po/suppliers.schema`

**Candidate contract gates:** this feature forked in stages at the exact shared
commits below. FE compiles against `@erp/shared`; it never waits for a backend
route or a running API after the contract it consumes has landed.

1. `2332724` — `feat(shared): add PO candidate permissions`
2. `60d9412` — `feat(shared): add PO candidate bucket schema` (bucket list BE/FE fork)
3. `3b6a46a` — `feat(shared): add fragrance draft action contract` (scoped add-action BE/FE fork)

The staged gate is intentional: bucket reads could proceed after `60d9412`;
the later scoped fragrance mutation could proceed only after `3b6a46a`.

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
| PATCH | `/purchase/po/:slug/payment-terms/:term_slug/unpay` | existing category-scoped `pay` permission | 200 |
| GET | `/forecast/rm/workorders` | `forecast:rm:read` | 200 |
| POST | `/purchase/po/:slug/receipts` | `purchase:po:<category>:receive` | 201 (exact replay of a receipt before the QC cutover); a new receipt returns 400 `QC_RECEIPT_REQUIRED` |
| POST | `/purchase/po/receipts/:receipt_slug/reverse` | `purchase:po:<category>:reverse` | 201 (legacy receipt); a QC lot receipt returns 400 `QC_RECEIPT_REQUIRED` |
| GET | `/purchase/po/open/by-rm/:rm_slug` | `purchase:po:read` | 200 |
| GET | `/purchase/po/candidates` | `purchase:po:read` | 200 |
| GET | `/purchase/po/candidates/fragrance` | `purchase:candidates:fragrance:read` | 200 |
| GET | `/purchase/po/candidates/general/local` | `purchase:candidates:general:read` | 200 |
| GET | `/purchase/po/candidates/general/import` | `purchase:candidates:general:read` | 200 |
| GET | `/purchase/po/candidates/:rm_slug/suppliers` | `purchase:po:read` | 200 |
| GET | `/purchase/po/candidates/fragrance/:rm_slug/suppliers` | `purchase:candidates:fragrance:read` | 200 |
| POST | `/purchase/po/candidates/fragrance/:rm_slug/add-to-draft` | fragrance read + create | 201 |
| POST | `/purchase/po/candidates/{fragrance\|general/local\|general/import}/:rm_slug/work-order/approve` | `purchase:po:<category>:candidate-approve` | 200 |
| PUT | `/purchase/po/candidates/{fragrance\|general/local\|general/import}/:rm_slug/correction` | `purchase:po:<category>:candidate-correction` | 200 |
| DELETE | `/purchase/po/candidates/{fragrance\|general/local\|general/import}/:rm_slug/correction` | `purchase:po:<category>:candidate-correction` | 200 |

## Permission Model

| Key | Purpose |
|---|---|
| `purchase:po:read` | List/detail |
| `purchase:po:create` | Create/edit draft |
| `purchase:po:delete` | Delete draft |
| `purchase:po:order` | Order/amend/cancel |
| `purchase:po:<category>:receive` | Legacy receipt route (replay only after the QC cutover); with `qc:incoming:create`, the PO detail `Catat Kedatangan` action |
| `purchase:po:<category>:reverse` | Reverse a legacy receipt; with `qc:incoming:correct`, a QC `RECEIVE` or `COUNT` correction |
| `purchase:po:read` | Forecast RM Open PO drill-down via Purchase-owned read endpoint |
| `forecast:rm:read` | Forecast Work Order picker and Forecast RM page |
| `purchase:candidates:general:read` | General local/import bucket pages |
| `purchase:candidates:fragrance:read` | Fragrance bucket and scoped compare |
| `purchase:candidates:fragrance:create` | Scoped fragrance add/create draft action; valid only with fragrance read |

No non-system Role is auto-granted; assignment is an explicit Role
permission management operation. Route guard / `<Can>` / sidebar all key on these keys.
Open PO drill-down is shown only when the account has `purchase:po:read`; the Forecast RM list can still show the server-owned aggregate field without granting the drill-down.

Role bundles:

| Bundle | Permissions | Effective draft capability |
|---|---|---|
| Buyer general | `candidates:general:read` + `po:read` + `po:create` | `GENERAL_ONLY` |
| Buyer fragrance | `candidates:fragrance:read` + `candidates:fragrance:create` | `FRAGRANCE_ONLY`; scoped compare/add needs **no `poRead` or `poCreate`** |
| Buyer combined | Both bundles | `BOTH` on generic create/replace |
| Legacy reader | `po:read` | Combined card/list and legacy supplier compare only |

Route guards/sidebar hide unavailable surfaces, but backend service classification remains authoritative. Assignment to non-system Roles is manual deployment work, not implied by registry presence.

## Request Shapes (derived at route)

Action bodies derive from `RequestPurchaseOrderSchema` (`.pick` + `.required`).
Normal draft input requires `supplier_slug`, `po_date`, `items[]`; order/delete
require `expected_version`; cancel requires `expected_version` + `reason` +
`cancellations[]`.

**Amend (2026-10-13)** uses its own shared contract
`RequestPurchaseOrderAmendSchema` (`@erp/shared/purchase/po/amend/amend.schema`):
`expected_version` + `reason` plus at least one of `expected_delivery_date`,
`exchange_rate` (negotiated rate, 2026-10-23; same currency: refused while a
term is PAID with `AMEND_RATE_PAID_TERM_EXISTS`, IDR must stay 1), `currency`
(with `exchange_rate`, or else `expected_exchange_rate_history_id`: the latest
`/master/exchange-rates` `id` for a foreign currency, `null` for IDR),
`items[]` (`item_slug`, `unit_price?`, `ordered_qty?`, optional `sync_master_price` with a price — send only
rows whose price or quantity changed), `charges[]` (full replace), and `payment_terms[]`
(`slug?`, `amount`, `due_date` — **nominal**, not percent). The server lets the
last UNPAID term absorb the remainder, keeps PAID terms locked, and requires
terms whenever a PO with terms changes its **supplier payable** (2026-10-14: a
change limited to third-party charges does not). Build the body with
`buildPurchaseOrderAmendPayload` (`features/purchase/po/po-amend-payload.ts`).

**Quantity amend (2026-11-04, hotfix).** `items[].ordered_qty` changes a line of an
`ORDERED` or `PARTIALLY_RECEIVED` PO. The lowest value is cancelled + supplier received
+ legacy missing + quantity in active Incoming documents; a lower value returns 422
`VALIDATION_ERROR` on `items.<i>.ordered_qty`. A raise goes to `manual_qty`. A cut takes the
active `manual_qty` first, then the PO allocations from the newest Work Order (an allocation
that reaches 0 is removed). The Work Order rows never change. Line totals, charges, totals,
and the status (coverage) are recomputed. A PO with terms must resend `payment_terms` when the
supplier payable moves (same rule as a price change). A cut that leaves the whole PO without
effective quantity returns 422: use the cancel action. The `AMENDED` audit adds
`items[].ordered_qty` on both sides for a changed quantity.

**Charge categories (2026-10-14).** Every charge input — draft create/replace,
`PATCH /:slug/financials`, amend — is
`{ label, charge_type, percent_value? | fixed_amount?, category_slug }`;
`category_slug` is required. The picker is `useChargeCategorySelector`
(`features/master/charge-category/use.charge-category-picker.ts`): active
categories plus the categories this PO already carries (taken from
`charges[].category` with the `treatment`/`billed_by` snapshot), so a retired
category never blocks an amend. For a category the PO carries the picker shows
the PO's snapshot classification, which is what the server keeps on resend. Picking a category applies its defaults through
`applyChargeCategoryDefaults` (`features/purchase/po/po-charge-defaults.ts`).
Server rejects an unknown or newly retired category with 422 on
`charges.<i>.category_slug`; the draft drawer and the amend drawer render it on
that charge's picker. Previews use `summarizeChargeScopes`
(`features/purchase/po/po-charge-scope.ts`) and `calculateAmendTotals`
(`po-amend-calc.ts`), which mirror the server rounding; terms balance against
the supplier payable. Contract details: [master charge-category](../../master/charge-category/frontend-integration.md).

Line item input:
```
{ item_slug?, rm_slug, ordered_qty, manual_qty, unit_price,
  expected_delivery_date?, notes?, override_reason?, sync_master_price?,
  allocations[] }
```
Allocation: `{ work_order_id, allocated_qty }`. Quantity is `0.01..1e9` (≤2 dp);
unit price same bounds; totals `≤ 9e13`.

The Draft editor treats `unit_price` as a persisted PO snapshot. It shows a
read-only summary until the buyer selects `Edit Harga`; the numeric input and
one-shot `sync_master_price` command then become visible. The frontend keeps a
non-wire master-price baseline to require `override_reason` before submit when
the entered price differs. Initial edit hydration preserves the stored price,
while changing RM autofills the new supplier/RM master price unless the buyer
already typed a price. Backend 422 price validation returns detail path
`items.<index>.override_reason`.

## Payment-term unpay contract (Phase 2a)

The UI imports `RequestPurchaseOrderPaymentTermUnpaySchema` and
`RequestPurchaseOrderPaymentTermUnpayDTO` directly from
`@erp/shared/purchase/po/po.schema`; there is no frontend schema mirror.

```ts
export const RequestPurchaseOrderPaymentTermUnpaySchema = z.object({
  expected_version: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
}).strict();
export type RequestPurchaseOrderPaymentTermUnpayDTO = z.input<typeof RequestPurchaseOrderPaymentTermUnpaySchema>;
```

The service sends `PATCH /purchase/po/:slug/payment-terms/:term_slug/unpay`
with `{ expected_version, reason }` and parses the 200 response as
`ResponsePurchaseOrderSchema`. Both path segments must be URL-encoded. The
existing category-specific `pay` permission is required; stale versions return
409 and should trigger the existing PO refresh/conflict flow. Invalid payload
and an already-unpaid term return 400; the DRAFT domain rule returns 422;
missing PO/term returns 404. The `PAYMENT_TERM_UNPAID` timeline entry contains
a nonblank reason and a non-null paid snapshot (`paid_at`, `paid_by`) in
`before`.

Manual browser verification is defined in
[`docs/testing/purchase-po-fe-uit.md`](../../../../../../docs/testing/purchase-po-fe-uit.md).

## Candidate Bucket Contract

All three bucket list endpoints accept the same optional query fields and return the same row schema. Bucket selection is in the path, not the query.

### Authoritative shared schema blocks (verbatim; keep synced)

The following blocks are copied verbatim from the current shared sources. They
are self-contained together: `bucket.schema.ts` extends the base declarations
from `candidates.schema.ts`. Any shared-schema change must update these blocks
in the same documentation commit.

Source: `packages/shared/src/purchase/po/candidates.schema.ts`

```ts
import { z } from "zod";
import { zQueryNumber } from "../../lib/boundary.js";

export const QueryPurchaseRmCandidateSchema = z.object({
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
});
export type QueryPurchaseRmCandidateDTO = z.infer<typeof QueryPurchaseRmCandidateSchema>;

export const ResponsePurchaseRmCandidateSchema = z.object({
  rm_slug: z.string(),
  rm_code: z.string().nullable(),
  rm_name: z.string(),
  uom: z.string().nullable(),
  month: z.number().int(),
  year: z.number().int(),
  approved_qty: z.number(),
});
export type ResponsePurchaseRmCandidateDTO = z.infer<typeof ResponsePurchaseRmCandidateSchema>;
```

Source: `packages/shared/src/purchase/po/candidates/bucket.schema.ts`

```ts
import { z } from "zod";
import { SupplierCurrency, SupplierSource } from "../../../enums.js";
import {
  QueryPurchaseRmCandidateSchema,
  ResponsePurchaseRmCandidateSchema,
} from "../candidates.schema.js";

export { QueryPurchaseRmCandidateSchema };
export type { QueryPurchaseRmCandidateDTO } from "../candidates.schema.js";

export const ResponsePurchaseRmCandidateBucketSchema = ResponsePurchaseRmCandidateSchema.extend({
  supplier_slug: z.string(),
  supplier_name: z.string(),
  source: z.enum(SupplierSource),
  unit_price: z.number().nonnegative(),
  currency: z.enum(SupplierCurrency),
  min_buy: z.number().nonnegative().nullable(),
  locked_rate: z.object({
    rates: z.object({ USD: z.number().positive(), CNY: z.number().positive(), EUR: z.number().positive(), JPY: z.number().positive() }),
    fetched_at: zDate,
  }).nullable(),
});

export type ResponsePurchaseRmCandidateBucketDTO = z.infer<
  typeof ResponsePurchaseRmCandidateBucketSchema
>;
```

Source: `packages/shared/src/purchase/po/candidates/action.schema.ts`

```ts
import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import { PurchaseExchangeRateSchema, PurchaseQuantitySchema } from "../po.schema.js";

const CandidateDraftBase = {
  supplier_slug: z.string().trim().min(1).max(255),
  qty: PurchaseQuantitySchema,
  unit_price: UnitPriceSchema, // @erp/shared/lib/unit-price — ≤ 4 decimals (2026-10-15)
};

export const RequestPurchaseRmCandidateDraftActionSchema = z.discriminatedUnion(
  "currency",
  [
    z.object({ ...CandidateDraftBase, currency: z.literal("IDR") }).strict(),
    ...(["USD", "CNY", "EUR"] as const).map((currency) =>
      z
        .object({
          ...CandidateDraftBase,
          currency: z.literal(currency),
          exchange_rate: PurchaseExchangeRateSchema,
          exchange_rate_date: zDate,
        })
        .strict(),
    ),
  ],
);
export type RequestPurchaseRmCandidateDraftActionDTO = z.input<
  typeof RequestPurchaseRmCandidateDraftActionSchema
>;
```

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
| `unit_price` | `number` | no | Preferred supplier unit price in `currency` |
| `currency` | `"IDR" \| "USD" \| "CNY" \| "EUR" \| "JPY"` | no | Preferred supplier currency; FE sums `work_order_quantity × unit_price` per currency and shows `≈ IDR` via `GET /master/exchange-rates` when any row is non-IDR |
| `min_buy` | `number` | yes | Preferred supplier MOQ, shown as the "MOQ" column of the candidate print (Cetak / PDF) |
| `locked_rate` | `{ rates: { USD, CNY, EUR, JPY }, fetched_at }` | yes | Snapshot locked at Work Order approval. Approval picks the newest `exchange_rate_history` row with all four rates > 0 and records `exchange_rate_fetched_at` in the Work Order history; a quantity edit that demotes the Work Order to DRAFT clears it. FE labels: `kurs terkunci <tanggal>` (locked), `kurs live <tanggal>` (DRAFT), `belum terkunci` (APPROVED without a lock). Add to PO defaults its rate input to this locked rate, else the live rate; the user can change it. |

### Supplier compare response (`ResponsePurchaseRmSupplierCompareDTO`)

| Field | Type |
|---|---|
| `rm_slug` | `string` |
| `rm_code` | `string \| null` |
| `rm_name` | `string` |
| `uom` | `string \| null` |
| `suppliers[]` | `{ supplier_slug, supplier_code, supplier_name, currency, unit_price, min_buy, lead_time, is_preferred, merge_draft }[]`. `merge_draft: { slug, exchange_rate } \| null` (2026-10-23) is the draft Add To PO merges into; a merge keeps that draft's rate |

Within `suppliers[]`, `currency` is `IDR | USD | CNY | EUR`; `min_buy` and `lead_time` are nullable, and all other fields are required.

### Scoped fragrance add request and response

`RequestPurchaseRmCandidateDraftActionSchema` is strict and discriminated by `currency`:

| Variant | Exact JSON body |
|---|---|
| IDR | `{ supplier_slug: string, qty: number, unit_price: number, currency: "IDR" }` |
| Foreign | `{ supplier_slug: string, qty: number, unit_price: number, currency: "USD" \| "CNY" \| "EUR", exchange_rate: number, exchange_rate_date: ISO date string }` |
| Both | `idempotency_key: UUID` (2026-10-23), one per dialog open; a replay of the same payload returns the first draft (no qty change), another payload under the key is 409 `IDEMPOTENCY_CONFLICT` |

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
| `POST /purchase/po/candidates/<bucket>/:rm_slug/work-order/approve` | `approveCandidateWorkOrder(scope, rmSlug, body)` | mutation (no query option) | `useActionApproveCandidateWorkOrder(scope)` |
| `PUT /purchase/po/candidates/<bucket>/:rm_slug/correction` | `saveCandidateCorrection(scope, rmSlug, body)` | mutation (no query option) | `useFormCandidateCorrection(scope)` |
| `DELETE /purchase/po/candidates/<bucket>/:rm_slug/correction` | `deleteCandidateCorrection(scope, rmSlug, body)` | mutation (no query option) | `useActionDeleteCandidateCorrection(scope)` |

Approve, correction and correction-delete mutations invalidate `candidatesKeys.all` and `forecastRmKeys.all`, since Work Order state is shared with Forecast RM. The detail sheet (`RmSupplierCompareDialog`) renders `CandidateWorkOrderPanel` for both DRAFT and APPROVED rows; Approve shows for DRAFT only behind `<Can perm={poPermission(scope, "candidate-approve")}>`, and the correction form behind `candidate-correction`. An existing proposal shows a destructive "Hapus koreksi" button that opens a confirmation dialog before `DELETE` (replacing the former "Kosongkan koreksi" null clear).

`candidatesKeys.bucket(bucket, query)` separates the three bucket caches under `candidatesKeys.all`; scoped add invalidates all candidate and PO keys.

The fragrance scoped compare/add path intentionally avoids `purchase:po:read`: a fragrance buyer with fragrance read+create can complete the workflow and receives a non-linked success notification. General compare and generic PO Detail remain legacy surfaces protected by `purchase:po:read`; only holders of that permission can navigate to `/purchase/po/:slug`. Without it, candidate lists remain read-only unless the user has the matching scoped create capability.

### Candidate frontend data layer (current code and replacement contract; keep synced)

The service, query, read-hook, and scoped-action blocks are executable copies of
the named current frontend files. The general/legacy replacement block is a
contract-complete illustration anchored to its exact source file; it makes all
optional line fields explicit so documentation cannot accidentally endorse a
lossy generic replacement. General bucket reads use their dedicated endpoints;
general and legacy supplier compare/add retain the generic PO flow. Fragrance
compare/add uses only the scoped fragrance endpoints.

Source: `apps/web/src/features/purchase/po/candidates/candidates.service.ts`

```ts
import { apiFetch } from "@/lib/api";
import {
    QueryPurchaseRmCandidateSchema,
    ResponsePurchaseRmCandidateSchema,
    type QueryPurchaseRmCandidateDTO,
    type ResponsePurchaseRmCandidateDTO,
} from "@erp/shared/purchase/po/candidates.schema";
import {
    ResponsePurchaseRmSupplierCompareSchema,
    type ResponsePurchaseRmSupplierCompareDTO,
} from "@erp/shared/purchase/po/suppliers.schema";
import {
    ResponsePurchaseRmCandidateBucketSchema,
    type ResponsePurchaseRmCandidateBucketDTO,
} from "@erp/shared/purchase/po/candidates/bucket.schema";
import {
    RequestPurchaseRmCandidateDraftActionSchema,
    type RequestPurchaseRmCandidateDraftActionDTO,
} from "@erp/shared/purchase/po/candidates/action.schema";
import {
    ResponsePurchaseOrderSchema,
    type ResponsePurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";

const BASE = "/purchase/po/candidates";

export const listCandidates = (
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateDTO[]> => {
    const { month, year } = QueryPurchaseRmCandidateSchema.parse(query);
    return apiFetch<ResponsePurchaseRmCandidateDTO[]>(BASE, {
        searchParams: { month, year },
    }).then((response) => ResponsePurchaseRmCandidateSchema.array().parse(response));
};

export const listFragranceCandidates = (
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
    const { month, year } = QueryPurchaseRmCandidateSchema.parse(query);
    return apiFetch<ResponsePurchaseRmCandidateBucketDTO[]>(`${BASE}/fragrance`, {
        searchParams: { month, year },
    }).then((response) => ResponsePurchaseRmCandidateBucketSchema.array().parse(response));
};

export const listGeneralLocalCandidates = (
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
    const { month, year } = QueryPurchaseRmCandidateSchema.parse(query);
    return apiFetch<ResponsePurchaseRmCandidateBucketDTO[]>(`${BASE}/general/local`, {
        searchParams: { month, year },
    }).then((response) => ResponsePurchaseRmCandidateBucketSchema.array().parse(response));
};

export const listGeneralImportCandidates = (
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
    const { month, year } = QueryPurchaseRmCandidateSchema.parse(query);
    return apiFetch<ResponsePurchaseRmCandidateBucketDTO[]>(`${BASE}/general/import`, {
        searchParams: { month, year },
    }).then((response) => ResponsePurchaseRmCandidateBucketSchema.array().parse(response));
};

export const listSuppliers = (rmSlug: string): Promise<ResponsePurchaseRmSupplierCompareDTO> =>
    apiFetch<ResponsePurchaseRmSupplierCompareDTO>(`${BASE}/${encodeURIComponent(rmSlug)}/suppliers`)
        .then((response) => ResponsePurchaseRmSupplierCompareSchema.parse(response));

export const listFragranceSuppliers = (rmSlug: string): Promise<ResponsePurchaseRmSupplierCompareDTO> =>
    apiFetch<ResponsePurchaseRmSupplierCompareDTO>(`${BASE}/fragrance/${encodeURIComponent(rmSlug)}/suppliers`)
        .then((response) => ResponsePurchaseRmSupplierCompareSchema.parse(response));

export const addFragranceCandidateToDraft = (
    rmSlug: string,
    body: RequestPurchaseRmCandidateDraftActionDTO,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/fragrance/${encodeURIComponent(rmSlug)}/add-to-draft`, {
        method: "POST",
        json: RequestPurchaseRmCandidateDraftActionSchema.parse(body),
    }).then((response) => ResponsePurchaseOrderSchema.parse(response));
```

Source: `apps/web/src/features/purchase/po/candidates/candidates.queries.ts`

```ts
import { queryOptions } from "@tanstack/react-query";
import type { QueryPurchaseRmCandidateDTO } from "@erp/shared/purchase/po/candidates.schema";
import * as candidatesService from "./candidates.service";

export type CandidateBucket = "fragrance" | "general-local" | "general-import";

export const candidatesKeys = {
    all: ["purchase-po-candidates"] as const,
    list: (query: QueryPurchaseRmCandidateDTO) => [...candidatesKeys.all, "list", query] as const,
    suppliers: (rmSlug: string) => [...candidatesKeys.all, "suppliers", rmSlug] as const,
    fragranceSuppliers: (rmSlug: string) => [...candidatesKeys.all, "fragrance-suppliers", rmSlug] as const,
    bucket: (bucket: CandidateBucket, query: QueryPurchaseRmCandidateDTO) =>
        [...candidatesKeys.all, "bucket", bucket, query] as const,
};

export const candidatesQueries = {
    list: (query: QueryPurchaseRmCandidateDTO) => queryOptions({
        queryKey: candidatesKeys.list(query),
        queryFn: () => candidatesService.listCandidates(query),
    }),
    suppliers: (rmSlug: string) => queryOptions({
        queryKey: candidatesKeys.suppliers(rmSlug),
        queryFn: () => candidatesService.listSuppliers(rmSlug),
    }),
    fragranceSuppliers: (rmSlug: string) => queryOptions({
        queryKey: candidatesKeys.fragranceSuppliers(rmSlug),
        queryFn: () => candidatesService.listFragranceSuppliers(rmSlug),
    }),
    fragrance: (query: QueryPurchaseRmCandidateDTO) => queryOptions({
        queryKey: candidatesKeys.bucket("fragrance", query),
        queryFn: () => candidatesService.listFragranceCandidates(query),
    }),
    generalLocal: (query: QueryPurchaseRmCandidateDTO) => queryOptions({
        queryKey: candidatesKeys.bucket("general-local", query),
        queryFn: () => candidatesService.listGeneralLocalCandidates(query),
    }),
    generalImport: (query: QueryPurchaseRmCandidateDTO) => queryOptions({
        queryKey: candidatesKeys.bucket("general-import", query),
        queryFn: () => candidatesService.listGeneralImportCandidates(query),
    }),
};
```

Source: `apps/web/src/features/purchase/po/candidates/use.candidates.ts` (the
complete current read/query-wrapper hooks and scoped action/invalidation; the
general add implementation remains in this same source file and composes
`poQueries` + `useFormPurchaseOrder` rather than calling the scoped endpoint):

```ts
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import { candidatesKeys, candidatesQueries } from "./candidates.queries";
import { purchasePoKeys } from "../po.queries";
import * as candidatesService from "./candidates.service";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestPurchaseRmCandidateDraftActionDTO } from "@erp/shared/purchase/po/candidates/action.schema";

export function useRmCandidates(month: number, year: number) {
    return useQuery(candidatesQueries.list({ month, year }));
}

export function useFragranceRmCandidates(month: number, year: number) {
    return useQuery(candidatesQueries.fragrance({ month, year }));
}

export function useGeneralLocalRmCandidates(month: number, year: number) {
    return useQuery(candidatesQueries.generalLocal({ month, year }));
}

export function useGeneralImportRmCandidates(month: number, year: number) {
    return useQuery(candidatesQueries.generalImport({ month, year }));
}

export function useRmCandidateSuppliers(rmSlug: string | null) {
    const options = candidatesQueries.suppliers(rmSlug ?? "");
    return useQuery({
        queryKey: options.queryKey,
        queryFn: rmSlug === null ? skipToken : options.queryFn,
    });
}

export function useFragranceRmCandidateSuppliers(rmSlug: string | null) {
    const options = candidatesQueries.fragranceSuppliers(rmSlug ?? "");
    return useQuery({
        queryKey: options.queryKey,
        queryFn: rmSlug === null ? skipToken : options.queryFn,
    });
}

export function useActionAddFragranceRmCandidateToPo() {
    const queryClient = useQueryClient();
    return useMutation<ResponsePurchaseOrderDTO, ApiClientError, { rmSlug: string; body: RequestPurchaseRmCandidateDraftActionDTO }>({
        mutationFn: ({ rmSlug, body }) => candidatesService.addFragranceCandidateToDraft(rmSlug, body),
        onSuccess: () => {
            void Promise.all([
                queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
                queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" }),
            ]);
        },
    });
}
```

General/legacy add is deliberately not re-described as a fragrance action: the
current `useActionAddRmCandidateToPo` below fetches the latest general supplier
draft through `poQueries`, then calls generic PO create/replace. Its successful
mutation invalidates `candidatesKeys.all`; the underlying PO form mutations own
PO-key invalidation. The scoped fragrance action above never uses that generic
client composition.

Source of truth: `apps/web/src/features/purchase/po/candidates/use.candidates.ts`.
The contract-complete block below documents the general/legacy action, including
the item fields that generic PO replacement must preserve. Existing mapped rows
retain `expected_delivery_date`, `notes`, and `override_reason`; a newly appended
candidate initializes those optional values to `null`.

```ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import { candidatesKeys } from "./candidates.queries";
import { poQueries } from "../po.queries";
import { useFormPurchaseOrder } from "../use.po";
import type {
    RequestPurchaseOrderDTO,
    ResponsePurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";
import type { ResponseExchangeRateDTO } from "@erp/shared/master/exchange-rate/exchange-rate.schema";

type PurchaseOrderItemInputDTO = NonNullable<RequestPurchaseOrderDTO["items"]>[number];

type CandidatePoBaseInput = {
    supplier_slug: string;
    rm_slug: string;
    qty: number;
    unit_price: number;
};

type CandidateIdrPoInput = CandidatePoBaseInput & { currency: "IDR" };
type CandidateForeignPoInput = CandidatePoBaseInput & {
    currency: Exclude<NonNullable<RequestPurchaseOrderDTO["currency"]>, "IDR">;
    exchange_rate: ResponseExchangeRateDTO["rates"][Exclude<NonNullable<RequestPurchaseOrderDTO["currency"]>, "IDR">];
    exchange_rate_date: string;
};

export type AddRmCandidateToPoInput = CandidateIdrPoInput | CandidateForeignPoInput;

export function useActionAddRmCandidateToPo() {
    const queryClient = useQueryClient();
    const { create, replace } = useFormPurchaseOrder();

    return useMutation<ResponsePurchaseOrderDTO, ApiClientError, AddRmCandidateToPoInput>({
        mutationFn: async (input) => {
            const existing = await queryClient.fetchQuery(
                poQueries.list({ status: "DRAFT", supplier_slug: input.supplier_slug, take: 1, sort_by: "created_at", sort_order: "desc" }),
            );
            const draftRow = existing.items[0];

            if (!draftRow) {
                const exchangeFields = input.currency === "IDR"
                    ? {}
                    : {
                          exchange_rate: input.exchange_rate,
                          exchange_rate_date: input.exchange_rate_date,
                      };

                return create.mutateAsync({
                    supplier_slug: input.supplier_slug,
                    po_date: new Date().toISOString(),
                    ...exchangeFields,
                    items: [{
                        rm_slug: input.rm_slug,
                        ordered_qty: input.qty,
                        manual_qty: input.qty,
                        unit_price: input.unit_price,
                        allocations: [],
                    }],
                });
            }

            const detail = await queryClient.fetchQuery(poQueries.detail(draftRow.slug));
            const existingItem = (detail.items ?? []).find((item) => item.rm.slug === input.rm_slug);

            const toRequestItem = (item: NonNullable<ResponsePurchaseOrderDTO["items"]>[number]): PurchaseOrderItemInputDTO => {
                const isMergeTarget = existingItem !== undefined && item.rm.slug === input.rm_slug;
                return {
                    item_slug: item.slug,
                    rm_slug: item.rm.slug,
                    ordered_qty: isMergeTarget ? item.ordered_qty + input.qty : item.ordered_qty,
                    manual_qty: isMergeTarget ? item.manual_qty + input.qty : item.manual_qty,
                    unit_price: item.unit_price,
                    expected_delivery_date: item.expected_delivery_date?.toISOString() ?? null,
                    notes: item.notes,
                    override_reason: item.override_reason,
                    allocations: item.allocations.map((a) => ({ work_order_id: a.work_order_id, allocated_qty: a.allocated_qty })),
                };
            };

            const items: PurchaseOrderItemInputDTO[] = existingItem
                ? (detail.items ?? []).map(toRequestItem)
                : [...(detail.items ?? []).map(toRequestItem), {
                    rm_slug: input.rm_slug,
                    ordered_qty: input.qty,
                    manual_qty: input.qty,
                    unit_price: input.unit_price,
                    expected_delivery_date: null,
                    notes: null,
                    override_reason: null,
                    allocations: [],
                }];

            return replace.mutateAsync({
                slug: draftRow.slug,
                body: {
                    supplier_slug: detail.supplier.slug,
                    po_date: detail.po_date.toISOString(),
                    ...(detail.currency === "IDR" ? {} : {
                        exchange_rate: detail.exchange_rate,
                        exchange_rate_date: detail.exchange_rate_date?.toISOString() ?? null,
                    }),
                    expected_version: detail.version,
                    items,
                },
            });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" });
        },
    });
}
```

## Concurrency & Error Contract

- All lifecycle mutations send `expected_version`; a 409 (stale) means the FE
  must refetch and reapply intentional edits.
- Missing/invalid authentication is 401 (the FE refreshes once, then redirects if retry fails). Boundary parse failures are 400; permission/scope failures are 403; not-found is 404; stale state is 409; domain rule failures are 422.
- Candidate scope failures are intentionally generic 403: `Fragrance candidate access is not permitted`; generic create/replace scope failures use `Purchase Order draft write is not permitted`. FE must not infer whether an RM/supplier exists or is fragrance from this response.
- Scoped fragrance add returns 201 whether a new supplier draft is created or the latest supplier draft is updated. Refetch/invalidate candidate and PO caches after success.
- Scoped fragrance adds are serialized per supplier with `pg_advisory_xact_lock(hashtext("purchase:po:fragrance-draft"), hashtext(supplier_slug))`. Lock ownership is isolated in `advisoryLockPrisma` on a dedicated pool capped at five connections; delegated PO transactions use the main pool. Therefore one supplier cannot lose concurrent additions, different suppliers can progress in parallel, and one API process can own/wait on at most five lock transactions (30-second outer transaction timeout).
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
- `subtotal_amount(_idr)` = goods, `supplier_payable_amount(_idr)` = goods +
  supplier-billed charges (payment-term basis; "Tagihan supplier"),
  `total_amount(_idr)` = cash-out total ("Total kas keluar").
- `charges[]` carry `category { slug, name }`, `treatment`, `billed_by`.
  Detail adds `charge_breakdown` (`third_party`, `landed_cost`, `input_vat`,
  `prepaid_tax`, `period_expense`, each `{ amount, amount_idr }`), rendered by
  `PoChargeBreakdownCard`; it also flags Σ terms ≠ supplier payable (possible
  after a remainder cancel).
- Approval preview adds `supplier_payable_amount(_idr)` and
  `third_party_amount(_idr)`.

## Open-by-RM Contract (Plan 3)

`GET /purchase/po/open/by-rm/:rm_slug` returns `ResponsePurchaseOrderOpenByRmSchema` and is owned by Purchase. It is the only FE drill-down source for Open PO source lines in Forecast RM.

Field ownership:

| Field | Owner | Meaning |
|---|---|---|
| `rm` | Purchase read model | Public RM snapshot for the requested slug |
| `ordered_qty` | Purchase | Sum of ordered quantities from open PO lines |
| `net_received_qty` | Purchase + receipt persistence | Supplier received quantity: normal receipts minus linked reversals, plus net QC count corrections |
| `cancelled_qty` | Purchase | Explicit cancelled remainder |
| `open_qty` | Purchase | `open_qty = max(ordered_qty - cancelled_qty - net_received_qty - net_missing_qty, 0)` |
| `lines[]` | Purchase | PO-level drill-down, ordered by PO date/number |

`net_missing_qty` is an internal receipt-history aggregation (`RECEIPT missing_qty` minus `REVERSAL missing_qty`) used in this calculation; it is not separately exposed in the public response schema.

The top-level quantity fields aggregate all eligible open lines. `lines[]` is capped at 500 ordered detail rows; do not recompute or replace top-level totals from this payload when the cap is reached.

The endpoint includes all PO months; Bulan PO is `po_date`, not receipt date. `DRAFT`, `RECEIVED`, and `CANCELLED` documents are excluded.

Current frontend service (`apps/web/src/features/purchase/po/po.service.ts`):

```ts
import { apiFetch } from "@/lib/api";
import {
    ResponsePurchaseOrderOpenByRmSchema,
    type ResponsePurchaseOrderOpenByRmDTO,
} from "@erp/shared/purchase/po/open-by-rm.schema";

const BASE = "/purchase/po";

export const openByRm = (rmSlug: string): Promise<ResponsePurchaseOrderOpenByRmDTO> =>
    apiFetch<ResponsePurchaseOrderOpenByRmDTO>(`${BASE}/open/by-rm/${encodeURIComponent(rmSlug)}`)
        .then((response) => ResponsePurchaseOrderOpenByRmSchema.parse(response));
```

Current query-options factory (`apps/web/src/features/purchase/po/po.queries.ts`):

```ts
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { ResponsePurchaseOrderOpenByRmDTO } from "@erp/shared/purchase/po/open-by-rm.schema";
import * as poService from "./po.service";

export const purchasePoKeys = {
    all: ["purchase-po"] as const,
    openByRm: (rmSlug: string) => [...purchasePoKeys.all, "open-by-rm", rmSlug] as const,
};

export const poQueries = {
    openByRm: (rmSlug: string) =>
        queryOptions({
            queryKey: purchasePoKeys.openByRm(rmSlug),
            queryFn: () => poService.openByRm(rmSlug),
        }),
};

export type PurchasePoOpenByRmData = ResponsePurchaseOrderOpenByRmDTO;
```

Current hook (`apps/web/src/features/purchase/po/use.po.ts`):

```ts
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ResponsePurchaseOrderOpenByRmDTO } from "@erp/shared/purchase/po/open-by-rm.schema";
import { poQueries, purchasePoKeys } from "./po.queries";

/** Open-by-RM aggregate, disabled unless the RM is seeded. */
export function usePurchaseOpenByRm(rmSlug: string | null) {
    const options = poQueries.openByRm(rmSlug ?? "");
    return useQuery({
        queryKey: options.queryKey,
        queryFn: rmSlug === null ? skipToken : options.queryFn,
    });
}
```

Real HTTP response-parse evidence is `test("Open-by-RM requires purchase:po:read and returns schema-valid data")` in `apps/api/src/test/purchase/po/po.routes.test.ts`. It requests `GET /api/app/purchase/po/open/by-rm/${rmSlug}` and validates the real `await ok.json()` envelope with `z.object({ data: ResponsePurchaseOrderOpenByRmSchema }).safeParse(...)`. Backend service coverage is `apps/api/src/test/purchase/po/open-by-rm/open-by-rm.service.test.ts`.

## Flat Open-Line Contract

`GET /purchase/po/open-lines` accepts `QueryPurchaseOrderOpenLinesDTO` and returns `PaginatedResponse<ResponsePurchaseOrderOpenLineDTO, QueryPurchaseOrderOpenLinesDTO>`.

| Query field | Rules |
|---|---|
| `category` | required `FRAGRANCE \| IMPORT \| LOCAL`; exact read permission enforced |
| `search` | optional RM name/code or PO number |
| `supplier_slug` | optional exact supplier slug |
| `po_month`, `po_year` | optional validated URL integers; month `1..12`, year `>=2000` |
| `page`, `take` | defaults `1`/`25`; take max `100` |
| `sort_by`, `sort_order` | `po_date \| po_number`, `asc \| desc`; defaults `po_date desc` |

Each response item is `{ po_slug, po_number, po_date, estimated_arrival_date, status, supplier: { slug, name }, rm: { slug, code, name }, uom, ordered_qty, net_received_qty, open_qty }`. Status is always `ORDERED` or `PARTIALLY_RECEIVED`; only rows with `open_qty > 0` are emitted. `estimated_arrival_date` is `po_date + lead_time` from the PO supplier's RM material row (`null` when the lead time is not registered). `cancelled_qty`, `net_missing_qty`, item IDs, and database foreign keys are internal and not sent.

Frontend mapping:

| Endpoint | Service | Query option | Hook |
|---|---|---|---|
| `GET /purchase/po/open-lines` | `poService.listOpenLines` | `poQueries.openLines` | `usePurchaseOrderOpenLinesQuery` |

The three Open category route loaders and their page hooks consume the same `poQueries.openLines` option. Draft routes continue to use `poQueries.list`.

## Cache Invalidation

After order/amend/cancel and receipt/reversal, invalidate:

- `purchase-po`
- `purchase-receipt`
- `forecast-rm`
- `inventory-rm-stock`

Purchase lifecycle and receipt mutations must invalidate both `purchase-po` and `forecast-rm`; Forecast RM available/recommendation values depend on Purchase Open PO.

Charge category master mutations invalidate `["master.charge-category"]` (`type: "all"`), which also refreshes the PO picker cache.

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

## QC Incoming cutover (2026-10-19)

New receipts go through QC Incoming. See [QC Incoming FE](../../qc/incoming/frontend-integration.md) and [README.md](README.md) §QC Incoming cutover.

- The PO detail shows `Catat Kedatangan` for a receivable PO when the actor has `qc:incoming:create` and the category receive key. It opens `IncomingCreateDialog`.
- The PO detail shows `PurchaseOrderQCCoverage` for a PO that is not `DRAFT` or `PENDING_APPROVAL`. Per item it shows `ordered_qty`, `qc.active_incoming_qty`, `qc.received_qc_qty`, `qc.count_adjustment_qty`, `qc.in_qc_qty`, and `qc.supplier_open_qty` (fallback `open_qty`). With `qc:incoming:read`, it also lists the Incoming documents of the PO.
- `POST /purchase/po/:slug/receipts` returns 400 `QC_RECEIPT_REQUIRED` for a new receipt. Only an exact retry of a receipt posted before the cutover returns 201.
- A receipt item of a QC lot has `is_reversible: false`, `qc_lot`, and `count_adjustment_qty`. The receipt has `qc_incoming`.
- `net_received_qty` includes the net count corrections. `missing_qty` is the legacy settled missing quantity only.
- The PO list `open_qty` is the sum of the per-line open quantity (CR-9). For a PO with an over-received line, it can be higher than before.
- QC mutations that change the coverage invalidate `purchasePoKeys.all`, `discrepancyKeys.all`, `candidatesKeys.all`, and `forecastRmKeys.all`.
# Deleted draft audit history

Routes `/purchase/po/deleted-drafts` and `/purchase/po/deleted-drafts/$id`
use the canonical `@erp/shared/purchase/po/po-deletion-audit.schema`,
`po-deletion-audit.service.ts`, and `po-deletion-audit.queries.ts`.
Both route loaders and components share the same query factory. The Purchase
sidebar and route guards require any category PO read key; backend record-level
filtering remains authoritative. No Supplier master permission is required to
read saved history and no mutation controls are offered.

The list provides slug search, pagination and reload; details show deletion
actor, timestamp, reason, saved version and readonly draft contents. Category
and supplier name are snapshots, not live supplier lookups. Legacy uncategorized
records are visible only to system accounts. Internal IDs/FKs are not included
in public snapshot output.

Browser/UAT verification: skipped at the user's explicit request for this task;
automated logic/UI tests and build do not establish browser acceptance.
