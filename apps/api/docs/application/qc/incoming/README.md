# QC Incoming — Arrival, Receipt into HOLD, Count, Decision, Correction

> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history. The tables stay dormant until a later cleanup.

## 0. Meta

- Base: `/api/app/qc/incoming`. Source: `src/modules/application/qc/incoming/`.
- Contract: `packages/shared/src/qc/incoming/incoming.schema.ts`. The BE file `incoming.schema.ts` re-exports it.
- Mount: `qc/qc.route.ts` mounts `/incoming`. `app.routes.ts` mounts `/qc`.
- Shared helpers: `src/modules/application/qc/internal/qc.shared.ts` (errors, Purchase category access, business dates, numbers, idempotency, audit, lot status).
- Supplier coverage: `src/modules/application/purchase/internal/purchase.coverage.shared.ts` and `purchase.coverage.utils.ts`.
- Tests: `src/test/qc/incoming/` (service, receive, count, decision, routes), `src/test/qc/qc.list-indexes.test.ts`, `src/test/migration/qc-incoming.migration.test.ts`.
- Prisma models: `QCIncoming`, `QCIncomingItem`, `QCLot`, `QCCount`, `QCDecision`, `QCIncomingCorrection`, `PurchaseReceiptQuantityCorrection`, `QCAuditEvent`, `PurchaseReceipt`, `PurchaseReceiptItem`.
- Related scopes: [Goods Issue](../issue/README.md), [handover](../handover/README.md), [attachment](../attachment/README.md), [Purchase PO](../../purchase/po/README.md).

An Incoming records one arrival of one PO and one SJ (surat jalan). Creation allocates the PO remaining quantity.
Receive posts the PO receipt and puts each received row into HOLD at a QC warehouse as one lot.
The count corrects the supplier coverage. The decision moves HOLD to GOOD and REJECT. QC stock is not operational RM stock.

## 1. Scope and features

| Feature | Endpoint |
| --- | --- |
| List Incoming documents | `GET /` |
| Create an arrival (allocate PO remaining quantity) | `POST /` |
| Detail of one Incoming | `GET /:slug` |
| Edit an arrival before receive | `PATCH /:slug` |
| Cancel an arrival before receive | `POST /:slug/cancel` |
| Receive into HOLD (PO receipt, lots, ledger) | `POST /:slug/receive` |
| Record counts per lot | `POST /:slug/counts` |
| Record quality decisions per lot | `POST /:slug/decisions` |
| Reverse one RECEIVE, COUNT, or DECISION event | `POST /:slug/corrections` |

Attachments of an Incoming use the [attachment scope](../attachment/README.md) with `owner_type = INCOMING`.

Out of scope:

- A supplier claim, a replacement, or a return to supplier. REJECT stays in QC custody and does not change the supplier coverage.
- An `IN_TRANSIT` state. A handover moves GOOD directly to the RM warehouse ([handover](../handover/README.md)).
- A delete of an Incoming. A cancel or a RECEIVE correction keeps the document for audit.
- An edit of an SJ quantity or a receipt quantity after receive. A count records the actual quantity instead.
- New shortages in `missing_qty`. A new shortage is a negative count correction. `missing_qty` keeps only the legacy settled meaning.

## 2. Architecture and flow

| Layer | File |
| --- | --- |
| Route | `incoming.route.ts`: `requirePerm` per route, `validate` for json/query/param. Each route picks fields from `RequestQCIncomingSchema` and applies `validateQCIncomingRequest`. |
| Controller | `incoming.controller.ts`: create, receive, counts, decisions, and corrections return 201 for a new result and 200 for a replay. Edit and cancel return 200. `logActivity` runs only for a new result. |
| Service | `incoming.service.ts`: `list`, `detail`, `create`, `update`, `cancel`, `receive`, `recordCounts`, `recordDecisions`, `correct` |
| QC helpers | `qc/internal/qc.shared.ts` |
| Coverage | `purchase/internal/purchase.coverage.shared.ts`: `loadSupplierCoverageForItems`, `loadPurchaseOrderCoverageStatus`, `nextPurchaseReceiptNumber`. `purchase.coverage.utils.ts`: `classifyOverReceipt`. |
| Ledger | `src/lib/stock-ledger.ts`: `postStockEntries`, `lockStockWarehouse` |

Lock order on every write: PO, Incoming, lots, document-number lock, warehouse share lock, then the ledger balances.
All writes use `ReadCommitted` and a 30 s transaction timeout.

```mermaid
stateDiagram-v2
    [*] --> AWAITING_RECEIPT: POST /
    AWAITING_RECEIPT --> CANCELLED: POST /:slug/cancel
    AWAITING_RECEIPT --> QUANTITY_CHECK: POST /:slug/receive
    QUANTITY_CHECK --> QUALITY_CHECK: every active lot counted
    QUALITY_CHECK --> INSPECTION_COMPLETED: no HOLD and no outstanding loan
    INSPECTION_COMPLETED --> QUALITY_CHECK: HOLD again (loan return, decision correction)
    QUALITY_CHECK --> QUANTITY_CHECK: COUNT correction removes the last count
    QUANTITY_CHECK --> CANCELLED: RECEIVE correction on every lot
    QUALITY_CHECK --> CANCELLED: RECEIVE correction on every lot
```

`deriveIncomingStatus` sets the status after receive from the active lots (lots without a RECEIVE correction):

1. No active lot: `CANCELLED`.
2. One active lot without a count: `QUANTITY_CHECK`.
3. One active lot with HOLD or an outstanding loan: `QUALITY_CHECK`.
4. Otherwise: `INSPECTION_COMPLETED`.

```mermaid
sequenceDiagram
    participant C as Client
    participant R as POST /:slug/receive
    participant S as incoming.service.receive
    participant DB as PostgreSQL
    C->>R: expected_version, expected_po_version, received_on, items, idempotency_key
    R->>S: validated body, actor
    S->>DB: find replay (QC_INCOMING_RECEIVE:actor, key)
    alt same key, same hash
        S-->>C: 200, stored first result, replayed=true
    else same key, other hash
        S-->>C: 409 IDEMPOTENCY_CONFLICT
    else new key
        S->>DB: lock PO, category receive key, lock Incoming, versions, PO status
        S->>DB: over-receipt guard per PO item
        S->>DB: receipt number, lot numbers, QC warehouse share lock
        S->>DB: PurchaseReceipt (warehouse = QC warehouse), receipt items, lots
        S->>DB: postStockEntries RM HOLD +qty at the QC warehouse
        S->>DB: allocation = 0, Incoming QUANTITY_CHECK, PO status and version + 1
        S->>DB: audit event with the stored result
        S-->>C: 201, replayed=false
    end
```

```mermaid
sequenceDiagram
    participant C as Client
    participant S as incoming.service.recordCounts
    participant DB as PostgreSQL
    C->>S: count_items (lot_slug, expected_lot_version, matches_sj, actual_qty, reason)
    S->>DB: lock PO, Incoming, lots; check versions and downstream custody
    S->>S: expected = SJ qty (one lot per item) or received qty
    S->>S: actual = expected (matches_sj) or actual_qty; delta = actual − accepted
    S->>DB: positive net delta per PO item: over-receipt guard
    S->>DB: QCCount per lot
    opt delta is not 0
        S->>DB: PurchaseReceiptQuantityCorrection (delta), HOLD ± delta
        S->>DB: PO status and version + 1
    end
    S->>DB: lot accepted and HOLD ± delta, counted_at, version + 1
```

## 3. DTO / schema (SSOT)

Source: `packages/shared/src/qc/incoming/incoming.schema.ts` (verbatim).

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import {
  PurchaseOrderCategory,
  PurchaseOrderStatus,
  QCAuditEventTypeEnumSchema,
  QCIncomingCorrectionKindEnumSchema,
  QCIncomingStatusEnumSchema,
} from "../../enums.js";
import {
  RMStockBalanceQuantitySchema,
  RMStockNonnegativeQuantitySchema,
  RMStockQuantitySchema,
  StockBusinessDateSchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../inventory/stock-condition/stock-condition.schema.js";
import { ResponseQCAttachmentSchema } from "../attachment/attachment.schema.js";

// ─── QC primitives shared by the incoming, issue, and handover contracts ─────
// RM quantities reuse the Purchase/stock rules: commands 0.01–1,000,000,000 with two decimals.
export const QCVersionSchema = z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0");
export type QCVersionDTO = z.infer<typeof QCVersionSchema>;
export const QCIdempotencyKeySchema = z.uuid("Idempotency key harus UUID");
export type QCIdempotencyKeyDTO = z.infer<typeof QCIdempotencyKeySchema>;

const hasTwoDecimals = (value: number): boolean => Number(value.toFixed(2)) === value;
// Signed response quantity (count delta, count adjustment, difference to SJ).
export const QCSignedQuantitySchema = z
  .number()
  .finite()
  .min(-Number.MAX_SAFE_INTEGER)
  .max(Number.MAX_SAFE_INTEGER)
  .refine(hasTwoDecimals, "Maksimal 2 angka desimal");
export type QCSignedQuantityDTO = z.infer<typeof QCSignedQuantitySchema>;

export const QCWarehouseReferenceSchema = z.object({ slug: z.string(), name: z.string() });
export type QCWarehouseReferenceDTO = z.infer<typeof QCWarehouseReferenceSchema>;

export const QCRawMaterialReferenceSchema = z.object({
  slug: z.string(),
  code: z.string().nullable(),
  name: z.string(),
  uom: z.string().nullable(),
});
export type QCRawMaterialReferenceDTO = z.infer<typeof QCRawMaterialReferenceSchema>;

// Lot identity with its Incoming, PO, SJ, and warehouse snapshots (issue and handover items).
export const QCLotReferenceSchema = z.object({
  slug: z.string(),
  lot_code: z.string(),
  supplier_batch: z.string().nullable(),
  version: QCVersionSchema,
  incoming_slug: z.string(),
  incoming_number: z.string(),
  po_slug: z.string(),
  po_number: z.string().nullable(),
  sj_number: z.string(),
  rm: QCRawMaterialReferenceSchema,
  qc_warehouse: QCWarehouseReferenceSchema,
  destination_warehouse: QCWarehouseReferenceSchema,
});
export type QCLotReferenceDTO = z.infer<typeof QCLotReferenceSchema>;

// Business event log entry (QCAuditEvent) on aggregate details.
export const QCTimelineEventSchema = z.object({
  slug: z.string(),
  event_type: QCAuditEventTypeEnumSchema,
  lot_slug: z.string().nullable(),
  actor_email: z.string(),
  created_at: zDate,
});
export type QCTimelineEventDTO = z.infer<typeof QCTimelineEventSchema>;

// ─── Request items ───────────────────────────────────────────────────────────
// Create/edit send sj_qty; receive sends received_qty and an optional supplier batch.
// Routes pick the item fields of their operation (for example, create picks po_item_slug and sj_qty).
export const QCIncomingItemInputSchema = z.strictObject({
  po_item_slug: StockSlugSchema,
  sj_qty: RMStockQuantitySchema.optional(),
  received_qty: RMStockQuantitySchema.optional(),
  over_receipt_reason: StockReasonSchema.optional(),
  supplier_batch: z.string().trim().min(1, "Batch supplier wajib diisi").max(100, "Batch supplier maksimal 100 karakter").optional(),
});
export type QCIncomingItemInputDTO = z.input<typeof QCIncomingItemInputSchema>;

// matches_sj true records actual = SJ; false needs actual_qty (zero allowed) and a reason.
export const QCIncomingCountItemInputSchema = z.strictObject({
  lot_slug: StockSlugSchema,
  expected_lot_version: QCVersionSchema,
  matches_sj: z.boolean(),
  actual_qty: RMStockNonnegativeQuantitySchema.optional(),
  reason: StockReasonSchema.optional(),
  over_receipt_reason: StockReasonSchema.optional(),
});
export type QCIncomingCountItemInputDTO = z.input<typeof QCIncomingCountItemInputSchema>;

// HOLD to GOOD/REJECT: either quantity can be zero; the total is positive. REJECT needs a reason.
export const QCIncomingDecisionItemInputSchema = z.strictObject({
  lot_slug: StockSlugSchema,
  expected_lot_version: QCVersionSchema,
  good_qty: RMStockNonnegativeQuantitySchema,
  reject_qty: RMStockNonnegativeQuantitySchema,
  reason: StockReasonSchema.optional(),
  notes: StockNotesSchema.optional(),
});
export type QCIncomingDecisionItemInputDTO = z.input<typeof QCIncomingDecisionItemInputSchema>;

// ─── Request: base for create, edit, cancel, receive, counts, decisions, corrections ──
// Server sets status, actors, receipts, and lots; the strict object rejects those fields.
// Routes pick and require the fields of one operation, then apply .superRefine(validateQCIncomingRequest).
export const RequestQCIncomingSchema = z.strictObject({
  po_slug: StockSlugSchema.optional(),
  expected_po_version: QCVersionSchema.optional(),
  expected_version: QCVersionSchema.optional(),
  idempotency_key: QCIdempotencyKeySchema,
  sj_number: z.string().trim().min(1, "Nomor SJ wajib diisi").max(100, "Nomor SJ maksimal 100 karakter").optional(),
  sj_date: StockBusinessDateSchema.optional(),
  qc_warehouse_slug: StockSlugSchema.optional(),
  destination_warehouse_slug: StockSlugSchema.optional(),
  // Business date of the physical receipt: sets receipt_date and the stock period.
  received_on: StockBusinessDateSchema.optional(),
  notes: StockNotesSchema.optional(),
  reason: StockReasonSchema.optional(),
  items: z.array(QCIncomingItemInputSchema).min(1, "Minimal 1 item").max(100, "Maksimal 100 item").optional(),
  count_items: z.array(QCIncomingCountItemInputSchema).min(1, "Minimal 1 lot").max(100, "Maksimal 100 lot").optional(),
  decision_items: z.array(QCIncomingDecisionItemInputSchema).min(1, "Minimal 1 lot").max(100, "Maksimal 100 lot").optional(),
  correction_kind: QCIncomingCorrectionKindEnumSchema.optional(),
  source_event_slug: StockSlugSchema.optional(),
});
export type RequestQCIncomingDTO = z.input<typeof RequestQCIncomingSchema>;

type QCIncomingRequestRules = {
  items?: ReadonlyArray<{ po_item_slug: string; supplier_batch?: string | undefined }> | undefined;
  count_items?: ReadonlyArray<{ lot_slug: string; matches_sj: boolean; actual_qty?: number | undefined; reason?: string | undefined }> | undefined;
  decision_items?: ReadonlyArray<{ lot_slug: string; good_qty: number; reject_qty: number; reason?: string | undefined }> | undefined;
  correction_kind?: string | undefined;
  source_event_slug?: string | undefined;
};

const addDuplicateIssues = (
  rows: ReadonlyArray<unknown> | undefined,
  identity: (index: number) => string,
  path: string,
  message: string,
  ctx: z.RefinementCtx,
): void => {
  if (!rows) return;
  const seen = new Set<string>();
  rows.forEach((_row, index) => {
    const key = identity(index);
    if (seen.has(key)) ctx.addIssue({ code: "custom", path: [path, index], message });
    seen.add(key);
  });
};

// Cross-field rules. Zod rejects .pick()/.partial() on a refined object, so the base stays unrefined.
export function validateQCIncomingRequest(value: QCIncomingRequestRules, ctx: z.RefinementCtx): void {
  const { items, count_items: countItems, decision_items: decisionItems } = value;
  addDuplicateIssues(items, (index) => `${items?.[index]?.po_item_slug}\u0000${items?.[index]?.supplier_batch ?? ""}`,
    "items", "Item PO dan batch supplier tidak boleh duplikat", ctx);
  addDuplicateIssues(countItems, (index) => countItems?.[index]?.lot_slug ?? "", "count_items", "Lot tidak boleh duplikat", ctx);
  addDuplicateIssues(decisionItems, (index) => decisionItems?.[index]?.lot_slug ?? "", "decision_items", "Lot tidak boleh duplikat", ctx);

  countItems?.forEach((item, index) => {
    if (item.matches_sj && item.actual_qty !== undefined) {
      ctx.addIssue({ code: "custom", path: ["count_items", index, "actual_qty"], message: "Jumlah aktual diisi hanya jika tidak sesuai SJ" });
    }
    if (!item.matches_sj && item.actual_qty === undefined) {
      ctx.addIssue({ code: "custom", path: ["count_items", index, "actual_qty"], message: "Jumlah aktual wajib diisi jika tidak sesuai SJ" });
    }
    if (!item.matches_sj && item.reason === undefined) {
      ctx.addIssue({ code: "custom", path: ["count_items", index, "reason"], message: "Alasan selisih wajib diisi" });
    }
  });

  decisionItems?.forEach((item, index) => {
    if (item.good_qty + item.reject_qty <= 0) {
      ctx.addIssue({ code: "custom", path: ["decision_items", index], message: "Jumlah GOOD dan REJECT harus lebih dari 0" });
    }
    if (item.reject_qty > 0 && item.reason === undefined) {
      ctx.addIssue({ code: "custom", path: ["decision_items", index, "reason"], message: "Alasan reject wajib diisi" });
    }
  });

  if ((value.correction_kind === undefined) !== (value.source_event_slug === undefined)) {
    ctx.addIssue({ code: "custom", path: ["source_event_slug"], message: "Koreksi wajib menyebut jenis dan event sumber" });
  }
}

// ─── Response ────────────────────────────────────────────────────────────────
const QCIncomingCountResponseSchema = z.object({
  slug: z.string(),
  matches_sj: z.boolean(),
  expected_qty: RMStockBalanceQuantitySchema,
  previous_qty: RMStockBalanceQuantitySchema,
  actual_qty: RMStockBalanceQuantitySchema,
  delta_qty: QCSignedQuantitySchema,
  reason: z.string().nullable(),
  occurred_on: StockBusinessDateSchema,
  created_by: z.string(),
  created_at: zDate,
  reversed: z.boolean(),
});

const QCIncomingDecisionResponseSchema = z.object({
  slug: z.string(),
  good_qty: RMStockBalanceQuantitySchema,
  reject_qty: RMStockBalanceQuantitySchema,
  reason: z.string().nullable(),
  notes: z.string().nullable(),
  occurred_on: StockBusinessDateSchema,
  created_by: z.string(),
  created_at: zDate,
  reversed: z.boolean(),
});

const QCIncomingCorrectionResponseSchema = z.object({
  slug: z.string(),
  kind: QCIncomingCorrectionKindEnumSchema,
  source_event_slug: z.string(),
  reason: z.string(),
  occurred_on: StockBusinessDateSchema,
  created_by: z.string(),
  created_at: zDate,
});

// QC custody of one lot: good + hold + reject + permanent issue + outstanding loan + handed over = accepted.
const QCIncomingLotResponseSchema = z.object({
  slug: z.string(),
  lot_code: z.string(),
  version: QCVersionSchema,
  supplier_batch: z.string().nullable(),
  receipt_item_slug: z.string(),
  received_qty: RMStockBalanceQuantitySchema,
  accepted_qty: RMStockBalanceQuantitySchema,
  counted_at: zDate.nullable(),
  good_qty: RMStockBalanceQuantitySchema,
  hold_qty: RMStockBalanceQuantitySchema,
  reject_qty: RMStockBalanceQuantitySchema,
  allocated_good_qty: RMStockBalanceQuantitySchema,
  free_good_qty: RMStockBalanceQuantitySchema,
  permanent_issue_qty: RMStockBalanceQuantitySchema,
  outstanding_loan_qty: RMStockBalanceQuantitySchema,
  handed_over_qty: RMStockBalanceQuantitySchema,
  counts: z.array(QCIncomingCountResponseSchema),
  decisions: z.array(QCIncomingDecisionResponseSchema),
  corrections: z.array(QCIncomingCorrectionResponseSchema),
});

const QCIncomingItemResponseSchema = z.object({
  slug: z.string(),
  po_item_slug: z.string(),
  rm: QCRawMaterialReferenceSchema,
  sj_qty: RMStockBalanceQuantitySchema,
  allocated_qty: RMStockBalanceQuantitySchema,
  received_qty: RMStockBalanceQuantitySchema,
  accepted_qty: RMStockBalanceQuantitySchema,
  // accepted − SJ; negative is a shortage that stays open on the PO.
  difference_qty: QCSignedQuantitySchema,
  lots: z.array(QCIncomingLotResponseSchema),
});

// Condition balances, Goods Issue, handover, and supplier coverage stay separate (contract §7).
const QCIncomingSummarySchema = z.object({
  sj_qty: RMStockBalanceQuantitySchema,
  received_qty: RMStockBalanceQuantitySchema,
  accepted_qty: RMStockBalanceQuantitySchema,
  count_adjustment_qty: QCSignedQuantitySchema,
  good_qty: RMStockBalanceQuantitySchema,
  hold_qty: RMStockBalanceQuantitySchema,
  reject_qty: RMStockBalanceQuantitySchema,
  allocated_good_qty: RMStockBalanceQuantitySchema,
  permanent_issue_qty: RMStockBalanceQuantitySchema,
  outstanding_loan_qty: RMStockBalanceQuantitySchema,
  handed_over_qty: RMStockBalanceQuantitySchema,
  supplier_open_qty: RMStockBalanceQuantitySchema,
  lot_count: z.number().int().nonnegative(),
  counted_lot_count: z.number().int().nonnegative(),
});

// One projection for list and detail. Detail adds items, timeline, and attachments.
export const ResponseQCIncomingSchema = z.object({
  slug: z.string(),
  incoming_number: z.string(),
  version: QCVersionSchema,
  status: QCIncomingStatusEnumSchema,
  po: z.object({
    slug: z.string(),
    po_number: z.string().nullable(),
    category: z.enum(PurchaseOrderCategory),
    status: z.enum(PurchaseOrderStatus),
    version: QCVersionSchema,
  }),
  supplier: z.object({ slug: z.string(), code: z.string(), name: z.string() }),
  sj_number: z.string(),
  sj_date: StockBusinessDateSchema,
  received_on: StockBusinessDateSchema.nullable(),
  qc_warehouse: QCWarehouseReferenceSchema,
  destination_warehouse: QCWarehouseReferenceSchema,
  receipt: z.object({ slug: z.string(), receipt_number: z.string() }).nullable(),
  notes: z.string().nullable(),
  cancel_reason: z.string().nullable(),
  cancelled_by: z.string().nullable(),
  cancelled_at: zDate.nullable(),
  created_by: z.string(),
  created_at: zDate,
  updated_at: zDate,
  summary: QCIncomingSummarySchema,
  items: z.array(QCIncomingItemResponseSchema).optional(),
  timeline: z.array(QCTimelineEventSchema).optional(),
  attachments: z.array(ResponseQCAttachmentSchema).optional(),
  // Mutation responses: true when an idempotent replay returns the first result.
  replayed: z.boolean().optional(),
});
export type ResponseQCIncomingDTO = z.infer<typeof ResponseQCIncomingSchema>;

// ─── Query / Param ───────────────────────────────────────────────────────────
export const QC_INCOMING_SORT_KEYS = ["created_at", "sj_date", "incoming_number"] as const;

export const QueryQCIncomingSchema = z.object({
  // Prefix search on the Incoming number or SJ number.
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  status: QCIncomingStatusEnumSchema.optional(),
  po_slug: StockSlugSchema.optional(),
  qc_warehouse_slug: StockSlugSchema.optional(),
  destination_warehouse_slug: StockSlugSchema.optional(),
  date_from: StockBusinessDateSchema.optional(),
  date_to: StockBusinessDateSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(25),
  sortBy: z.enum(QC_INCOMING_SORT_KEYS).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryQCIncomingDTO = z.infer<typeof QueryQCIncomingSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ────────────────
// The list endpoint returns PaginatedResponse<ResponseQCIncomingDTO, QueryQCIncomingDTO>.
export const ResponseQCIncomingListSchema = z.object({
  items: z.array(ResponseQCIncomingSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryQCIncomingSchema,
});
export type ResponseQCIncomingListDTO = z.infer<typeof ResponseQCIncomingListSchema>;

export const ParamQCIncomingSchema = z.object({
  slug: StockSlugSchema,
});
export type ParamQCIncomingDTO = z.infer<typeof ParamQCIncomingSchema>;
```

The RM quantity primitives come from `packages/shared/src/inventory/stock-condition/stock-condition.schema.ts`:

| Schema | Rule |
| --- | --- |
| `RMStockQuantitySchema` | 0.01 to 1,000,000,000, two decimals |
| `RMStockNonnegativeQuantitySchema` | 0 to 1,000,000,000, two decimals |
| `RMStockBalanceQuantitySchema` | Response balance, two decimals |
| `StockBusinessDateSchema` | `YYYY-MM-DD` |
| `StockReasonSchema`, `StockNotesSchema` | Trimmed reason and notes |
| `StockSlugSchema` | Slug of a path or body reference |

Enums from `@erp/shared/enums`: `QCIncomingStatus`, `QCIncomingCorrectionKind`, `QCAuditEventType`, `PurchaseOrderCategory`, `PurchaseOrderStatus`.

### 3.1 Route request schemas

Each route picks fields from `RequestQCIncomingSchema` (`incoming.route.ts`). All request objects are strict. An unknown field returns 422.

| Route | Required fields | Optional fields |
| --- | --- | --- |
| `POST /` | `po_slug`, `expected_po_version`, `idempotency_key`, `sj_number`, `sj_date`, `qc_warehouse_slug`, `items[]` (`po_item_slug`, `sj_qty`) | `destination_warehouse_slug`, `notes` |
| `PATCH /:slug` | `expected_version`, `idempotency_key` | `sj_number`, `sj_date`, `qc_warehouse_slug`, `notes`, `items[]` (`po_item_slug`, `sj_qty`) |
| `POST /:slug/cancel` | `expected_version`, `idempotency_key`, `reason` | — |
| `POST /:slug/receive` | `expected_version`, `expected_po_version`, `idempotency_key`, `received_on`, `items[]` (`po_item_slug`, `received_qty`) | `sj_number`, `sj_date`, `notes`, `items[].over_receipt_reason`, `items[].supplier_batch`, `items[].packing_lines`; multipart files `packing_list_files` (one active Packing List file is required) and `sj_files` |
| `POST /:slug/counts` | `expected_version`, `expected_po_version`, `idempotency_key`, `count_items[]` | — |
| `POST /:slug/decisions` | `expected_version`, `idempotency_key`, `decision_items[]` | — |
| `POST /:slug/corrections` | `expected_version`, `idempotency_key`, `correction_kind`, `source_event_slug`, `reason` | `expected_po_version` (required for `RECEIVE` and `COUNT`) |

Cross-field rules (`validateQCIncomingRequest` and the route refine):

- `items`: one `po_item_slug` and `supplier_batch` pair at most one time. Receive can send two rows of one PO item with different batches.
- `count_items` and `decision_items`: one `lot_slug` at most one time.
- `matches_sj = true` refuses `actual_qty`. `matches_sj = false` needs `actual_qty` (0 is allowed) and `reason`.
- A decision needs `good_qty + reject_qty > 0`. `reject_qty > 0` needs `reason`.
- A correction needs `correction_kind` and `source_event_slug` together. `RECEIVE` and `COUNT` need `expected_po_version`.

### 3.2 Response fields

| Field | Meaning |
| --- | --- |
| `slug`, `incoming_number` | `qci-<uuid>`. `QCI-YYYYMM-NNNNN` (monthly sequence, Asia/Jakarta month). |
| `version` | Starts at 1. Each write, each attachment change, and each status refresh adds 1. |
| `status` | `QCIncomingStatus`. See §2. |
| `po` | `{ slug, po_number, category, status, version }`. `category` is `FRAGRANCE`, `IMPORT`, or `LOCAL` from the supplier. |
| `supplier` | `{ slug, code, name }` |
| `sj_number`, `sj_date` | Supplier delivery note number and date |
| `received_on` | Business date of the physical receipt. `null` before receive. |
| `qc_warehouse`, `destination_warehouse` | `{ slug, name }`. The destination is the RM warehouse of the PO. |
| `receipt` | `{ slug, receipt_number }` of the PO receipt that receive posted. `null` before receive. |
| `cancel_reason`, `cancelled_by`, `cancelled_at` | Set by cancel, or by a RECEIVE correction of the last active lot |
| `summary` | Totals of the active lots, see below |
| `items[]` | Detail only. One row per PO item with `sj_qty`, `allocated_qty`, `received_qty`, `accepted_qty`, `difference_qty` (accepted − SJ), and `lots[]`. |
| `items[].lots[]` | Lot balances (`good_qty`, `hold_qty`, `reject_qty`, `allocated_good_qty`, `free_good_qty`, `permanent_issue_qty`, `outstanding_loan_qty`, `handed_over_qty`), `counts[]`, `decisions[]`, `corrections[]` |
| `timeline[]` | Detail only. `QCAuditEvent` rows: `event_type`, `lot_slug`, `actor_email`, `created_at`. |
| `attachments[]` | Detail only. All attachments, including deleted ones (`deleted_at` is not `null`). |
| `replayed` | Mutation responses only. `true` for a replay of the stored first result. |

`summary` fields:

- `sj_qty`: sum of the SJ quantities of the items.
- `received_qty`, `accepted_qty`: sums over active lots. `count_adjustment_qty` = accepted − received.
- `good_qty`, `hold_qty`, `reject_qty`, `allocated_good_qty`, `permanent_issue_qty`, `outstanding_loan_qty`, `handed_over_qty`: lot custody sums.
- `supplier_open_qty`: sum of the PO supplier open quantity of the PO items of this Incoming.
- `lot_count`, `counted_lot_count`: active lots, and active lots with `counted_at`.

Lot custody rule (CHECK `qc_lots`): `good + hold + reject + issued_permanent + loan_outstanding + handed_over = accepted`.
`free_good_qty = good_qty − allocated_good_qty`. A lot with a RECEIVE correction has all balances at 0.

## 4. Routing

| Method | Path | Route permission | Purchase category key | Success | Main errors |
| --- | --- | --- | --- | --- | --- |
| GET | `/` | `qc:incoming:read` | read (filter, no 403) | 200 `PaginatedResponse<ResponseQCIncomingDTO, QueryQCIncomingDTO>` | 401, 403, 422 |
| POST | `/` | `qc:incoming:create` | read + receive | 201 new, 200 replay | 400, 401, 403, 404, 409, 422 |
| GET | `/:slug` | `qc:incoming:read` | read | 200 detail | 401, 403, 404, 422 |
| PATCH | `/:slug` | `qc:incoming:create` | read + receive | 200 (new or replay) | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/cancel` | `qc:incoming:cancel` | read + receive | 200 (new or replay) | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/receive` | `qc:incoming:receive` | read + receive | 201 new, 200 replay | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/counts` | `qc:incoming:count` | read + receive | 201 new, 200 replay | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/decisions` | `qc:incoming:decide` | read | 201 new, 200 replay | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/corrections` | `qc:incoming:correct` | `RECEIVE`, `COUNT`: read + reverse. `DECISION`: read. | 201 new, 200 replay | 400, 401, 403, 404, 409, 422 |

The Purchase category keys are `purchase:po:<category>:read`, `purchase:po:<category>:receive`, and `purchase:po:<category>:reverse`, with `<category>` = `fragrance`, `import`, or `local`.
QC keys never give Purchase category access. The service checks the category key after the PO lock and again on a replay.

Rules:

- A system position (`is_system`) passes every permission check.
- The list returns only Incoming documents of the categories that the actor can read. Without a category read key, the list is empty.
- `search` is a prefix match on `incoming_number` (upper case) or `sj_number`. `date_from` and `date_to` filter `sj_date`.
- Create: the PO status must be `ORDERED` or `PARTIALLY_RECEIVED`. The supplier must be active. The PO must have a destination warehouse.
- Create: the QC warehouse must have `stock_role = QC_INCOMING`, the type `RAW_MATERIAL`, and no `deleted_at`. The PO destination must be `STANDARD` and `RAW_MATERIAL`, or an FG-only warehouse for Kertas Tester; `destination_kind` (`RM`/`FG`) is stored once. An FG lot accepts whole quantities only (422 `QC_FG_QTY_NOT_WHOLE`).
- Create: if `destination_warehouse_slug` is set, it must be the PO destination.
- Allocation per PO item: remaining = supplier open − allocations of other `AWAITING_RECEIPT` Incoming documents. `allocated_qty = min(sj_qty, remaining)`. If remaining is 0 or less, the API returns `QC_QUANTITY_MISMATCH`.
- Edit and cancel: only `AWAITING_RECEIPT`. Edit with `items` replaces the item set and allocates again. Cancel sets every `allocated_qty` to 0.
- Receive: `received_on` must not be after today, must be in the correction window (current month and 6 months back, Asia/Jakarta), and must not be before `sj_date` when the Incoming has one.
- Receive: needs one active Packing List file, stored or new; otherwise 400 `QC_PACKING_LIST_REQUIRED`. It also needs an SJ number, date, and file, stored or sent; otherwise 400 `QC_SJ_REQUIRED` ([rule](../../../../../../docs/modules/qc/final-decision/README.md), BR24).
- Receive: each row is one lot. Rows of one PO item must differ by `supplier_batch`. Every row must belong to an item of this Incoming.
- Receive over-receipt guard per PO item: remaining = supplier open − allocations of other active Incoming documents. Above the remaining quantity, every row needs `over_receipt_reason`. Above 110% of the remaining quantity, the API refuses the request.
- Receive posts one `PurchaseReceipt` (`type = RECEIPT`, `warehouse_id` = QC warehouse, `receipt_date` = `received_on`) and one receipt item per lot. The PO destination stays the RM warehouse.
- Receive sets `allocated_qty` to 0 on every item. Items that did not arrive return to the PO remaining quantity.
- Counts, decisions, and corrections post on the server date (today, Asia/Jakarta).
- Count: the lot must have no downstream custody (GOOD, REJECT, permanent issue, loan, handover, or GOOD allocation). The whole custody must be in HOLD.
- Count with `matches_sj = true`: actual = SJ quantity of the Incoming item. This works only when the item has one lot. An item with several lots returns `QC_QUANTITY_MISMATCH`.
- Count with `matches_sj = false`: actual = `actual_qty`. The reference `expected_qty` is the SJ quantity (one lot) or the received quantity of the lot.
- Count delta = actual − current accepted quantity. A negative delta must not be larger than HOLD.
- Count over-receipt guard on a positive net delta per PO item: `NO_REMAINING` and `OVER_TOLERANCE` refuse the request. `REASON_REQUIRED` needs `over_receipt_reason` on each positive row.
- A count with delta 0 records the count only. It posts no stock, writes no coverage correction, and does not change the PO version.
- Decision: the lot must have a count. `good_qty + reject_qty` must not be more than HOLD. The rest stays in HOLD. REJECT creates no supplier claim.
- RECEIVE correction: the lot must have no downstream custody, `accepted_qty = received_qty` (reverse the count corrections first), and HOLD ≥ received. It posts a legacy-shaped `REVERSAL` receipt, HOLD −received, and sets the lot balances to 0.
- COUNT correction: only the last active count of the lot. The lot must have no downstream custody. It writes a reversing `PurchaseReceiptQuantityCorrection` and moves HOLD by −delta.
- A COUNT correction of a negative count raises the coverage. It uses the over-receipt guard. The correction `reason` is the over-receipt reason.
- DECISION correction: the decision GOOD must still be free (not allocated), and the decision REJECT must still be in the lot. It moves GOOD and REJECT back to HOLD.
- A lot with a RECEIVE correction refuses counts, decisions, and later corrections with `QC_STATE_INVALID`.
- Each correction reverses one source event one time. A second correction of the same source returns `QC_STATE_INVALID`.

### 4.1 Idempotency

Each write sends `idempotency_key` (UUID). The service stores the scope, the key, and the request hash on the primary `QCAuditEvent` of the write.

| Operation | Scope | Hash fields |
| --- | --- | --- |
| Create | `QC_INCOMING_CREATE:<account id>` | `po_slug`, `expected_po_version`, trimmed `sj_number`, `sj_date`, `qc_warehouse_slug`, `destination_warehouse_slug`, trimmed `notes`, sorted items (`po_item_slug`, `sj_qty` with two decimals) |
| Edit | `QC_INCOMING_UPDATE:<account id>` | `slug`, `expected_version`, `sj_number`, `sj_date`, `qc_warehouse_slug`, `notes`, sorted items |
| Cancel | `QC_INCOMING_CANCEL:<account id>` | `slug`, `expected_version`, trimmed `reason` |
| Receive | `QC_INCOMING_RECEIVE:<account id>` | `slug`, `expected_version`, `expected_po_version`, `received_on`, `notes`, sorted items (`po_item_slug`, `received_qty`, `over_receipt_reason`, `supplier_batch`) |
| Counts | `QC_INCOMING_COUNT:<account id>` | `slug`, `expected_version`, `expected_po_version`, sorted count items |
| Decisions | `QC_INCOMING_DECIDE:<account id>` | `slug`, `expected_version`, sorted decision items |
| Corrections | `QC_INCOMING_CORRECT:<account id>` | `slug`, `expected_version`, `expected_po_version`, `correction_kind`, `source_event_slug`, trimmed `reason` |

- The hash is SHA-256 of the canonical JSON (sorted keys, `undefined` as `null`). It includes the expected versions.
- The replay check runs before the date, version, state, and balance checks. A retry after a version change still returns the first result.
- A replay returns the stored first response (`payload.result` of the audit event), not the current aggregate. The response has `replayed: true` and status 200.
- A replay checks the Purchase category key of the operation again. Without it, the replay returns 403.
- The same key with another payload returns 409 `IDEMPOTENCY_CONFLICT`.
- The same key from another actor is a new request, because the scope contains the account id.
- Two identical requests at the same time: one commits. The other gets a unique violation and returns the stored result as a replay. If no stored result exists, it returns 409 `STOCK_POSTING_CONFLICT`.
- Receive also writes the key and the hash to `purchase_receipts.idempotency_key` and `request_hash`.

### 4.2 Supplier coverage and PO status

Per PO item (`purchase.coverage.utils.ts`):

- `supplier_received = net receipts + net count corrections`.
- `open = max(ordered − cancelled − supplier_received − legacy_settled_missing, 0)`.
- Goods Issue, loans, quality decisions, and handovers do not change the supplier coverage.

Receive, a count with a delta, a RECEIVE correction, and a COUNT correction with a delta recompute the PO status and add 1 to the PO version.
The status is `ORDERED` (nothing received), `PARTIALLY_RECEIVED`, `RECEIVED` (every line open = 0), or `CANCELLED`.

## 5. Database and index

Models: see `apps/api/docs/DATABASE.md` §QC Incoming. Migrations: `20261019090000_qc_incoming` and `20261019110000_qc_list_indexes`.

- `qc_incomings`: `slug @unique`, `incoming_number @unique`, `receipt_id @unique`. Indexes `(status, created_at)`, `(qc_warehouse_id, created_at)`, `(destination_warehouse_id, created_at)`, `(po_id, created_at)`, `sj_date`, and GIN trigram on `incoming_number` and `sj_number`.
- `qc_incoming_items`: `@@unique([incoming_id, po_item_id])`, indexes on `po_item_id` and `po_id`.
- `qc_lots`: `slug @unique`, `lot_code @unique` (`LOT-YYYYMM-NNNNN`), `receipt_item_id @unique`. Indexes on `incoming_id`, `incoming_item_id`, `po_item_id`, `supplier_batch`, `(qc_warehouse_id, rm_id)`.
- `qc_counts`, `qc_decisions`: indexes `(lot_id, created_at)` and `(incoming_id, created_at)`.
- `qc_incoming_corrections`: `lot_id`, `count_id`, `decision_id`, and `reversal_receipt_item_id` are unique. One source event has at most one correction.
- `purchase_receipt_quantity_corrections`: `count_id`, `incoming_correction_id`, and `reversal_of_id` are unique. CHECK `delta_qty <> 0`.
- `qc_audit_events`: `@@unique([idempotency_scope, idempotency_key])`.
- Composite foreign keys keep a lot, its Incoming, its PO item, its RM, its receipt item, and its warehouses in one chain.
- CHECK constraints: version > 0, QC warehouse ≠ destination, receipt and `received_on` set together from `QUANTITY_CHECK`, `received_on ≥ sj_date`, lot custody sum, `allocated_good_qty ≤ good_qty`, count `matches_sj` rule, decision quantities.

## 6. Error catalog

| HTTP | Code | Message | Trigger |
| --- | --- | --- | --- |
| 400 | `QC_STATE_INVALID` | `Status PO tidak dapat menerima kedatangan` | Create or receive on a PO that is not `ORDERED` or `PARTIALLY_RECEIVED` |
| 400 | `QC_STATE_INVALID` | `Supplier PO sudah tidak aktif` | Supplier in the trash |
| 400 | `QC_STATE_INVALID` | `PO belum memiliki gudang tujuan` | PO without a destination warehouse |
| 400 | `QC_STATE_INVALID` | `Raw Material PO sudah tidak aktif` | RM of a PO item in the trash |
| 400 | `QC_STATE_INVALID` | `Incoming hanya dapat diubah sebelum diterima` | Edit after receive or cancel |
| 400 | `QC_STATE_INVALID` | `Incoming yang sudah diterima atau dibatalkan tidak dapat dibatalkan; gunakan koreksi penerimaan` | Cancel after receive or cancel |
| 400 | `QC_STATE_INVALID` | `Incoming sudah diterima atau dibatalkan` | Second receive |
| 400 | `QC_STATE_INVALID` | `Incoming belum diterima atau sudah dibatalkan` | Count, decision, or correction before receive or after cancel |
| 400 | `QC_STATE_INVALID` | `Lot <code> sudah dikoreksi penerimaannya`, `Penerimaan lot sudah dikoreksi` | Lot with a RECEIVE correction |
| 400 | `QC_STATE_INVALID` | `Lot <code> belum selesai dihitung` | Decision on a lot without a count |
| 400 | `QC_STATE_INVALID` | `Hitung sudah dikoreksi`, `Hanya hitung terakhir lot yang dapat dikoreksi`, `Keputusan sudah dikoreksi` | Second correction, or a COUNT correction that is not the last active count |
| 400 | `QC_QUANTITY_MISMATCH` | `Item PO <slug> tidak memiliki sisa yang dapat dialokasikan` | Create or edit with no PO remaining quantity |
| 400 | `QC_QUANTITY_MISMATCH` | `Item penerimaan tidak terdapat pada Incoming ini` | Receive row for a PO item outside the Incoming |
| 400 | `QC_QUANTITY_MISMATCH` | `Item PO <slug> sudah tidak memiliki sisa yang dapat diterima` | Receive, `NO_REMAINING` |
| 400 | `QC_QUANTITY_MISMATCH` | `Alasan over-receipt wajib diisi untuk item PO <slug>` | Receive, `REASON_REQUIRED` |
| 400 | `QC_QUANTITY_MISMATCH` | `Qty over-receipt item PO <slug> melebihi toleransi 10%` | Receive, `OVER_TOLERANCE` |
| 400 | `QC_QUANTITY_MISMATCH` | `Item lot <code> memiliki beberapa batch; isi jumlah aktual per lot` | `matches_sj = true` on an item with several lots |
| 400 | `QC_QUANTITY_MISMATCH` | `Kelebihan hitung tidak dapat diposting: item PO sudah tidak memiliki sisa` | Count, `NO_REMAINING` |
| 400 | `QC_QUANTITY_MISMATCH` | `Alasan over-receipt wajib diisi untuk kelebihan hitung` | Count, `REASON_REQUIRED` |
| 400 | `QC_QUANTITY_MISMATCH` | `Kelebihan hitung melebihi toleransi 10%` | Count, `OVER_TOLERANCE` |
| 400 | `QC_QUANTITY_MISMATCH` | `Koreksi hitung tidak dapat diposting: item PO sudah tidak memiliki sisa`, `Koreksi hitung melebihi toleransi 10%` | COUNT correction of a negative count, `NO_REMAINING` or `OVER_TOLERANCE` |
| 400 | `QC_DOWNSTREAM_EXISTS` | `Lot <code> sudah memiliki keputusan, pengeluaran, atau penyerahan` | Count on a lot with downstream custody |
| 400 | `QC_DOWNSTREAM_EXISTS` | `Lot sudah memiliki keputusan, pengeluaran, atau penyerahan; selesaikan dokumen terkait` | RECEIVE or COUNT correction with downstream custody |
| 400 | `QC_DOWNSTREAM_EXISTS` | `Balik koreksi hitung lot terlebih dahulu` | RECEIVE correction while accepted ≠ received |
| 400 | `QC_DOWNSTREAM_EXISTS` | `Saldo keputusan sudah dialokasikan atau dipakai dokumen lain; selesaikan dokumen terkait` | DECISION correction when GOOD is allocated or REJECT is not in the lot |
| 400 | `STOCK_INSUFFICIENT` | `Saldo HOLD lot tidak mencukupi untuk koreksi hitung`, `Saldo HOLD lot tidak mencukupi untuk koreksi penerimaan`, `Keputusan lot <code> melebihi saldo HOLD`, `Saldo kondisi stok tidak mencukupi` | Lot HOLD or the ledger balance is too low |
| 400 | `STOCK_DATE_INVALID` | `Tanggal tidak boleh melewati hari ini` | `received_on` after today (Asia/Jakarta) |
| 400 | `STOCK_DATE_INVALID` | `Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)` | `received_on` outside the correction window |
| 400 | `STOCK_DATE_INVALID` | `Tanggal terima tidak boleh sebelum tanggal SJ` | `received_on` before `sj_date` |
| 400 | `WAREHOUSE_STOCK_ROLE_INVALID` | `Gudang penerimaan wajib gudang QC_INCOMING bertipe RAW_MATERIAL` | QC warehouse with another role or type |
| 400 | `QC_DESTINATION_MISMATCH` | `Gudang tujuan PO wajib gudang STANDARD bertipe RAW_MATERIAL atau FG`, `Gudang tujuan harus sama dengan gudang tujuan PO` | PO destination not valid, or another destination in the request |
| 422 | `QC_FG_QTY_NOT_WHOLE` | `Lot Kertas Tester ke gudang FG wajib berjumlah bulat` | Fractional receive, count, decision, Goods Issue, return, settlement, or handover qty on an FG lot |
| 401 | `UNAUTHORIZED` | `Bearer token required`, `Invalid or expired access token`, `Account not found` | Authentication failure |
| 403 | `FORBIDDEN` | `Permission required: <key>` | Missing QC route key or Purchase category key |
| 404 | `QC_DOCUMENT_NOT_FOUND` | `Incoming QC tidak ditemukan`, `PO tidak ditemukan`, `Gudang QC tidak ditemukan`, `Item PO tidak ditemukan pada PO ini`, `Lot tidak ditemukan pada Incoming ini` | Unknown reference |
| 404 | `QC_DOCUMENT_NOT_FOUND` | `Lot sumber koreksi tidak ditemukan pada Incoming ini`, `Hitung sumber koreksi tidak ditemukan pada Incoming ini`, `Keputusan sumber koreksi tidak ditemukan pada Incoming ini` | Unknown `source_event_slug` |
| 409 | `IDEMPOTENCY_CONFLICT` | `Idempotency key sudah dipakai untuk payload lain` | Same key with another payload |
| 409 | `STALE_VERSION` | `Versi dokumen sudah berubah, muat ulang data` | `expected_version`, `expected_po_version`, or `expected_lot_version` is not current |
| 409 | `STOCK_POSTING_CONFLICT` | `Posting QC bentrok, coba lagi`, `Saldo stok berubah bersamaan, coba lagi` | Concurrent write without a stored result, or a concurrent balance change |
| 409 | `PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED` | `Nomor receipt bulanan sudah habis` | More than 9999 receipt numbers in one month |
| 422 | `VALIDATION_ERROR` | `Validasi gagal` | Schema failure, unknown field, or cross-field rule |

The error body is `{ success: false, error, message, code, requestId }`. A `VALIDATION_ERROR` also has `details`.

## 7. Testing

| File | Scope |
| --- | --- |
| `packages/shared/src/qc/incoming/incoming.schema.test.ts` | Request picks, cross-field rules, response, list wrapper, query |
| `src/test/qc/incoming/incoming.service.test.ts` | Create (QC-01), edit and cancel, Purchase category access (QC-24) |
| `src/test/qc/incoming/incoming.receive.test.ts` | Receive into HOLD (QC-02 to QC-04), idempotency, versions, rollback (QC-22) |
| `src/test/qc/incoming/incoming.count.test.ts` | Counts (QC-05 to QC-07), RECEIVE and COUNT corrections, posting dates (QC-21), `matches_sj` on several lots |
| `src/test/qc/incoming/incoming.decision.test.ts` | Decisions (QC-08, QC-09, QC-20, QC-25), DECISION correction |
| `src/test/qc/incoming/incoming.routes.test.ts` | 401, 403, 201/200 with `safeParse` of the shared schema, category read on mutations |
| `src/test/migration/qc-incoming.migration.test.ts` | Constraints of the QC migration |

Run from `apps/api` on the assigned test slot: `bun test --serial src/test/qc/incoming`.

## 8. Add-feature checklist

1. Change `incoming.schema.ts` in `packages/shared` first, with a schema test.
2. Write the failing service or route test, then change the service.
3. Keep each stock change in `postStockEntries` inside the Incoming transaction, in the lock order of §2.
4. Keep the replay check before the date, version, state, and balance checks. Store the first result with `storeQcResult`.
5. Use the shared supplier coverage reader for every coverage read. Do not add a second formula.
6. Update this README, `frontend-integration.md`, the UIT document, and the Postman folder `QC → Incoming`.
7. Run `bun run typecheck` and the affected tests on the assigned test slot.

## 9. Cross-references

- FE contract: [frontend-integration.md](./frontend-integration.md).
- Goods Issue: [../issue/README.md](../issue/README.md). Handover: [../handover/README.md](../handover/README.md). Attachment: [../attachment/README.md](../attachment/README.md).
- Purchase PO and receipt: [../../purchase/po/README.md](../../purchase/po/README.md).
- Warehouse: [../../warehouse/README.md](../../warehouse/README.md).
- Database: [../../../DATABASE.md](../../../DATABASE.md).
- Global: [ERROR_HANDLING](../../../ERROR_HANDLING.md), [AUTH](../../../AUTH.md).
- UIT: [QC Incoming FE UIT](../../../../../../docs/testing/qc-incoming-fe-uit.md).
