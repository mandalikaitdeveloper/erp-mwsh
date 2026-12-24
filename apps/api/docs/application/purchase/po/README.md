# Purchase POS Open — Backend Scope

> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history. The tables stay dormant until a later cleanup.

- **Base path:** `/api/app/purchase/po` (+ Forecast-owned `GET /api/app/forecast/rm/workorders`)
- **Source folder:** `apps/api/src/modules/application/purchase/po/`
- **Tests path:** `apps/api/src/test/purchase/po/po.*.test.ts` and `apps/api/src/test/purchase/po/candidates/**/*.test.ts`
- **Prisma model:** `PurchaseOrder`, `PurchaseOrderItem`, `POWorkOrderAllocation`, `PurchaseOrderChange`, `PurchaseReceipt`, `PurchaseReceiptItem`, `PurchaseReceiptQuantityCorrection`, `PurchaseDocumentSequence`
- **Description:** One supplier/currency Purchase Order with multiple RM lines, Forecast Work Order allocation, draft → order → amend → cancel lifecycle, atomic receipt/reversal stock posting, and Plan 3 Open-by-RM read model for Forecast RM.

## Scope & Features

### Deleted draft history (2026-09-29)

- `GET /purchase/po/deleted-drafts`: paginated immutable audit summaries.
- `GET /purchase/po/deleted-drafts/:id`: audit detail with the saved draft
  contents (header, RM lines/allocations, charges, terms, changes, approvals).
- Each route requires any registered `purchase:po:{category}:read` key;
  the service scopes both records and counts to the category saved at deletion.
  Supplier edits/removal do not change this historical access scope.
- Older snapshots without a saved category are system-account-only; no
  category is guessed or backfilled. Cross-category/unknown detail returns 404.
- Query: `search` (draft slug, max 100 characters), optional `category`,
  `page` (1–100000), `take` (1–100, default 20). Unauthorized category: 403;
  invalid pagination/UUID: 400. Both endpoints return 200 on success.
- Contract: `@erp/shared/purchase/po/po-deletion-audit.schema`.
  List omits `snapshot`; detail includes JSON preserving stored decimal/date
  values, with internal IDs/FKs and `deleted_at` removed. No restore/edit API.
- No Prisma model or migration change; the existing audit JSON now also stores
  category and supplier name inside the existing deletion transaction.
- Tests: `src/test/purchase/po/po-deletion-audit.routes.test.ts` plus the
  existing PO service/route deletion regression tests.

> The `backend-dev-flow` layer order and per-layer skills (Schema → Service → Controller/Routes → Testing) apply. Read the approved design: `docs/superpowers/specs/2026-08-11-purchase-po-open-design.md`.

| Feature | Endpoint | Permission | Success |
|---|---|---|---|
| List PO docs | `GET /purchase/po` | `purchase:po:read` | 200 |
| List lifecycle PO lines (per item) | `GET /purchase/po/lines` | any category read; rows limited to readable categories | 200 |
| Create PO draft | `POST /purchase/po` | `purchase:po:create` OR fragrance-create; data-scoped below | 201 |
| PO detail | `GET /purchase/po/:slug` | `purchase:po:read` | 200 |
| Replace draft | `PUT /purchase/po/:slug` | `purchase:po:create` OR fragrance-create; data-scoped below | 200 |
| Delete draft | `DELETE /purchase/po/:slug` | `purchase:po:delete` | 200 |
| Order (publish) | `PATCH /purchase/po/:slug/order` | `purchase:po:order` | 200 |
| Amend ordered (ETA, price, currency, charges, nominal terms) | `PATCH /purchase/po/:slug/amend` | `purchase:po:order` | 200 |
| Cancel remainder | `PATCH /purchase/po/:slug/cancel` | `purchase:po:order` | 200 |
| Forecast Work Order list | `GET /forecast/rm/workorders` | `forecast:rm:read` | 200 |
| Post receipt (legacy route: exact replay only; a new receipt returns 400 `QC_RECEIPT_REQUIRED`) | `POST /purchase/po/:slug/receipts` | `purchase:po:<category>:receive` | 201 |
| Reverse receipt line (legacy receipt only; a QC lot receipt returns 400 `QC_RECEIPT_REQUIRED`) | `POST /purchase/po/receipts/:receipt_slug/reverse` | `purchase:po:<category>:reverse` | 201 |
| Open PO by RM | `GET /purchase/po/open/by-rm/:rm_slug` | `purchase:po:read` | 200 |
| Flat Open PO RM lines | `GET /purchase/po/open-lines` | exact `purchase:po:{category}:read` | 200 |
| Legacy combined RM candidates | `GET /purchase/po/candidates` | `purchase:po:read` | 200 |
| Fragrance candidates | `GET /purchase/po/candidates/fragrance` | `purchase:candidates:fragrance:read` | 200 |
| General local candidates | `GET /purchase/po/candidates/general/local` | `purchase:candidates:general:read` | 200 |
| General import candidates | `GET /purchase/po/candidates/general/import` | `purchase:candidates:general:read` | 200 |
| Legacy combined supplier compare | `GET /purchase/po/candidates/:rm_slug/suppliers` | `purchase:po:read` | 200 |
| Scoped fragrance supplier compare | `GET /purchase/po/candidates/fragrance/:rm_slug/suppliers` | `purchase:candidates:fragrance:read` | 200 |
| Scoped fragrance add to draft | `POST /purchase/po/candidates/fragrance/:rm_slug/add-to-draft` | fragrance read + create | 201 |
| Approve candidate Work Order | `POST /purchase/po/candidates/{fragrance\|general/local\|general/import}/:rm_slug/work-order/approve` | `purchase:po:<category>:candidate-approve` | 200 |
| Save candidate correction | `PUT /purchase/po/candidates/{fragrance\|general/local\|general/import}/:rm_slug/correction` | `purchase:po:<category>:candidate-correction` | 200 |
| Delete candidate correction | `DELETE /purchase/po/candidates/{fragrance\|general/local\|general/import}/:rm_slug/correction` | `purchase:po:<category>:candidate-correction` | 200 |

All candidate endpoints in this inventory are represented under Purchase → PO in the Postman collection (the approve/correction entries use the fragrance path; general buckets differ only by prefix and key).

Cancel remainder (`PATCH /purchase/po/:slug/cancel`): the allocation cancel unit, the close rule, and the cancel room are in [PO cancel allocation unit](../../../../../../docs/modules/purchase/po-cancel-allocation-unit/README.md).

**Out of scope:** RFQ, AP/payment, tax/discount engine, import/export, legacy migration, purchase matrix, PDF/print.

## Architecture & Flow

```mermaid
flowchart LR
    DQ[Forecast RM Work Orders] -->|allocate| PO[PurchaseOrder aggregate]
    PO -->|version + typed history| CH[PurchaseOrderChange]
    PO -->|receipt / reversal| RC[PurchaseReceipt / reversal]
    RC -->|atomic| STOCK[RMStock + StockMovement]
    PO -->|Plan 3 Open-by-RM| OBR[GET /purchase/po/open/by-rm/:rm_slug]
    OBR -->|drill-down + aggregate| FRM[Forecast RM]
```

- Only `*.service.ts` imports Prisma. A single `$transaction` per mutation, row locks (`FOR UPDATE`), atomic monthly sequence, `expected_version` guard (409 on stale), and typed audit history.
- Validation is boundary-first: every route calls `validate(target, schema, 400)`; domain rule failures return 422; stale lifecycle returns 409.
- Receipts and reversals are immutable documents. A normal receipt posts its delta to the receipt month and every later existing `RMStock` snapshot; a reversal posts a linked `CORRECTION` only in the current active month. PO version increments once per document. Idempotency is resolved before version validation; an exact retry returns the persisted `po_version` with no writes, and a reused key with a changed payload returns 409.
- Plan 3 Open-by-RM is the authoritative Purchase read model for Forecast drill-down. It includes all still-open `ORDERED` and `PARTIALLY_RECEIVED` PO items for one RM across all PO months; `DRAFT`, `RECEIVED`, and `CANCELLED` are excluded.
- Open Lines is the category-scoped, paginated Purchase-page read model: one row per still-open `(RM, PO item)` line. It uses the same receipt/reversal/missing netting formula as Open-by-RM, supports RM/PO search plus supplier and PO-month filters, and never changes the document-oriented `GET /purchase/po` used by Draft.
- RM candidates are partitioned by the RM's active preferred supplier: fragrance (any source), general local, and general import. The combined legacy list/compare remain available. Fragrance compare/add uses scoped endpoints so a fragrance buyer does not need `purchase:po:read`.
- Draft create/replace derives a data capability after route permission checks: `GENERAL_ONLY` (`purchase:po:create`), `FRAGRANCE_ONLY` (fragrance read+create only), or `BOTH`. The service rejects mixed/out-of-scope/unclassifiable data with generic 403.

## DTO / Schema (SSOT)

Wire contracts live in `@erp/shared/purchase/po/po.schema.ts` (PO), `@erp/shared/purchase/po/open-by-rm.schema.ts` (Open-by-RM), and `@erp/shared/purchase/receipt/receipt.schema.ts` (receipt). `apps/api/src/modules/application/purchase/po/po.schema.ts` only re-exports them. Action bodies are derived with `.pick()`/`.required()` at the route, except amend, which validates `RequestPurchaseOrderAmendSchema` from `@erp/shared/purchase/po/amend/amend.schema.ts` in the `po/amend/` sub-feature (2026-10-13). No `RequestCreate*`/`RequestUpdate*` exports.

### Candidate contract gates and authoritative blocks

Candidate contracts landed as staged BE/FE gates: `2332724` added the three
permission keys, `60d9412` added the bucket schema (the bucket-list fork), and
`3b6a46a` added the scoped fragrance action schema (the later mutation fork).
The blocks below are copied verbatim from the current shared sources and must be
updated in the same commit as any source contract change.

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

Candidate bucket list rows use `ResponsePurchaseRmCandidateBucketSchema` from `@erp/shared/purchase/po/candidates/bucket.schema`:

| Field | Type | Meaning |
|---|---|---|
| `rm_slug` | `string` | RM public identifier |
| `rm_code` | `string \| null` | RM barcode/code |
| `rm_name` | `string` | RM name |
| `uom` | `string \| null` | Unit name |
| `month` | `integer` | Approved RM Work Order month |
| `year` | `integer` | Approved RM Work Order year |
| `approved_qty` | `number` | Approved quantity to order |
| `remaining_qty` | `number`, optional, ≥ 0 | Work Order quantity minus Σ (allocated − cancelled) over every PO except CANCELLED (RECEIVED included). The Work Order cap of every PO write uses the same sum (`fetchReservedByWorkOrder`), so an allocation above it answers 409 `WORK_ORDER_ALLOCATION_OVERFLOW`. A row appears only while it is > 0, filtered before the 500-row limit (audit 2026-10-22 #6, review F1, F2) |
| `active_po` | `{ slug, po_number, status, supplier_slug } \| null`, optional | Active PO of this calendar month that already holds the RM (BR-1, one Work Order PO per RM per month). `slug`, `po_number`, and `supplier_slug` are null when the actor cannot read that PO's category. The compare dialog allows Add to PO only into that supplier's DRAFT; add to draft then targets that draft, not a newer one (review F3, r2 F1, F2) |
| `supplier_slug` | `string` | Preferred supplier identifier |
| `supplier_name` | `string` | Preferred supplier name |
| `source` | `"LOCAL" \| "IMPORT"` | Preferred supplier source; fragrance accepts either source |
| `unit_price` | `number` | Preferred supplier unit price (`SupplierMaterial.unit_price`), in `currency` |
| `currency` | `"IDR" \| "USD" \| "CNY" \| "EUR" \| "JPY"` | Preferred supplier currency; the Draft page sums `work_order_quantity × unit_price` per currency and approximates IDR with the exchange-rate snapshot |
| `min_buy` | `number \| null` | Preferred supplier MOQ (`SupplierMaterial.min_buy`); printed on the candidate report |
| `locked_rate` | `{ rates: { USD, CNY, EUR, JPY }, fetched_at } \| null` | Exchange-rate snapshot locked when the Work Order was approved (newest `exchange_rate_history` row with all four rates > 0). `null` for DRAFT rows and for APPROVED rows without a valid snapshot. Candidate estimates use it instead of the live rate. It is an estimate only: the PO takes the master rate at PO approval, and the UI says so. |

The scoped fragrance add body is the strict discriminated union `RequestPurchaseRmCandidateDraftActionSchema` from `@erp/shared/purchase/po/candidates/action.schema`:

| Discriminator | Exact request shape |
|---|---|
| IDR | `{ supplier_slug: string, qty: number, unit_price: number, currency: "IDR" }` |
| Foreign | `{ supplier_slug: string, qty: number, unit_price: number, currency: "USD" \| "CNY" \| "EUR", exchange_rate: number, exchange_rate_date: ISO date input }` |

Unknown fields are rejected. `qty` and `unit_price` are strict JSON numbers; foreign requests require both exchange fields, while IDR requests must not send them. `POST .../add-to-draft` returns the full `ResponsePurchaseOrderSchema` / `ResponsePurchaseOrderDTO`, not a candidate row or summary.

#### Candidate Work Order approval and correction

Approval and the correction proposal are Purchasing actions on a candidate; Forecast RM only creates, edits and resets Work Orders. Both routes prove the RM belongs to the bucket (`403 Candidate access is not permitted` otherwise) with an exclusive RM row lock in the same transaction as the write.

| Route | Body (`.strict()`) | Success | Errors |
|---|---|---|---|
| `POST .../:rm_slug/work-order/approve` | `RequestPurchaseRmCandidateApproveSchema` `{ work_order_id: int>0, expected_version: int>0, month: 1–12, year: 2000–2100 }` | 200 `ResponsePurchaseRmCandidateWorkOrderSchema` `{ id, version, status, quantity, approved_by, approved_at }` | 400 not DRAFT · 403 scope/permission · 404 no Work Order in period · 409 `STALE_RM_WORK_ORDER` |
| `PUT .../:rm_slug/correction` | `RequestPurchaseRmCandidateCorrectionSchema` `{ month, year, quantity: Decimal(18,2) \| null, reason?: string ≤500 \| null, expected_version: int ≥0 }` | 200 `ResponsePurchaseRmCandidateCorrectionSchema` (`{ quantity, reason, version, updated_by, updated_at }` or `null`) | 400 Work Order not DRAFT · 403 scope/permission · 404 no Work Order in period · 409 `STALE_RM_CORRECTION` |
| `DELETE .../:rm_slug/correction` | `RequestPurchaseRmCandidateCorrectionDeleteSchema` `{ month, year, expected_version: int ≥1 }` | 200 `ResponsePurchaseRmCandidateCorrectionDeleteSchema` (`{ message }`) | 400 Work Order not DRAFT · 403 scope/permission · 404 no Work Order in period / no proposal · 409 `STALE_RM_CORRECTION` |

`quantity: null` clears the proposal and records `CORRECTION_CLEARED` in Work Order history; a correction never changes Work Order quantity or status. Both writes lock the period's Work Order (`FOR UPDATE`) and require it to be DRAFT. `DELETE` hard-deletes the proposal row and records `CORRECTION_CLEARED` with `after.deleted = true`; a later `PUT` is sent with `expected_version: 0` (no row) but its stored version continues from the highest version recorded across the period's `CORRECTION_*` history rows (not the newest row by timestamp), so a stale pre-delete `expected_version` keeps failing with 409 after recreation. The Candidates UI offers only the delete, not the null clear. Bucket rows (`ResponsePurchaseRmCandidateBucketSchema`) carry the current `correction` for the row's RM/period (`null` when none).

Top-level scoped-add response fields are exact `ResponsePurchaseOrderSchema` fields:

| Fields | Type |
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
| `total_amount`, `total_amount_idr` | nonnegative `number` — cash-out total (goods + every charge) |
| `subtotal_amount`, `subtotal_amount_idr` | nonnegative `number` — goods only |
| `supplier_payable_amount`, `supplier_payable_amount_idr` | nonnegative `number` — goods + charges billed by the supplier; payment-term basis (2026-10-14) |
| `charges[]` | `{ slug, label, charge_type, percent_value, amount, amount_idr, category: { slug, name }, treatment, billed_by }` (detail) |
| `charge_breakdown` | optional, detail only: `{ third_party, landed_cost, input_vat, prepaid_tax, period_expense }`, each `{ amount, amount_idr }` |
| `ordered_by`, `cancelled_by` | `string \| null` |
| `ordered_at`, `cancelled_at` | date `\| null` |
| `created_by`, `updated_by` | `string` |
| `created_at`, `updated_at` | date |
| `item_count` | nonnegative integer |
| `ordered_qty`, `net_received_qty`, `missing_qty`, `cancelled_qty`, `open_qty` | nonnegative `number` |
| `items`, `receipts`, `timeline` | detail collections; optional in the shared list/detail schema, present on scoped-add detail response |

### Charge categories and supplier payable (2026-10-14)

Every charge input (`POST` draft, `PUT` draft, `PATCH /:slug/financials`, amend) requires
`category_slug` from [master charge-category](../../master/charge-category/README.md). Inside the
write transaction the server resolves the slug (taking a `FOR KEY SHARE` lock so a concurrent
master delete waits) and copies the category's `treatment` and `billed_by` onto the charge row
(snapshot). A category this PO already carries keeps the PO's own snapshot, even when Accounting
re-classified or retired it since; any other category takes the current master values and must be
active. When an amend omits `charges`, the stored rows and their snapshots are reused.

| Scope | Formula (PO currency; IDR = sum of per-part IDR roundings) | Stored |
|---|---|---|
| Goods | Σ qty × price | `subtotal_amount` |
| Supplier payable | goods + Σ charges `billed_by = SUPPLIER` | `supplier_payable_amount` |
| Third party | Σ charges `billed_by = THIRD_PARTY` | `charge_breakdown.third_party` |
| Cash-out total | goods + Σ all charges | `total_amount` |
| Landed cost | goods + Σ charges `LANDED_COST` | `charge_breakdown.landed_cost` |
| Input VAT / prepaid tax / period expense | Σ charges with that treatment | `charge_breakdown.*` |

Invariant: supplier payable + third party = cash-out total. `MAX_DOCUMENT_TOTAL` still applies
to the cash-out total.

Payment terms are owed to the supplier: draft/approval term amounts are `percent_of_total` ×
supplier payable, amend balances terms against the supplier payable (PO and IDR), and an amend
that moves the supplier payable on a PO with terms must resend `payment_terms`
(`AMEND_PAYMENT_TERMS_REQUIRED`). A change limited to third-party charges does not.
A remainder cancel recomputes subtotal, PERCENT charges, and every scope, rewrites the charge rows,
and leaves terms and `payment_status` untouched; the detail UI flags Σ terms ≠ supplier payable.

Approval preview (`ResponsePurchaseOrderApprovalPreviewDTO`) adds `supplier_payable_amount(_idr)`
and `third_party_amount(_idr)`. Amend audit (`PurchaseOrderChange.before/after`) records each
charge's `category_name`, `treatment`, `billed_by` and the supplier payable fields.

Open-by-RM response uses `ResponsePurchaseOrderOpenByRmSchema` / `ResponsePurchaseOrderOpenByRmDTO`:

```ts
import { z } from "zod";
import { zDate } from "../../lib/boundary.js";

export const ParamPurchaseOrderOpenByRmSchema = z.object({
  rm_slug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseOrderOpenByRmDTO = z.infer<
  typeof ParamPurchaseOrderOpenByRmSchema
>;

export const ResponsePurchaseOrderOpenByRmSchema = z.object({
  rm: z.object({
    slug: z.string(),
    code: z.string().nullable(),
    name: z.string(),
    uom: z.string().nullable(),
  }),
  ordered_qty: z.number().nonnegative(),
  net_received_qty: z.number().nonnegative(),
  cancelled_qty: z.number().nonnegative(),
  open_qty: z.number().nonnegative(),
  lines: z.array(
    z.object({
      po_slug: z.string(),
      po_number: z.string(),
      po_date: zDate,
      status: z.enum(["ORDERED", "PARTIALLY_RECEIVED"]),
      supplier: z.object({ slug: z.string(), name: z.string() }),
      ordered_qty: z.number().positive(),
      net_received_qty: z.number().nonnegative(),
      cancelled_qty: z.number().nonnegative(),
      open_qty: z.number().positive(),
      uom: z.string().nullable(),
    }),
  ),
});
export type ResponsePurchaseOrderOpenByRmDTO = z.infer<
  typeof ResponsePurchaseOrderOpenByRmSchema
>;
```

Open PO formula: `open_qty = max(ordered_qty - cancelled_qty - net_received_qty - net_missing_qty, 0)`. `net_received_qty` is the supplier received quantity: net receipts plus net QC count corrections (`PurchaseReceiptQuantityCorrection`). `net_missing_qty` is an internal receipt-history aggregation (`RECEIPT missing_qty` minus `REVERSAL missing_qty`) used in this calculation; it is not separately exposed in the public response schema. Reversal receipt items subtract from `net_received_qty`; over-receipt never makes Open PO negative. Bulan PO is `PurchaseOrder.po_date` month/year, not receipt month. See [QC Incoming cutover](#qc-incoming-cutover-2026-10-19).

Top-level quantity totals aggregate every eligible open line. `lines` remains the first 500 lines in PO date/number order for drill-down, so its displayed subtotals are not authoritative when the cap is reached.

### QC Incoming cutover (2026-10-19)

New receipts of every receivable PO category go through [QC Incoming](../../qc/incoming/README.md). `POST /qc/incoming/:slug/receive` posts the `PurchaseReceipt` and the receipt items into HOLD at a QC warehouse.

Receipt routes:

- `POST /purchase/po/:slug/receipts` checks the category receive key of the PO. An exact retry of a receipt posted before the cutover returns that receipt (201). Any other request returns 400 `QC_RECEIPT_REQUIRED`.
- `POST /purchase/po/receipts/:receipt_slug/reverse` refuses a receipt item of a QC lot with 400 `QC_RECEIPT_REQUIRED`. Use the QC Incoming `RECEIVE` correction. A legacy receipt item keeps the old reversal.
- A receipt that QC posts has `warehouse` = the QC warehouse. The PO destination stays the RM warehouse, or the FG warehouse of a Kertas Tester PO (items expose `rm.paired_fg`; [handover to FG](../../../../../../docs/modules/qc/handover-to-fg/README.md)).

Supplier coverage per PO item (`purchase/internal/purchase.coverage.shared.ts`, one reader for Purchase, QC, discrepancy, and the Forecast open PO):

- `supplier_received = net receipts + net count corrections`.
- `open = max(ordered − cancelled − supplier_received − legacy_settled_missing, 0)`.
- A QC count with a non-zero delta writes an immutable `PurchaseReceiptQuantityCorrection`. A negative delta is a shortage that stays open on the PO. `missing_qty` keeps only the legacy settled meaning. QC never writes it.
- Goods Issue, loans, quality decisions, and handovers do not change the coverage.
- The PO status (`ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED`) comes from this coverage after each receipt, count correction, and receipt correction.

Response fields (additive and optional in `@erp/shared/purchase/po/po.schema.ts` and `receipt.schema.ts`):

| Field | Where | Meaning |
|---|---|---|
| `qc` (`PurchaseOrderQCSummarySchema`) | PO list row, PO detail, each detail item | `active_incoming_qty` (allocated to `AWAITING_RECEIPT` Incoming documents), `received_qc_qty` (net received through QC), `count_adjustment_qty` (signed net count corrections), `in_qc_qty` (GOOD + HOLD + REJECT in QC custody, not operational stock), `supplier_received_qty`, `legacy_settled_missing_qty`, `supplier_open_qty` |
| `net_received_qty` | PO list row, detail, items, open lines | The supplier received quantity (net receipts + net count corrections) |
| `missing_qty` | PO list row, detail, items, open lines | The legacy settled missing quantity |
| `receipts[].qc_incoming` | PO detail | `{ slug, incoming_number }` of the Incoming that posted the receipt, else `null` |
| `receipts[].items[].qc_lot`, `count_adjustment_qty` | PO detail | The QC lot of the receipt item and the signed net count corrections on it |
| `receipts[].items[].is_reversible` | PO detail | `false` for a receipt item of a QC lot |
| `qc_incoming`, `items[].qc_lot`, `items[].quantity_corrections` | `ResponsePurchaseReceiptSchema` | Optional QC links. The legacy receipt route does not send them. |

The open lines (`GET /purchase/po/lines`) use the same coverage for `open_qty`, `net_received_qty`, and `missing_qty`. They do not fill the optional `qc` field.

CR-9 note: the PO list `open_qty` is the sum of the per-line open quantity, the same as the PO detail. For a PO with an over-received line, the list value can be higher than the value before this change.

### Payment-term unpay (Phase 2a)

The canonical request contract is exported from `@erp/shared/purchase/po/po.schema`:

```ts
export const RequestPurchaseOrderPaymentTermUnpaySchema = z.object({
  expected_version: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
}).strict();
export type RequestPurchaseOrderPaymentTermUnpayDTO = z.input<typeof RequestPurchaseOrderPaymentTermUnpaySchema>;
```

The request is strict: `expected_version` is a positive integer and `reason`
is trimmed, nonblank, and at most 500 characters. The corresponding audit
timeline member is `PAYMENT_TERM_UNPAID`; its `before` snapshot requires the
paid term's non-null `paid_at` and `paid_by`, while `reason` is nonblank.

| Method + Path | Permission | Status |
|---|---|---|
| `PATCH /purchase/po/:slug/payment-terms/:term_slug/unpay` | existing category-scoped `pay` permission | 200 |
| `POST /purchase/po/:slug/payment-terms/:term_slug/documents` | category-scoped `document` permission | 201 |
| `DELETE /purchase/po/:slug/payment-terms/:term_slug/documents/:document_slug` | category-scoped `document` permission | 200 |
| `GET /purchase/po/:slug/payment-terms/:term_slug/documents/:document_slug/download` | category-scoped `read` permission | 200 |

Upload is `multipart/form-data` with one `file` per request (≤ 50 MB; PDF, JPEG,
PNG, or WebP, verified by content), plus `document_type`
(`SUPPLIER_INVOICE` | `PAYMENT_PROOF` | `OTHER`) and `title` (1–120 characters):

```bash
curl -X POST "$API/purchase/po/$PO/payment-terms/$TERM/documents" \
  -H "Authorization: Bearer $TOKEN" \
  -F file=@inv.pdf -F document_type=SUPPLIER_INVOICE -F title=INV-001
```

Delete takes a JSON body `{ "reason": "..." }` (1–500 characters). Download returns
`{ url, expires_at }`; the URL is a short-lived presigned S3 link. Upload above
25 MB needs the ERP nginx vhost `client_max_body_size` raised to `60m` at deploy
time.

Errors are 400 for invalid input or a term that is not PAID; 422 for a DRAFT
PO domain rule; 403 for missing permission; 404 for a missing PO/term; and 409
for a stale PO version. The mutation clears `paid_at`/`paid_by`, recalculates aggregate
`payment_status`, increments the PO version, and writes the audit snapshot in
one transaction.

## Routing

| Method + Path | Permission | Status |
|---|---|---|
| `GET /purchase/po` | read | 200 |
| `GET /purchase/po/lines` | read (category-scoped rows; strict lifecycle query, 400 on draft status/unknown field) | 200 |
| `POST /purchase/po` | po:create OR candidates:fragrance:create; capability middleware also requires fragrance-read for fragrance scope | 201 |
| `GET /purchase/po/:slug` | read | 200 |
| `PUT /purchase/po/:slug` | po:create OR candidates:fragrance:create; capability middleware also requires fragrance-read for fragrance scope | 200 |
| `DELETE /purchase/po/:slug` | po:delete | 200 |
| `PATCH /purchase/po/:slug/order` | order | 200 |
| `PATCH /purchase/po/:slug/amend` | order | 200 |
| `PATCH /purchase/po/:slug/cancel` | order | 200 |
| `GET /purchase/po/open/by-rm/:rm_slug` | read | 200 |
| `GET /purchase/po/open-lines` | exact `purchase:po:{category}:read` | 200 |
| `GET /purchase/po/candidates` | po:read | 200 |
| `GET /purchase/po/candidates/fragrance` | candidates:fragrance:read | 200 |
| `GET /purchase/po/candidates/general/local` | candidates:general:read | 200 |
| `GET /purchase/po/candidates/general/import` | candidates:general:read | 200 |
| `GET /purchase/po/candidates/:rm_slug/suppliers` | po:read | 200 |
| `GET /purchase/po/candidates/fragrance/:rm_slug/suppliers` | candidates:fragrance:read | 200 |
| `POST /purchase/po/candidates/fragrance/:rm_slug/add-to-draft` | candidates:fragrance:read + candidates:fragrance:create | 201 |
| `POST /purchase/po/:slug/receipts` | any `purchase:po:<category>:receive`; service checks the key of the PO category | 201 (exact replay only; else 400 `QC_RECEIPT_REQUIRED`) |
| `POST /purchase/po/receipts/:receipt_slug/reverse` | any `purchase:po:<category>:reverse` | 201 (legacy receipt; a QC lot receipt returns 400 `QC_RECEIPT_REQUIRED`) |

Static/action paths are registered before `/:slug`; specifically `/open/by-rm/:rm_slug` must stay before the generic detail route.

## Database / Index

See [`docs/DATABASE.md`](../../DATABASE.md) Purchase Order section for models, indexes, checks, and the `rm_work_orders_rm_id_fkey ON DELETE RESTRICT` hardening.

## Error Catalog

| HTTP | Trigger |
|---|---|
| 400 | Boundary parse failure (invalid query/param/body) |
| 401 | Missing, invalid, or expired access token after the refresh/retry flow |
| 403 | Missing action permission |
| 404 | PO / item / supplier / Work Order not found |
| 409 | Stale `expected_version`, allocation overflow, sequence exhaustion |
| 422 | Domain transition, inactive source, invalid cancellation distribution, total overflow |
| 422 | `PO_FG_DESTINATION_ITEM`: the destination is an FG-only warehouse but an item RM has no active paired FG (Kertas Tester only; create, replace, add-to-draft, submit) |
| 422 | `charges.<i>.category_slug` "Jenis biaya tidak ditemukan" / "Jenis biaya sudah nonaktif" (message "Jenis biaya tidak valid") |
| 400 | `AMEND_PAYMENT_TERMS_REQUIRED` "Tagihan supplier berubah; susunan termin pembayaran wajib dikirim" |
| 400 | `PAYMENT_TERMS_TOTAL_MISMATCH` / `PAYMENT_TERMS_EXCEED_TOTAL` / `AMEND_TOTAL_BELOW_PAID` — messages refer to "tagihan supplier" |
| 400 | `QC_RECEIPT_REQUIRED` "Penerimaan baru wajib melalui Incoming QC" — `POST /:slug/receipts` with a key that has no receipt yet |
| 400 | `QC_RECEIPT_REQUIRED` "Receipt QC dikoreksi melalui koreksi penerimaan Incoming" — reversal of a receipt item that belongs to a QC lot |
| 404 | `PURCHASE_PO_NOT_FOUND` "PO tidak ditemukan" — unknown PO on `POST /:slug/receipts` |

Open-by-RM specific: 400 invalid `rm_slug`, 403 missing `purchase:po:read`, 404 RM not found/inactive, 200 with zero totals when RM exists but has no open PO.

Open-lines specific: 400 invalid query params (e.g. `po_month` out of 1–12), 403 when the actor lacks the exact requested `purchase:po:{category}:read`, 200 with an empty page when no RM currently has an open PO in that category/filter combination. Like every static PO path, `GET /open-lines` is registered before the dynamic `/:slug` detail route.

Candidate-specific: list/compare/add validation errors are 400. Missing route permission is 403. Fragrance scope/classification failures deliberately return only `Fragrance candidate access is not permitted`; generic draft writes return only `Purchase Order draft write is not permitted`. These 403 responses do not distinguish missing/inactive/general RM, invalid preferred-supplier classification, or out-of-scope selected supplier. Scoped add returns 201 whether it creates a supplier draft or updates the latest one.

## Transactions & Concurrency

- Draft create/replace/delete, order, amend, and cancel each run in one `$transaction`.
- Work Orders locked ascending by id; allocations processed in stable order.
- Monthly `PurchaseDocumentSequence` locked atomically for `PO-YYYYMM-NNNN`.
- Guarded `updateMany WHERE version = expected_version`; zero rows → 409.
- Draft authorization locks sorted RM rows `FOR UPDATE`, sorted SupplierMaterial rows by `(raw_material_id,id)`, then sorted Supplier rows by `id`, all in the write transaction. Replace includes both existing and requested RM IDs before deriving fragrance classification.
- Scoped fragrance add is serialized per `supplier_slug` with `pg_advisory_xact_lock(hashtext(namespace), hashtext(supplier_slug))`. The lock-owning transaction uses the dedicated `advisoryLockPrisma` / `advisoryLockPool` (`max: 5`), while delegated PO create/replace keeps its existing main-pool transaction. This ownership prevents a lock waiter from starving the pool needed by the nested PO write.
- Serialization ceiling: at most five advisory-lock transactions can own/wait concurrently per API process; the same supplier is strictly serialized, while different suppliers may proceed in parallel subject to that pool cap and database capacity. The outer lock transaction timeout is 30 seconds.

## Testing

```bash
rtk bun test src/test/purchase/po/po.database.test.ts src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts
rtk bun test --cwd apps/api src/test/purchase/po/open-by-rm/open-by-rm.service.test.ts src/test/purchase/po/po.routes.test.ts
rtk bun test --cwd apps/api src/test/purchase/po/open-lines/open-lines.service.test.ts
rtk bun test --cwd apps/api src/test/purchase/po/po.routes.test.ts --test-name-pattern="open-lines|Open lines"
rtk bun test src/test/forecast/rm/rm-forecast.work-order.service.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts
rtk bun test --cwd apps/api src/test/purchase/po/candidates/
rtk bun test --cwd apps/api src/test/purchase/po/candidates/buckets.routes.test.ts src/test/purchase/po/candidates/buckets.invariant.test.ts
```

Candidate tests live at `apps/api/src/test/purchase/po/candidates/`: legacy service/routes, one service suite per bucket, bucket invariant, and scoped route/auth/concurrency coverage. Shared contract tests are `packages/shared/src/purchase/po/candidates/bucket.schema.test.ts` and `action.schema.test.ts`; frontend candidate tests are under `apps/web/src/test/purchase/po/candidates/`. Real PostgreSQL runs via `src/test/preload.ts`; run backend suites sequentially (shared test DB).

Open-by-RM HTTP response parsing is exercised by `test("Open-by-RM requires purchase:po:read and returns schema-valid data")` in `apps/api/src/test/purchase/po/po.routes.test.ts`: it requests `GET /api/app/purchase/po/open/by-rm/${rmSlug}` and parses the real `await ok.json()` envelope with `z.object({ data: ResponsePurchaseOrderOpenByRmSchema }).safeParse(...)`. Its service coverage lives at `apps/api/src/test/purchase/po/open-by-rm/open-by-rm.service.test.ts`.

## Add-feature Checklist

- Schema → `@erp/shared`; backend re-export only.
- TDD real-DB service/route tests.
- Index/migration for every new `where`/`orderBy`.
- `logActivity` on every mutating handler.
- `rtk bun run check:conventions` / `check:arch` / `typecheck`.
- Update docs + Postman.
- For candidate work: document all three buckets plus scoped fragrance compare/add; verify `GENERAL_ONLY`/`FRAGRANCE_ONLY`/`BOTH`, generic 403, and add status 201.

## Cross-references

- Design: `docs/superpowers/specs/2026-08-11-purchase-po-open-design.md`
- Candidate split feature spec: [`../../../../../../docs/superpowers/specs/2026-08-29-po-candidates-split-design.md`](../../../../../../docs/superpowers/specs/2026-08-29-po-candidates-split-design.md)
- Candidate split implementation plan: [`../../../../../../docs/superpowers/plans/2026-08-29-po-candidates-split.md`](../../../../../../docs/superpowers/plans/2026-08-29-po-candidates-split.md)
- `docs/DATABASE.md`, `docs/ERROR_HANDLING.md`, `docs/AUTH.md`, `docs/CONVENTIONS.md`
- Forecast RM integration: `../../forecast/rm/README.md` and `../../forecast/rm/frontend-integration.md`
- Lifecycle plan: `docs/superpowers/plans/2026-08-11-purchase-po-lifecycle.md` (+ receipt/stock, forecast/frontend)
