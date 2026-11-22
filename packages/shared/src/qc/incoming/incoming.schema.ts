import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import {
  PurchaseOrderCategory,
  PurchaseOrderStatus,
  QCAuditEventTypeEnumSchema,
  QCDestinationKindEnumSchema,
  QCIncomingCorrectionKindEnumSchema,
  QCIncomingCoverageRuleEnumSchema,
  QCIncomingStatusEnumSchema,
} from "../../enums.js";
import { PurchaseItemQuantitiesSchema } from "../../purchase/po/item-quantities.schema.js";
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

// Paired FG of a Kertas Tester RM (handover to an FG warehouse).
export const QCFinishedGoodReferenceSchema = z.object({ code: z.string(), name: z.string() });
export type QCFinishedGoodReferenceDTO = z.infer<typeof QCFinishedGoodReferenceSchema>;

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
  // Null for a lot of a new arrival: QC picks the destination at the handover (receipt flow BR7, plan N6).
  destination_warehouse: QCWarehouseReferenceSchema.nullable(),
  // Additive: the stock kind the lot becomes at the handover receive, and the paired FG of an FG lot.
  destination_kind: QCDestinationKindEnumSchema.optional(),
  fg: QCFinishedGoodReferenceSchema.nullable().optional(),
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

// ─── Create request (multipart, api.md → "Create request (multipart)") ───────
// Part `payload` holds one JSON text; `sj_files` (1–5 files) and `packing_list_files` (0–4 files) hold the files.
// Both file parts together hold at most QC_INCOMING_CREATE_MAX_FILES files and QC_INCOMING_CREATE_MAX_TOTAL_BYTES bytes.
// Each file keeps the QC_ATTACHMENT_MAX_BYTES limit. The route and the service enforce the counts and sizes.
export const QC_INCOMING_CREATE_PAYLOAD_FIELD = "payload";
export const QC_INCOMING_CREATE_SJ_FILES_FIELD = "sj_files";
export const QC_INCOMING_CREATE_PACKING_LIST_FILES_FIELD = "packing_list_files";
export const QC_INCOMING_CREATE_MAX_FILES = 5;
export const QC_INCOMING_CREATE_MAX_PACKING_LIST_FILES = QC_INCOMING_CREATE_MAX_FILES - 1;
export const QC_INCOMING_CREATE_MAX_TOTAL_BYTES = 100 * 1024 * 1024;

// The idempotency key is required (S11). The request hash also covers the SHA-256 of each file (service).
export const RequestQCIncomingCreatePayloadSchema = RequestQCIncomingSchema.pick({
  po_slug: true, expected_po_version: true, idempotency_key: true, sj_number: true, sj_date: true,
  qc_warehouse_slug: true, notes: true, items: true,
}).required({ po_slug: true, expected_po_version: true, sj_number: true, sj_date: true, qc_warehouse_slug: true, items: true })
  .extend({ items: z.array(QCIncomingItemInputSchema.pick({ po_item_slug: true, sj_qty: true }).required()).min(1, "Minimal 1 item").max(100, "Maksimal 100 item") })
  .superRefine(validateQCIncomingRequest);
export type RequestQCIncomingCreatePayloadDTO = z.input<typeof RequestQCIncomingCreatePayloadSchema>;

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
  // Additive: the paired FG of the lot RM when the incoming goes to an FG warehouse.
  fg: QCFinishedGoodReferenceSchema.nullable().optional(),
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
  // Additive: the PO item quantities of the one coverage source (receipt flow BR15).
  po_coverage: PurchaseItemQuantitiesSchema.optional(),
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
  // Null for an incoming created by an arrival: QC picks the destination at the handover (receipt flow BR7, plan N6).
  destination_warehouse: QCWarehouseReferenceSchema.nullable(),
  // Additive: the arrival shipment; null for an incoming created before the release.
  shipment: z.object({ slug: z.string(), reference: z.string().nullable(), po_slug: z.string() }).nullable().optional(),
  // Additive: LEGACY posts the receipt at physical receipt, COUNT at the count (receipt flow BR12).
  coverage_rule: QCIncomingCoverageRuleEnumSchema.optional(),
  // Additive: RM or FG (Kertas Tester to an FG warehouse); stored at create, never changes.
  destination_kind: QCDestinationKindEnumSchema.optional(),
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
