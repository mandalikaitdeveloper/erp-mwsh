import { z } from "zod";
import { zDate, zQueryNumber, withListWindow, zListTake } from "../../lib/boundary.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import { zPaginated } from "../../lib/paginated.js";
import { purchaseItemLineFields } from "../../purchase/po/item-options.schema.js";
import {
  PurchaseOrderCategory,
  PurchaseOrderStatus,
  QCAuditEventTypeEnumSchema,
  QCDecisionRecommendationEnumSchema,
  QCCountOutcomeEnumSchema,
  QCDecisionResultEnumSchema,
  QCDestinationKindEnumSchema,
  QCFullInspectionReasonEnumSchema,
  QCIncomingCorrectionKindEnumSchema,
  QCIncomingCoverageRuleEnumSchema,
  QCIncomingStatusEnumSchema,
  QCInspectionLevelEnumSchema,
  QCIssuePurposeEnumSchema,
  QCIssueStatusEnumSchema,
  QCLotQualityStatusEnumSchema,
  QCLotStockPlaceEnumSchema,
} from "../../enums.js";
import { boxLinesQuantity } from "./count-calculation.js";
import { PurchaseItemQuantitiesSchema } from "../../purchase/po/item-quantities.schema.js";
import {
  RMStockBalanceQuantitySchema,
  RMStockQuantitySchema,
  StockBusinessDateSchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../warehouse/stock/stock-condition.schema.js";
import { ResponseQCAttachmentSchema } from "../attachment/attachment.schema.js";
import { ResponseQCDecisionDefectSchema } from "./decision-defect.schema.js";

// ─── QC primitives shared by the incoming and issue contracts ─────
// RM quantities reuse the Purchase/stock rules: commands 0.01–1,000,000,000 with two decimals.
export const QCVersionSchema = z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0");
export type QCVersionDTO = z.infer<typeof QCVersionSchema>;
export const QCIdempotencyKeySchema = z.uuid("Idempotency key harus UUID");
export type QCIdempotencyKeyDTO = z.infer<typeof QCIdempotencyKeySchema>;

// PostgreSQL text cannot hold U+0000, so a QC text field refuses it with a field issue instead of a 500 at the write
// (sampling standard QA Q5; CODE be r1 F2). The one rule of every QC text field that stores free text.
export const refuseNulCharacter = (schema: z.ZodString): z.ZodString =>
  schema.refine((value) => !value.includes("\u0000"), "Teks tidak boleh berisi karakter NUL");

// The supplier batch of a lot, at the receipt and at a batch change (final-decision BR42, I17). The trim removes the
// whitespace set of the CHECK qc_lots_supplier_batch_check, so a valid value never meets that CHECK.
export const QC_SUPPLIER_BATCH_MAX_LENGTH = 100;
const SUPPLIER_BATCH_MAX_MESSAGE = "Batch supplier maksimal 100 karakter";
export const QCSupplierBatchSchema = refuseNulCharacter(
  z.string().trim().min(1, "Batch supplier wajib diisi").max(QC_SUPPLIER_BATCH_MAX_LENGTH, SUPPLIER_BATCH_MAX_MESSAGE),
);
export type QCSupplierBatchDTO = z.infer<typeof QCSupplierBatchSchema>;

// Signed response quantity (count delta, count adjustment, difference to SJ).
export const QCSignedQuantitySchema = z
  .number()
  .finite()
  .min(-Number.MAX_SAFE_INTEGER)
  .max(Number.MAX_SAFE_INTEGER)
  .refine(hasMaxDecimals(2), "Maksimal 2 angka desimal");
export type QCSignedQuantityDTO = z.infer<typeof QCSignedQuantitySchema>;

export const QCWarehouseReferenceSchema = z.object({ slug: z.string(), name: z.string() });
export type QCWarehouseReferenceDTO = z.infer<typeof QCWarehouseReferenceSchema>;

// Destination warehouse of an incoming item or lot (part B): the stock kind comes with it.
export const QCDestinationWarehouseReferenceSchema = z.object({ slug: z.string(), name: z.string(), kind: QCDestinationKindEnumSchema });
export type QCDestinationWarehouseReferenceDTO = z.infer<typeof QCDestinationWarehouseReferenceSchema>;

// Error codes of the item flow (staging S4-2, api.md → Error codes (S4-2)); kept after the #995 back-merge (plan N8).
export const QC_ITEM_FLOW_ERROR_CODE = {
  // 422: a destination that is not the main holder of an allowed type (BR13).
  QC_DESTINATION_NOT_ALLOWED: "QC_DESTINATION_NOT_ALLOWED",
  // 409 "Gudang utama belum diatur": the main holder of a needed type is missing (BR34). Terima Fisik never answers it.
  WAREHOUSE_MAIN_NOT_SET: "WAREHOUSE_MAIN_NOT_SET",
  // 422: the item-unit quantity is not whole for an FG item or has more than 2 decimals for an RM item (BR15).
  QC_ITEM_UNIT_QTY_INVALID: "QC_ITEM_UNIT_QTY_INVALID",
  // 409: a decision correction on a lot that a Penyerahan handed over and that is not reversed (BR45).
  QC_LOT_HANDED_OVER: "QC_LOT_HANDED_OVER",
} as const;
export type QCItemFlowErrorCode = (typeof QC_ITEM_FLOW_ERROR_CODE)[keyof typeof QC_ITEM_FLOW_ERROR_CODE];

// Lot identity with its Incoming, PO, SJ, and warehouse snapshots (issue items).
export const QCLotReferenceSchema = z.object({
  slug: z.string(),
  lot_code: z.string(),
  supplier_batch: z.string().nullable(),
  version: QCVersionSchema,
  incoming_slug: z.string(),
  incoming_number: z.string(),
  po_slug: z.string(),
  po_number: z.string().nullable(),
  // Null when the goods came without a Surat Jalan number (final-decision BR24).
  delivery_note_number: z.string().nullable(),
  // Additive (final-decision BR67): the stored mark of an internal SJ number of the Incoming (I22). Absent in an older answer.
  delivery_note_number_internal: z.boolean().optional(),
  // Back-merge N8 (a): the item identity of the lot (S4-2b T32, BR29, AC35) replaces main's rm object, because rm reads the
  // frozen raw_materials. item_unit_qty is the lot accepted_qty in the item unit; the goods issue line has its own.
  ...purchaseItemLineFields,
  qc_warehouse: QCWarehouseReferenceSchema,
  // Null for a lot of an old arrival; a new arrival takes the destination of its shipment (shipment-arrival).
  destination_warehouse: QCWarehouseReferenceSchema.nullable(),
  // Additive: the stock kind the lot becomes at the receive.
  destination_kind: QCDestinationKindEnumSchema.optional(),
});
export type QCLotReferenceDTO = z.infer<typeof QCLotReferenceSchema>;

// The replacement of an internal SJ number by the real number and its date (final-decision BR68, BR71): the old and the new values.
export const QCTimelineSjChangeSchema = z.object({
  from: z.string(),
  from_date: StockBusinessDateSchema,
  to: z.string(),
  to_date: StockBusinessDateSchema,
});
export type QCTimelineSjChangeDTO = z.infer<typeof QCTimelineSjChangeSchema>;

// Business event log entry (QCAuditEvent) on aggregate details.
export const QCTimelineEventSchema = z.object({
  slug: z.string(),
  event_type: QCAuditEventTypeEnumSchema,
  lot_slug: z.string().nullable(),
  actor_email: z.string(),
  created_at: zDate,
  // Additive (BR71): present only on the event of an SJ number replacement.
  sj_change: QCTimelineSjChangeSchema.optional(),
});
export type QCTimelineEventDTO = z.infer<typeof QCTimelineEventSchema>;

// ─── Sampling plan of a lot (docs/modules/qc/sampling-standard/api.md → Sampling plan, Plan key) ──
// Wire form of plan_key and sampling_plan_key: SHA-256 as 64 lower-case hexadecimal characters (BR12, AB13).
export const QC_SAMPLING_PLAN_KEY_PATTERN = /^[0-9a-f]{64}$/;
export const QCSamplingPlanKeySchema = z.string().regex(QC_SAMPLING_PLAN_KEY_PATTERN, "Kunci rencana sampling tidak valid");
export type QCSamplingPlanKeyDTO = z.infer<typeof QCSamplingPlanKeySchema>;

// A whole lot quantity below 2^53, so a JSON number holds it exactly.
export const QC_SAMPLING_PLAN_MAX_LOT_QTY = 999_999_999_999;

// The reasons of rows 2 to 5 of the state table, in the order the server checks them (BR7, BR13).
// NO_ACTIVE_STANDARD now means that no version is the default: no version is PUBLISHED (sampling-standard-simplify BR9).
export const QCSamplingPlanReason = ["UNIT_NOT_PCS", "QTY_NOT_WHOLE", "QTY_ABOVE_LIMIT", "NO_ACTIVE_STANDARD"] as const;
export const QCSamplingPlanReasonSchema = z.enum(QCSamplingPlanReason);
export type QCSamplingPlanReasonDTO = z.infer<typeof QCSamplingPlanReasonSchema>;

// The version of a plan. The document code and the revision stay for display; the name names the version.
// Additive (sampling-standard-simplify api.md): name is absent in a decision result stored before that change.
const samplingPlanStandardFields = {
  slug: z.string(),
  version_number: z.number().int().positive(),
  document_code: z.string(),
  revision: z.string(),
  name: z.string().optional(),
};

// The fields of an applicable plan, live (row 6) or stored with a decision (row 1).
const samplingPlanFields = {
  state: z.literal("APPLICABLE"),
  standard: z.object(samplingPlanStandardFields),
  level: QCInspectionLevelEnumSchema,
  // The range of the cell; lot_max null is the open last range.
  lot_min: z.number().int().positive(),
  lot_max: z.number().int().positive().nullable(),
  lot_qty: z.number().int().min(1).max(QC_SAMPLING_PLAN_MAX_LOT_QTY),
  // True before the count: the lot quantity is received_qty ("Sementara", BR8).
  is_provisional: z.boolean(),
  cell_sample_size: z.number().int().positive(),
  cell_ac: z.number().int().nonnegative(),
  sample_size: z.number().int().positive(),
  ac: z.number().int().nonnegative(),
  re: z.number().int().positive(),
  // Null when the plan is not a full inspection (BR10).
  full_inspection: QCFullInspectionReasonEnumSchema.nullable(),
};

// Live plan, row 6: computed on read from the default version, or from a chosen version (BR11, BR12).
export const QCSamplingPlanApplicableSchema = z.object({
  ...samplingPlanFields,
  standard: z.object({
    ...samplingPlanStandardFields,
    // Additive: true when the version is the default now.
    is_default: z.boolean().optional(),
    // Additive (special-test BR5, BR6): true when the version holds the mark "Default Uji Khusus" now.
    is_special_default: z.boolean().optional(),
  }),
  plan_key: QCSamplingPlanKeySchema,
});
export type QCSamplingPlanApplicableDTO = z.infer<typeof QCSamplingPlanApplicableSchema>;

// Live plan, rows 2 to 5. unit is the effective unit text that UNIT_NOT_PCS shows ("" for a lot without a unit).
export const QCSamplingPlanNotApplicableSchema = z.discriminatedUnion("reason", [
  z.object({
    state: z.literal("NOT_APPLICABLE"),
    reason: z.literal("UNIT_NOT_PCS"),
    unit: z.string(),
    plan_key: QCSamplingPlanKeySchema,
  }),
  z.object({
    state: z.literal("NOT_APPLICABLE"),
    reason: QCSamplingPlanReasonSchema.exclude(["UNIT_NOT_PCS"]),
    plan_key: QCSamplingPlanKeySchema,
  }),
]);
export type QCSamplingPlanNotApplicableDTO = z.infer<typeof QCSamplingPlanNotApplicableSchema>;

// Live plan of a lot with HOLD quantity, discriminated on its state (G12).
export const QCSamplingPlanLiveSchema = z.discriminatedUnion("state", [
  QCSamplingPlanApplicableSchema,
  QCSamplingPlanNotApplicableSchema,
]);
export type QCSamplingPlanLiveDTO = z.infer<typeof QCSamplingPlanLiveSchema>;

// Stored plan, row 1: the plan stored with a decision. It never carries plan_key. The two additive fields are null
// or absent on a plan stored before sampling-standard-simplify, so an old decision result still parses at its replay.
export const QCSamplingPlanStoredSchema = z.object({
  ...samplingPlanFields,
  // BR13: the version was the default at the decision. A later move of the default does not change it.
  was_default: z.boolean().nullable().optional(),
  // BR13: the reason for a version other than the default; null when the decision used the default.
  chosen_reason: z.string().nullable().optional(),
  plan_key: z.never().optional(),
});
export type QCSamplingPlanStoredDTO = z.infer<typeof QCSamplingPlanStoredSchema>;

// Lot field: the live plan, or the stored plan of a lot without HOLD quantity.
export const QCSamplingPlanSchema = z.union([QCSamplingPlanLiveSchema, QCSamplingPlanStoredSchema]);
export type QCSamplingPlanDTO = z.infer<typeof QCSamplingPlanSchema>;

// ─── Special test (Uji Khusus) reads (docs/modules/qc/special-test/api.md) ────────
// The purpose of a plan read: VISUAL is the plan of today; SPECIAL builds the special plan key (BR5, api.md → Plan key).
export const QCSamplingPlanPurpose = ["VISUAL", "SPECIAL"] as const;
export const QCSamplingPlanPurposeSchema = z.enum(QCSamplingPlanPurpose, { error: "Tujuan rencana sampling tidak valid" });
export type QCSamplingPlanPurposeDTO = z.infer<typeof QCSamplingPlanPurposeSchema>;

// Why a lot refuses "Uji merusak sampel" now (BR12): no count yet, or the stock is in the destination warehouse. A full-inspection
// plan is a third reason that the card reads from its own plan.
export const QCSpecialTestBlocker = ["NOT_COUNTED", "DESTINATION"] as const;
export const QCSpecialTestBlockerSchema = z.enum(QCSpecialTestBlocker);
export type QCSpecialTestBlockerDTO = z.infer<typeof QCSpecialTestBlockerSchema>;

// One stored special test of a decision (api.md → Stored result and read model). The plan is the stored snapshot of the test
// (BR20); a destructive test names its Goods Issue, a test that is not destructive has null.
export const ResponseQCDecisionSpecialTestSchema = z.object({
  position: z.number().int().min(1).max(3),
  name: z.string(),
  destructive: z.boolean(),
  sampling_plan: QCSamplingPlanStoredSchema,
  // Jumlah cacat of this test: a whole number (BR4).
  defect_qty: z.number().int().nonnegative(),
  recommendation: QCDecisionRecommendationEnumSchema,
  issue: z.object({
    slug: z.string(),
    issue_number: z.string(),
    qty: RMStockBalanceQuantitySchema,
    status: QCIssueStatusEnumSchema,
  }).nullable(),
});
export type ResponseQCDecisionSpecialTestDTO = z.infer<typeof ResponseQCDecisionSpecialTestSchema>;

// ─── Boxes of the Packing List ────────────────────────────────────────────────
// Limits of the box lines of the receive and of the count. The count starts from the lines of the receive (final-decision BR23).
export const QC_COUNT_MAX_BOX_LINES = 20;
export const QC_COUNT_MAX_BOXES_PER_LINE = 100_000;

// "10 box @ 200 Pcs" on the Packing List (final-decision BR22).
export const QCPackingLineSchema = z.strictObject({
  box_content_qty: RMStockQuantitySchema,
  box_count: z
    .number({ error: "Jumlah box wajib diisi" })
    .int("Jumlah box harus bilangan bulat")
    .min(1, "Jumlah box minimal 1")
    .max(QC_COUNT_MAX_BOXES_PER_LINE, "Maksimal 100.000 box per baris"),
});
export type QCPackingLineDTO = z.infer<typeof QCPackingLineSchema>;

// ─── Request items ───────────────────────────────────────────────────────────
// Create/edit send delivery_note_qty; receive sends received_qty and an optional supplier batch.
// Routes pick the item fields of their operation (for example, create picks po_item_slug and delivery_note_qty).
export const QCIncomingItemInputSchema = z.strictObject({
  po_item_slug: StockSlugSchema,
  delivery_note_qty: RMStockQuantitySchema.optional(),
  received_qty: RMStockQuantitySchema.optional(),
  over_receipt_reason: StockReasonSchema.optional(),
  // receive-quantity-difference BR3: the user accepted a total above 110% of the reference of this row's PO item. Every
  // batch row of that PO item carries it. Ignored at or below 110%. Optional, so an old request keeps its hash (S11).
  confirm_over_tolerance: z.boolean().optional(),
  supplier_batch: QCSupplierBatchSchema.optional(),
  // "Tidak ada batch" (final-decision BR56): the row becomes a lot with the internal batch number of the request. Never with supplier_batch.
  supplier_batch_absent: z.literal(true).optional(),
  // Part B (BR14): QC may change the destination of a receive row; without it the arrival destination stays.
  destination_warehouse_slug: StockSlugSchema.optional(),
  // The receive form always sends them. Optional, so a request from before this field keeps its answer (S11).
  packing_lines: z.array(QCPackingLineSchema).min(1, "Minimal 1 baris box").max(QC_COUNT_MAX_BOX_LINES, "Maksimal 20 baris box").optional(),
});
export type QCIncomingItemInputDTO = z.input<typeof QCIncomingItemInputSchema>;

// ─── Request: base for create, edit, cancel, receive, corrections ──
// A count and its correction have their own requests in incoming-count.schema.ts, and a decision in incoming-decision.schema.ts.
// Server sets status, actors, receipts, and lots; the strict object rejects those fields.
// Routes pick and require the fields of one operation, then apply .superRefine(validateQCIncomingRequest).
export const RequestQCIncomingSchema = z.strictObject({
  po_slug: StockSlugSchema.optional(),
  expected_po_version: QCVersionSchema.optional(),
  expected_version: QCVersionSchema.optional(),
  idempotency_key: QCIdempotencyKeySchema,
  delivery_note_number: z.string().trim().min(1, "Nomor SJ wajib diisi").max(100, "Nomor SJ maksimal 100 karakter").optional(),
  delivery_note_date: StockBusinessDateSchema.optional(),
  qc_warehouse_slug: StockSlugSchema.optional(),
  destination_warehouse_slug: StockSlugSchema.optional(),
  // Business date of the physical receipt: sets receipt_date and the stock period.
  received_on: StockBusinessDateSchema.optional(),
  // "Tidak ada nomor SJ" at the receive (final-decision BR63–BR66): the SJ number becomes the internal batch number, and the server
  // sets the SJ date. Never with delivery_note_number or delivery_note_date. Optional, so an older request keeps its hash (S11).
  delivery_note_number_absent: z.literal(true).optional(),
  // One per Incoming, for the rows with supplier_batch_absent and for delivery_note_number_absent (final-decision BR57, BR64). The text rules
  // of a supplier batch apply.
  internal_batch_number: QCSupplierBatchSchema.optional(),
  notes: StockNotesSchema.optional(),
  reason: StockReasonSchema.optional(),
  items: z.array(QCIncomingItemInputSchema).min(1, "Minimal 1 item").max(100, "Maksimal 100 item").optional(),
  correction_kind: QCIncomingCorrectionKindEnumSchema.optional(),
  source_event_slug: StockSlugSchema.optional(),
});
export type RequestQCIncomingDTO = z.input<typeof RequestQCIncomingSchema>;

// ─── Error details: QC_RECEIVE_CONFIRMATION_REQUIRED (receive-quantity-difference BR3, api.md → Errors) ──
// The 422 of a receive above 110% lists each PO item with its reference and the received total. The client reads it with
// safeParse to ask the question again; any other shape is an ordinary refusal.
export const QCReceiveConfirmationDetailsSchema = z.object({
  items: z
    .array(z.object({ po_item_slug: z.string().min(1), reference_qty: z.number().nonnegative(), received_qty: z.number().nonnegative() }))
    .min(1)
    .max(100),
});
export type QCReceiveConfirmationDetailsDTO = z.infer<typeof QCReceiveConfirmationDetailsSchema>;

type QCIncomingRequestRules = {
  items?: ReadonlyArray<{
    po_item_slug: string;
    supplier_batch?: string | undefined;
    supplier_batch_absent?: true | undefined;
    received_qty?: number | undefined;
    packing_lines?: readonly QCPackingLineDTO[] | undefined;
  }> | undefined;
  internal_batch_number?: string | undefined;
  delivery_note_number?: string | undefined;
  delivery_note_date?: string | undefined;
  delivery_note_number_absent?: true | undefined;
  correction_kind?: string | undefined;
  source_event_slug?: string | undefined;
};

// The field messages of the internal batch number (final-decision BR56, BR57, ASSUMPTION 3; ui.md wording). The label is
// "Nomor internal" since the number also serves "Tidak ada nomor SJ" (BR64).
export const QC_BATCH_OR_ABSENT_MESSAGE = "Pilih salah satu: batch supplier atau Tidak ada batch";
export const QC_INTERNAL_BATCH_REQUIRED_MESSAGE = "Nomor internal wajib diisi";
// The batch change: the number needs a marked line (BR61).
export const QC_INTERNAL_BATCH_UNUSED_MESSAGE = "Nomor internal hanya untuk baris Tidak ada batch";
// The receive: the number needs "Tidak ada nomor SJ" or a marked row (BR57, BR64).
export const QC_INTERNAL_BATCH_RECEIVE_UNUSED_MESSAGE = "Nomor internal hanya untuk Tidak ada nomor SJ atau baris Tidak ada batch";
export const QC_BATCH_EQUALS_INTERNAL_MESSAGE = "Batch sama dengan nomor internal";
// "Tidak ada nomor SJ" with an SJ field (AB32): the number is the internal number, and the server sets the date (BR64, BR65).
export const QC_SJ_OR_ABSENT_MESSAGE = "Pilih salah satu: nomor SJ atau Tidak ada nomor SJ";
export const QC_SJ_DATE_WITH_ABSENT_MESSAGE = "Tanggal SJ mengikuti tanggal terima bila Tidak ada nomor SJ";

/** The row kind of the duplicate key: a supplier batch, no batch, or the internal batch number (final-decision BR54, BR56). */
const receiveRowKey = (item: { po_item_slug: string; supplier_batch?: string | undefined; supplier_batch_absent?: true | undefined }): string => {
  if (item.supplier_batch !== undefined) return JSON.stringify([item.po_item_slug, "BATCH", item.supplier_batch]);
  return JSON.stringify([item.po_item_slug, item.supplier_batch_absent ? "INTERNAL" : "NONE", ""]);
};

export const QC_PACKING_TOTAL_MESSAGE = "Jumlah diterima harus sama dengan total isi box";
/** False when readable box lines have another total than the received quantity (final-decision I7). A wrong line has its own field error. */
export const matchesPackingTotal = (item: { received_qty?: number | undefined; packing_lines?: readonly QCPackingLineDTO[] | undefined }): boolean =>
  !item.packing_lines?.every((line) => QCPackingLineSchema.safeParse(line).success) || boxLinesQuantity(item.packing_lines) === item.received_qty;

// Cross-field rules. Zod rejects .pick()/.partial() on a refined object, so the base stays unrefined.
export function validateQCIncomingRequest(value: QCIncomingRequestRules, ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  value.items?.forEach((item, index) => {
    if (item.supplier_batch !== undefined && item.supplier_batch_absent) {
      ctx.addIssue({ code: "custom", path: ["items", index], message: QC_BATCH_OR_ABSENT_MESSAGE });
    }
    const key = receiveRowKey(item);
    if (seen.has(key)) ctx.addIssue({ code: "custom", path: ["items", index], message: "Item PO dan batch supplier tidak boleh duplikat" });
    seen.add(key);
    if (value.internal_batch_number !== undefined && item.supplier_batch === value.internal_batch_number) {
      ctx.addIssue({ code: "custom", path: ["items", index, "supplier_batch"], message: QC_BATCH_EQUALS_INTERNAL_MESSAGE });
    }
    if (!matchesPackingTotal(item)) {
      ctx.addIssue({ code: "custom", path: ["items", index, "packing_lines"], message: QC_PACKING_TOTAL_MESSAGE });
    }
  });

  if (value.delivery_note_number_absent && value.delivery_note_number !== undefined) {
    ctx.addIssue({ code: "custom", path: ["delivery_note_number"], message: QC_SJ_OR_ABSENT_MESSAGE });
  }
  if (value.delivery_note_number_absent && value.delivery_note_date !== undefined) {
    ctx.addIssue({ code: "custom", path: ["delivery_note_date"], message: QC_SJ_DATE_WITH_ABSENT_MESSAGE });
  }

  const hasAbsentRow = value.items?.some((item) => item.supplier_batch_absent) ?? false;
  const needsNumber = hasAbsentRow || value.delivery_note_number_absent === true;
  if (needsNumber && value.internal_batch_number === undefined) {
    ctx.addIssue({ code: "custom", path: ["internal_batch_number"], message: QC_INTERNAL_BATCH_REQUIRED_MESSAGE });
  }
  if (!needsNumber && value.internal_batch_number !== undefined) {
    ctx.addIssue({ code: "custom", path: ["internal_batch_number"], message: QC_INTERNAL_BATCH_RECEIVE_UNUSED_MESSAGE });
  }

  if ((value.correction_kind === undefined) !== (value.source_event_slug === undefined)) {
    ctx.addIssue({ code: "custom", path: ["source_event_slug"], message: "Koreksi wajib menyebut jenis dan event sumber" });
  }
}

// ─── Request: supplier batch change ──────────────────────────────────────────
// PATCH /api/app/qc/incoming/:slug/supplier-batches (final-decision api.md → Supplier batch request, BR41–BR47). It changes
// only the supplier batch of open lots. The objects are strict: a quantity, a box line, an item, or a Surat Jalan field answers 422 (AB16).
export const QC_SUPPLIER_BATCH_MAX_LOTS = 200;

export const QCSupplierBatchLotInputSchema = z.strictObject({
  // A NUL character would reach PostgreSQL as a text parameter and fail there (CODE review be r1 S1-F1).
  lot_slug: refuseNulCharacter(StockSlugSchema),
  // The batch that the dialog showed; null for a lot without a batch. Another stored value answers 409 STALE_VERSION (AB18).
  expected_supplier_batch: refuseNulCharacter(z.string().max(QC_SUPPLIER_BATCH_MAX_LENGTH, SUPPLIER_BATCH_MAX_MESSAGE)).nullable(),
  // Never null: the dialog cannot remove a batch (BR42). A line has exactly this field or supplier_batch_absent (BR61, BR62).
  supplier_batch: QCSupplierBatchSchema.optional(),
  // "Tidak ada batch" on an open lot without a batch: the lot takes the internal batch number of its Incoming (BR61).
  supplier_batch_absent: z.literal(true).optional(),
});
export type QCSupplierBatchLotInputDTO = z.input<typeof QCSupplierBatchLotInputSchema>;

// The SJ number text of the replacement: the text rules of the receive (trimmed, 1 to 100 characters), without NUL (api.md → Goods
// without an SJ number).
const QCSupplierBatchSjNumberSchema = refuseNulCharacter(
  z.string().trim().min(1, "Nomor SJ wajib diisi").max(100, "Nomor SJ maksimal 100 karakter"),
);

// "Ubah Terima Fisik": the real SJ number and date replace the internal SJ number (BR68, BR69). Strict and unrefined, because the
// web form extends it. The service compares expected_delivery_note_number with the stored number under the Incoming lock (AB35).
export const QCSupplierBatchSjInputSchema = z.strictObject({
  expected_delivery_note_number: QCSupplierBatchSjNumberSchema,
  delivery_note_number: QCSupplierBatchSjNumberSchema,
  delivery_note_date: StockBusinessDateSchema,
});
export type QCSupplierBatchSjInputDTO = z.input<typeof QCSupplierBatchSjInputSchema>;

// The line object stays strict and unrefined, because the web form extends it; the array checks the line rule.
// The request has sj, lots, or both (validateQCSupplierBatchRequest); all changes save together (AC101).
export const RequestQCIncomingSupplierBatchSchema = z.strictObject({
  idempotency_key: QCIdempotencyKeySchema,
  // The first internal batch number of the Incoming, or its stored one (api.md → Supplier batch request, BR57).
  internal_batch_number: QCSupplierBatchSchema.optional(),
  // Additive (BR68): the replacement of the internal SJ number.
  sj: QCSupplierBatchSjInputSchema.optional(),
  // Optional since BR68: an SJ-only request has no lots. When present, its rules stay.
  lots: z
    .array(QCSupplierBatchLotInputSchema)
    .min(1, "Minimal 1 lot")
    .max(QC_SUPPLIER_BATCH_MAX_LOTS, "Maksimal 200 lot")
    .superRefine((lots, ctx) => {
      const seen = new Set<string>();
      lots.forEach((line, index) => {
        if ((line.supplier_batch === undefined) === (line.supplier_batch_absent === undefined)) {
          ctx.addIssue({ code: "custom", path: [index], message: QC_BATCH_OR_ABSENT_MESSAGE });
        }
        if (seen.has(line.lot_slug)) ctx.addIssue({ code: "custom", path: [index, "lot_slug"], message: "Lot tidak boleh duplikat" });
        seen.add(line.lot_slug);
      });
    })
    .optional(),
});
export type RequestQCIncomingSupplierBatchDTO = z.input<typeof RequestQCIncomingSupplierBatchSchema>;

// A batch change request with neither sj nor lots (api.md → Goods without an SJ number).
export const QC_SUPPLIER_BATCH_CHANGE_EMPTY_MESSAGE = "Tidak ada perubahan untuk disimpan";

/**
 * Cross-field rules of the batch change: the request has sj, lots, or both, and the number needs a marked line. Zod rejects .omit()
 * on a refined object, and the web form omits the key, so the route applies .superRefine(validateQCSupplierBatchRequest). A marked
 * line without a number is a server check, because the Incoming may have a stored number (api.md → Supplier batch request).
 */
export function validateQCSupplierBatchRequest(
  value: {
    internal_batch_number?: string | undefined;
    sj?: unknown;
    lots?: ReadonlyArray<{ supplier_batch_absent?: true | undefined }> | undefined;
  },
  ctx: z.RefinementCtx,
): void {
  if (value.sj === undefined && value.lots === undefined) {
    ctx.addIssue({ code: "custom", path: [], message: QC_SUPPLIER_BATCH_CHANGE_EMPTY_MESSAGE });
  }
  if (value.internal_batch_number !== undefined && !(value.lots ?? []).some((line) => line.supplier_batch_absent)) {
    ctx.addIssue({ code: "custom", path: ["internal_batch_number"], message: QC_INTERNAL_BATCH_UNUSED_MESSAGE });
  }
}

// ─── Arrival document limits ─────────────────────────────────────────────────
// The multipart create of POST /qc/incoming is withdrawn. The shipment save of Purchase Tracking
// carries the Surat Jalan files and uses these limits: `sj_files` (0–5 files) and `packing_list_files` (0–5 files)
// together hold 1–5 files, at most QC_ARRIVAL_MAX_FILES files and QC_ARRIVAL_MAX_TOTAL_BYTES bytes.
// Each file keeps the QC_ATTACHMENT_MAX_BYTES limit. The route and the service enforce the counts and sizes.
export const QC_ARRIVAL_MAX_FILES = 5;
export const QC_ARRIVAL_MAX_PACKING_LIST_FILES = QC_ARRIVAL_MAX_FILES;
export const QC_ARRIVAL_MAX_TOTAL_BYTES = 100 * 1024 * 1024;

// Multipart part names of the receive command (arrival-document api.md): part `payload` holds the JSON text, and `sj_files` and
// `packing_list_files` hold the new files. The limits above apply to both together. The route and the service enforce the counts.
export const QC_INCOMING_RECEIVE_PAYLOAD_FIELD = "payload";
export const QC_INCOMING_RECEIVE_SJ_FILES_FIELD = "sj_files";
export const QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD = "packing_list_files";

// ─── Response ────────────────────────────────────────────────────────────────
// The stored lines of a count from boxes, with the values that count-calculation.ts derives from them (lot-inspection BR13).
const QCCountBoxFindingResponseSchema = z.object({
  position: z.number().int().positive(),
  box_count: z.number().int().positive(),
  // Contents of each box, or the net weight of the weighed box.
  content_qty: RMStockBalanceQuantitySchema,
  // T of a weighed box (BR17); null for a typed finding.
  tolerance_qty: z.number().positive().nullable(),
  is_remainder_box: z.boolean(),
  effect_qty: QCSignedQuantitySchema,
  is_strong_shortage: z.boolean(),
});

export const ResponseQCCountBoxLineSchema = z.object({
  position: z.number().int().positive(),
  box_content_qty: RMStockBalanceQuantitySchema,
  box_count: z.number().int().nonnegative(),
  // Contents of the box sisa; null without one.
  remainder_qty: RMStockBalanceQuantitySchema.nullable(),
  normal_box_count: z.number().int().nonnegative(),
  average_weight_qty: RMStockBalanceQuantitySchema.nullable(),
  is_average_below: z.boolean(),
  findings: z.array(QCCountBoxFindingResponseSchema),
});
export type ResponseQCCountBoxLineDTO = z.infer<typeof ResponseQCCountBoxLineSchema>;

// ─── Berita Acara texts of a HOLD (docs/modules/qc/form-templates/api.md → Response fields) ──
export const QC_HOLD_ACTION_FIELDS = ["root_cause", "corrective_action", "preventive_action", "conclusion"] as const;
export const QCHoldActionFieldSchema = z.enum(QC_HOLD_ACTION_FIELDS);
export type QCHoldActionFieldDTO = z.infer<typeof QCHoldActionFieldSchema>;

// The current texts of a HOLD (BR1). A HOLD whose texts were all cleared has four nulls.
export const ResponseQCHoldActionSchema = z.object({
  root_cause: z.string().nullable(),
  corrective_action: z.string().nullable(),
  preventive_action: z.string().nullable(),
  conclusion: z.string().nullable(),
});
export type ResponseQCHoldActionDTO = z.infer<typeof ResponseQCHoldActionSchema>;

// One change of the texts of one HOLD (BR10): the old and the new value of each text that changed.
export const ResponseQCHoldActionChangeSchema = z.object({
  slug: z.string(),
  ba_number: z.string(),
  changes: z.array(z.object({ field: QCHoldActionFieldSchema, from: z.string().nullable(), to: z.string().nullable() })).min(1),
  changed_by: z.string(),
  changed_at: zDate,
});
export type ResponseQCHoldActionChangeDTO = z.infer<typeof ResponseQCHoldActionChangeSchema>;

// The order of "Sortir 100%" or "Hitung 100%" on a HOLD (docs/modules/qc/full-inspection/api.md → Response fields).
export const ResponseQCFullInspectionSchema = z.object({
  // True when QC chose it in the check; false for a move by Kepala QC.
  at_check: z.boolean(),
  // The reason of a move. The reason of a check is its deviation_reason.
  reason: z.string().nullable(),
  created_by: z.string(),
  created_at: zDate,
});
export type ResponseQCFullInspectionDTO = z.infer<typeof ResponseQCFullInspectionSchema>;

const QCIncomingCountResponseSchema = z.object({
  slug: z.string(),
  matches_delivery_note: z.boolean(),
  expected_qty: RMStockBalanceQuantitySchema,
  previous_qty: RMStockBalanceQuantitySchema,
  actual_qty: RMStockBalanceQuantitySchema,
  delta_qty: QCSignedQuantitySchema,
  reason: z.string().nullable(),
  occurred_on: StockBusinessDateSchema,
  created_by: z.string(),
  created_at: zDate,
  reversed: z.boolean(),
  // A count from before the count by boxes has no lines, null numbers, and its stored reason as the note (lot-inspection BR43).
  opened_box_count: z.number().int().nonnegative().nullable(),
  minimum_opened_box_count: z.number().int().nonnegative().nullable(),
  opened_box_reason: z.string().nullable(),
  over_receipt_reason: z.string().nullable(),
  note: z.string().nullable(),
  box_lines: z.array(ResponseQCCountBoxLineSchema),
  // final-decision BR4, BR7: the outcome of the quantity check. HOLD only: the Berita Acara and its signed files.
  outcome: QCCountOutcomeEnumSchema,
  ba_number: z.string().nullable(),
  ba_files: z.array(ResponseQCAttachmentSchema),
  // Additive (form-templates BR1): null for a HOLD that was never edited and for another outcome. Absent in a result stored before it.
  hold_action: ResponseQCHoldActionSchema.nullable().optional(),
  // Additive (full-inspection BR2, BR8): the order of a HOLD, or null; full_count is true for a full count. Absent in an older answer.
  full_inspection: ResponseQCFullInspectionSchema.nullable().optional(),
  full_count: z.boolean().optional(),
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
  // Additive: the plan stored with this decision; absent when no plan applied (BR12, BR13).
  sampling_plan: QCSamplingPlanStoredSchema.optional(),
  // A decision from before lot-inspection is DECIDED, with null or empty values in the rest.
  result: QCDecisionResultEnumSchema,
  defects: z.array(ResponseQCDecisionDefectSchema),
  // Jumlah cacat of the cacat sampel; null when the decision uses the sample of another one (BR44).
  sample_defect_qty: RMStockBalanceQuantitySchema.nullable(),
  recommendation: QCDecisionRecommendationEnumSchema.nullable(),
  deviation_reason: z.string().nullable(),
  // The decision with the cacat sampel of a later decision.
  sample_decision_slug: z.string().nullable(),
  // HOLD only: the Berita Acara, the quantity that it names, and its signed files (BR51, BR52).
  ba_number: z.string().nullable(),
  held_qty: RMStockBalanceQuantitySchema.nullable(),
  ba_files: z.array(ResponseQCAttachmentSchema),
  // Goods Issues of "Permintaan Sampel" (BR55).
  samples: z.array(z.object({
    issue_slug: z.string(),
    issue_number: z.string(),
    purpose: QCIssuePurposeEnumSchema,
    recipient_name: z.string(),
    purpose_detail: z.string().nullable(),
    qty: RMStockBalanceQuantitySchema,
    reversed: z.boolean(),
  })),
  // Additive (special-test BR2): the special tests of this decision, by position. Absent in a result stored before the change.
  special_tests: z.array(ResponseQCDecisionSpecialTestSchema).optional(),
  // Additive (form-templates BR1): null for a HOLD that was never edited and for another result. Absent in a result stored before it.
  hold_action: ResponseQCHoldActionSchema.nullable().optional(),
  // Additive (full-inspection BR2, BR6, BR16): the order of a HOLD, the checked quantity of a sort result, and the reason of a new
  // check after a HOLD. Each is null when it does not apply, and absent in an older answer.
  full_inspection: ResponseQCFullInspectionSchema.nullable().optional(),
  checked_qty: RMStockBalanceQuantitySchema.nullable().optional(),
  recheck_reason: z.string().nullable().optional(),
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

// One supplier batch change of a lot (final-decision BR45). from is null for the first batch of a lot.
export const ResponseQCLotBatchChangeSchema = z.object({
  slug: z.string(),
  from: z.string().nullable(),
  to: z.string(),
  // Additive (BR60, BR62): true when from or to is the internal batch number of the Incoming. Absent in an answer stored before them.
  from_internal: z.boolean().optional(),
  to_internal: z.boolean().optional(),
  changed_by: z.string(),
  changed_at: zDate,
});
export type ResponseQCLotBatchChangeDTO = z.infer<typeof ResponseQCLotBatchChangeSchema>;

// ─── Inspection form "Pemeriksaan Barang Datang" (form-templates flow.md → Results of the inspection form) ──
// The server computes the values, and the print only formats them (FA10). The words of the paper form are in the print.

// Jumlah: the count against the received quantity (BR15).
export const QCInspectionQuantityResult = ["MATCH", "SHORT", "OVER"] as const;
export const QCInspectionQuantityResultSchema = z.enum(QCInspectionQuantityResult);
export type QCInspectionQuantityResultDTO = z.infer<typeof QCInspectionQuantityResultSchema>;

// Status (BR19): the first condition that applies.
export const QCInspectionStatus = ["ISSUE", "PARTIAL_RELEASE", "RELEASE", "HOLD", "WAITING_FINAL_DECISION", "INCOMPLETE"] as const;
export const QCInspectionStatusSchema = z.enum(QCInspectionStatus);
export type QCInspectionStatusDTO = z.infer<typeof QCInspectionStatusSchema>;

// A test with its stored plan (BR16): PASSED is below Re, ABOVE_LIMIT is at or above Re.
const InspectionPlannedTestSchema = z.object({
  result: z.enum(["PASSED", "ABOVE_LIMIT"]),
  defect_qty: RMStockBalanceQuantitySchema,
  sample_size: z.number().int().positive(),
  ac: z.number().int().nonnegative(),
  re: z.number().int().positive(),
});

export const ResponseQCInspectionFormSchema = z.object({
  // Null: no active count result ("Belum diperiksa"). is_hold: the count is on HOLD.
  quantity: z.object({ result: QCInspectionQuantityResultSchema, difference_qty: RMStockBalanceQuantitySchema, is_hold: z.boolean() }).nullable(),
  // Null: no active quality check. CHECKED has no plan (BR17); its defect_qty is null for a lot from before the stored sample.
  visual_test: z.discriminatedUnion("result", [
    InspectionPlannedTestSchema,
    z.object({ result: z.literal("CHECKED"), defect_qty: RMStockBalanceQuantitySchema.nullable() }),
  ]).nullable(),
  // Null: no active quality check. Empty: the check has no special test (BR18).
  special_tests: z.array(InspectionPlannedTestSchema.extend({ name: z.string() })).nullable(),
  status: QCInspectionStatusSchema,
  // Sums of the final decisions of a decided lot; null for every other lot (BR20). The print shows them for PARTIAL_RELEASE and ISSUE.
  good_qty: RMStockBalanceQuantitySchema.nullable(),
  issue_qty: RMStockBalanceQuantitySchema.nullable(),
  inspected_on: StockBusinessDateSchema,
  box_count: z.number().int().nonnegative().nullable(),
  opened_box_count: z.number().int().nonnegative().nullable(),
  // Catatan (BR22), each list in its print order.
  ba_numbers: z.array(z.string()),
  release_reasons: z.array(z.string()),
  notes: z.array(z.string()),
});
export type ResponseQCInspectionFormDTO = z.infer<typeof ResponseQCInspectionFormSchema>;

// QC custody of one lot: good + hold + reject + permanent issue + outstanding loan + handed over = accepted.
const QCIncomingLotResponseSchema = z.object({
  slug: z.string(),
  lot_code: z.string(),
  version: QCVersionSchema,
  supplier_batch: z.string().nullable(),
  // Additive (BR60): true when supplier_batch is the internal batch number of the Incoming ("Tanpa batch supplier").
  supplier_batch_internal: z.boolean().optional(),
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
  counts: z.array(QCIncomingCountResponseSchema),
  decisions: z.array(QCIncomingDecisionResponseSchema),
  corrections: z.array(QCIncomingCorrectionResponseSchema),
  // Additive (part B): the destination of a DIRECT lot; null or absent for an old row.
  destination_warehouse: QCDestinationWarehouseReferenceSchema.nullable().optional(),
  // Additive: the live plan of a lot with HOLD, else the stored plan of its latest decision that is not corrected.
  // Absent when no plan exists. The list response omits it (api.md → state table).
  sampling_plan: QCSamplingPlanSchema.optional(),
  // lot-inspection BR24: the PO remainder that a surplus of this lot can use without a typed reason.
  surplus_remainder_qty: RMStockBalanceQuantitySchema,
  // lot-inspection BR50, lot-release BR6: null before a decision gives a status.
  quality_status: QCLotQualityStatusEnumSchema.nullable(),
  // lot-release BR1, BR5: where the stock of the lot is.
  stock_place: QCLotStockPlaceEnumSchema,
  // lot-release BR12: Dapat diserahkan and Sudah diserahkan.
  available_qty: RMStockBalanceQuantitySchema,
  handed_over_qty: RMStockBalanceQuantitySchema,
  // lot-release BR11: all physical boxes of the last count; null when that count has no boxes.
  total_box_count: z.number().int().nonnegative().nullable(),
  // Additive: the boxes of the Packing List (final-decision BR22). Empty or absent for a lot that was received before them.
  packing_lines: z.array(QCPackingLineSchema).optional(),
  // Additive (final-decision BR45): the 20 newest batch changes of the lot, oldest first. Absent in an answer stored before them.
  batch_changes: z.array(ResponseQCLotBatchChangeSchema).optional(),
  // Additive (special-test BR5, BR6): the plan of the Default Uji Khusus for a decidable lot with a plan, or null when no version
  // holds the mark. Absent on a lot without a plan and in an answer stored before the change.
  special_plan: QCSamplingPlanApplicableSchema.nullable().optional(),
  // Additive (special-test BR12): why "Uji merusak sampel" is refused now; empty when nothing blocks it.
  special_test_blockers: z.array(QCSpecialTestBlockerSchema).optional(),
  // Additive (special-test BR22): the units of the posted special-test Goods Issues of the lot.
  special_sample_qty: RMStockBalanceQuantitySchema.optional(),
  // Additive (special-test-required api.md): the flag "Wajib uji khusus" of the lot item. Absent in an answer stored before it.
  special_test_required: z.boolean().optional(),
  // Additive, detail read only (form-templates BR10): the 20 newest changes of the Berita Acara texts of the lot, oldest first.
  hold_action_changes: z.array(ResponseQCHoldActionChangeSchema).optional(),
  // Additive, detail read only (form-templates BR12, BR13): null when the lot has no inspection form.
  inspection_form: ResponseQCInspectionFormSchema.nullable().optional(),
});

const QCIncomingItemResponseSchema = z.object({
  slug: z.string(),
  po_item_slug: z.string(),
  // Back-merge R1: the item identity (S4-2b, BR29, AC35); item_unit_qty is accepted_qty in the item unit.
  ...purchaseItemLineFields,
  delivery_note_qty: RMStockBalanceQuantitySchema,
  allocated_qty: RMStockBalanceQuantitySchema,
  received_qty: RMStockBalanceQuantitySchema,
  accepted_qty: RMStockBalanceQuantitySchema,
  // accepted − SJ; negative is a shortage that stays open on the PO.
  difference_qty: QCSignedQuantitySchema,
  lots: z.array(QCIncomingLotResponseSchema),
  // Additive (part B): the destination of a DIRECT item; null or absent for an old row.
  destination_warehouse: QCDestinationWarehouseReferenceSchema.nullable().optional(),
  // Additive: the PO item quantities of the one coverage source (receipt flow BR15).
  po_coverage: PurchaseItemQuantitiesSchema.optional(),
});

// Condition balances, Goods Issue, and supplier coverage stay separate (contract §7).
const QCIncomingSummarySchema = z.object({
  delivery_note_qty: RMStockBalanceQuantitySchema,
  received_qty: RMStockBalanceQuantitySchema,
  accepted_qty: RMStockBalanceQuantitySchema,
  count_adjustment_qty: QCSignedQuantitySchema,
  good_qty: RMStockBalanceQuantitySchema,
  hold_qty: RMStockBalanceQuantitySchema,
  reject_qty: RMStockBalanceQuantitySchema,
  allocated_good_qty: RMStockBalanceQuantitySchema,
  permanent_issue_qty: RMStockBalanceQuantitySchema,
  outstanding_loan_qty: RMStockBalanceQuantitySchema,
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
  delivery_note_number: z.string().nullable(),
  delivery_note_date: StockBusinessDateSchema.nullable(),
  // Additive (final-decision BR67): true when delivery_note_number is the internal number of "Tidak ada nomor SJ" (I22). Absent in an older answer.
  delivery_note_number_internal: z.boolean().optional(),
  received_on: StockBusinessDateSchema.nullable(),
  // Additive (final-decision BR57): the internal batch number of the Incoming; null before one is set, absent in an older answer.
  internal_batch_number: z.string().nullable().optional(),
  qc_warehouse: QCWarehouseReferenceSchema,
  // Null for an incoming created by an old arrival; a new arrival takes the destination of its shipment.
  destination_warehouse: QCWarehouseReferenceSchema.nullable(),
  // Additive: the arrival shipment; null for an incoming created before the release.
  // Additive (single form): eta_date and overdue_days for the "Dalam Perjalanan" list; overdue_days is null after the receive.
  shipment: z
    .object({
      slug: z.string(),
      reference: z.string().nullable(),
      po_slug: z.string(),
      eta_date: zDate.nullable().optional(),
      overdue_days: z.number().int().positive().nullable().optional(),
    })
    .nullable()
    .optional(),
  // Additive: LEGACY posts the receipt at physical receipt, COUNT at the count (receipt flow BR12), DIRECT GOOD on the destination (part B).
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
export const QC_INCOMING_SORT_KEYS = ["created_at", "delivery_note_date", "incoming_number"] as const;

export const QueryQCIncomingSchema = withListWindow(z.object({
  // Prefix search on the Incoming number or SJ number.
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  status: QCIncomingStatusEnumSchema.optional(),
  po_slug: StockSlugSchema.optional(),
  qc_warehouse_slug: StockSlugSchema.optional(),
  destination_warehouse_slug: StockSlugSchema.optional(),
  date_from: StockBusinessDateSchema.optional(),
  date_to: StockBusinessDateSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zListTake,
  sortBy: z.enum(QC_INCOMING_SORT_KEYS).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
}));
export type QueryQCIncomingDTO = z.infer<typeof QueryQCIncomingSchema>;

// ─── Response: list row (qc/incoming-item api.md, BR5, N5) ───────────────────
// Additive: the ordered Incoming item slug and display name pairs. Optional for older servers.
// A name may be empty when the PO snapshot and the item name are both empty. Never full items or lots.
export const ResponseQCIncomingListRowSchema = ResponseQCIncomingSchema.extend({
  item_previews: z.array(z.object({ slug: z.string(), name: z.string() })).optional(),
});
export type ResponseQCIncomingListRowDTO = z.infer<typeof ResponseQCIncomingListRowSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ────────────────
// The list endpoint returns PaginatedResponse<ResponseQCIncomingListRowDTO, QueryQCIncomingDTO>.
export const ResponseQCIncomingListSchema = zPaginated(ResponseQCIncomingListRowSchema, QueryQCIncomingSchema);
export type ResponseQCIncomingListDTO = z.infer<typeof ResponseQCIncomingListSchema>;

// Hono decodes the path, so an encoded NUL reaches the schema; refuse it here instead of a 500 at the read (BR1-S1-01).
export const ParamQCIncomingSchema = z.object({
  slug: refuseNulCharacter(StockSlugSchema),
});
export type ParamQCIncomingDTO = z.infer<typeof ParamQCIncomingSchema>;

// ─── Internal batch number suggestion (final-decision api.md → Suggestion read, BR58) ──
// GET /api/app/qc/incoming/:slug/internal-batch-suggestion?received_on=: reads, reserves nothing. Before the receipt the service
// needs received_on; after it, the stored received_on of the Incoming gives the month.
export const QCInternalBatchSuggestionQuerySchema = z.object({
  received_on: StockBusinessDateSchema.optional(),
});
export type QCInternalBatchSuggestionQueryDTO = z.infer<typeof QCInternalBatchSuggestionQuerySchema>;

// number is null when the next number would pass 100 characters; stored is true when the Incoming already has its number.
export const ResponseQCInternalBatchSuggestionSchema = z.object({
  number: z.string().nullable(),
  stored: z.boolean(),
});
export type ResponseQCInternalBatchSuggestionDTO = z.infer<typeof ResponseQCInternalBatchSuggestionSchema>;

// ─── Sampling plans of a chosen version (sampling-standard-simplify api.md, BR12) ──
// GET /api/app/qc/incoming/:slug/sampling-plans?standard=<slug>: the live plan of each decidable lot from one
// PUBLISHED version. It needs qc:incoming:sampling-choose.
export const QueryQCIncomingSamplingPlansSchema = z.object({
  standard: StockSlugSchema,
  // Additive (special-test BR5): absent is VISUAL, the plan of today.
  purpose: QCSamplingPlanPurposeSchema.optional(),
});
export type QueryQCIncomingSamplingPlansDTO = z.infer<typeof QueryQCIncomingSamplingPlansSchema>;

export const ResponseQCIncomingSamplingPlansSchema = z.object({
  standard: z.object({
    slug: z.string(),
    version_number: z.number().int().positive(),
    name: z.string(),
    is_default: z.boolean(),
    // Additive (special-test BR6): the version holds the mark "Default Uji Khusus" now.
    is_special_default: z.boolean().optional(),
  }),
  // One row per decidable lot. A plan of the chosen version is always live (row 2 to 6), never stored.
  lots: z.array(z.object({
    lot_slug: z.string(),
    sampling_plan: QCSamplingPlanLiveSchema,
  })),
});
export type ResponseQCIncomingSamplingPlansDTO = z.infer<typeof ResponseQCIncomingSamplingPlansSchema>;
