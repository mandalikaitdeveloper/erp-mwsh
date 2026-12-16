import { z } from "zod";
import { zDate, zQueryNumber, withListWindow, zListTake } from "../../lib/boundary.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import {
  PurchaseOrderCategory,
  PurchaseOrderStatus,
  QCAuditEventTypeEnumSchema,
  QCDecisionRecommendationEnumSchema,
  QCDecisionResultEnumSchema,
  QCDestinationKindEnumSchema,
  QCFullInspectionReasonEnumSchema,
  QCIncomingCorrectionKindEnumSchema,
  QCIncomingCoverageRuleEnumSchema,
  QCIncomingStatusEnumSchema,
  QCInspectionLevelEnumSchema,
  QCIssuePurposeEnumSchema,
  QCLotQualityStatusEnumSchema,
  QCLotStockPlaceEnumSchema,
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

export const QCRawMaterialReferenceSchema = z.object({
  slug: z.string(),
  code: z.string().nullable(),
  name: z.string(),
  uom: z.string().nullable(),
});
export type QCRawMaterialReferenceDTO = z.infer<typeof QCRawMaterialReferenceSchema>;

// Paired FG of a Kertas Tester RM (received to an FG warehouse).
export const QCFinishedGoodReferenceSchema = z.object({ code: z.string(), name: z.string() });
export type QCFinishedGoodReferenceDTO = z.infer<typeof QCFinishedGoodReferenceSchema>;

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
  sj_number: z.string(),
  rm: QCRawMaterialReferenceSchema,
  qc_warehouse: QCWarehouseReferenceSchema,
  // Null for a lot of an old arrival; a new arrival takes the destination of its shipment (shipment-arrival).
  destination_warehouse: QCWarehouseReferenceSchema.nullable(),
  // Additive: the stock kind the lot becomes at the receive, and the paired FG of an FG lot.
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

// ─── Request items ───────────────────────────────────────────────────────────
// Create/edit send sj_qty; receive sends received_qty and an optional supplier batch.
// Routes pick the item fields of their operation (for example, create picks po_item_slug and sj_qty).
export const QCIncomingItemInputSchema = z.strictObject({
  po_item_slug: StockSlugSchema,
  sj_qty: RMStockQuantitySchema.optional(),
  received_qty: RMStockQuantitySchema.optional(),
  over_receipt_reason: StockReasonSchema.optional(),
  supplier_batch: z.string().trim().min(1, "Batch supplier wajib diisi").max(100, "Batch supplier maksimal 100 karakter").optional(),
  // Part B (BR14): QC may change the destination of a receive row; without it the arrival destination stays.
  destination_warehouse_slug: StockSlugSchema.optional(),
});
export type QCIncomingItemInputDTO = z.input<typeof QCIncomingItemInputSchema>;

// matches_sj true records actual = SJ; false needs actual_qty (zero allowed).
// The service checks the reason of a mismatch (issue path count_items.<n>.reason).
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
  // Additive (BR12): plan_key of the plan the operator saw. Without it the server skips the plan check of the lot.
  sampling_plan_key: QCSamplingPlanKeySchema.optional(),
  // Additive (sampling-standard-simplify BR12, BR13): a PUBLISHED version other than the default for a lot with a
  // plan, and its reason. Absent: the lot uses the default. The route also needs qc:incoming:sampling-choose.
  sampling_standard_slug: StockSlugSchema.optional(),
  sampling_reason: refuseNulCharacter(StockReasonSchema).optional(),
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
  decision_items?: ReadonlyArray<{
    lot_slug: string;
    good_qty: number;
    reject_qty: number;
    reason?: string | undefined;
    sampling_plan_key?: string | undefined;
    sampling_standard_slug?: string | undefined;
    sampling_reason?: string | undefined;
  }> | undefined;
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
  });

  decisionItems?.forEach((item, index) => {
    if (item.good_qty + item.reject_qty <= 0) {
      ctx.addIssue({ code: "custom", path: ["decision_items", index], message: "Jumlah GOOD dan REJECT harus lebih dari 0" });
    }
    if (item.reject_qty > 0 && item.reason === undefined) {
      ctx.addIssue({ code: "custom", path: ["decision_items", index, "reason"], message: "Alasan reject wajib diisi" });
    }
    // sampling-standard-simplify BR13: a chosen version needs its reason, and a reason needs a chosen version.
    if (item.sampling_standard_slug !== undefined && item.sampling_reason === undefined) {
      ctx.addIssue({ code: "custom", path: ["decision_items", index, "sampling_reason"], message: "Alasan wajib diisi" });
    }
    if (item.sampling_standard_slug === undefined && item.sampling_reason !== undefined) {
      ctx.addIssue({ code: "custom", path: ["decision_items", index, "sampling_reason"], message: "Alasan hanya untuk standar sampling selain default" });
    }
    // BR14: a chosen version binds the submit to the plan that the dialog showed, so its key is required. An item
    // without a chosen version keeps the key optional (H06: a retry of an old client).
    if (item.sampling_standard_slug !== undefined && item.sampling_plan_key === undefined) {
      ctx.addIssue({ code: "custom", path: ["decision_items", index, "sampling_plan_key"], message: "Rencana sampling wajib dikirim bersama standar pilihan" });
    }
  });

  if ((value.correction_kind === undefined) !== (value.source_event_slug === undefined)) {
    ctx.addIssue({ code: "custom", path: ["source_event_slug"], message: "Koreksi wajib menyebut jenis dan event sumber" });
  }

  // BR12: a replacement count belongs to a COUNT correction and holds exactly one lot.
  if (value.correction_kind !== undefined && countItems !== undefined
    && (value.correction_kind !== "COUNT" || countItems.length !== 1)) {
    ctx.addIssue({ code: "custom", path: ["count_items"], message: "Hitung pengganti hanya untuk koreksi hitung, tepat satu lot" });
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

// Multipart part names of the receive command (arrival-document api.md): part `payload` holds the JSON text and
// `sj_files` holds up to QC_INCOMING_RECEIVE_MAX_SJ_FILES Surat Jalan files. The route and the service enforce the counts.
export const QC_INCOMING_RECEIVE_PAYLOAD_FIELD = "payload";
export const QC_INCOMING_RECEIVE_SJ_FILES_FIELD = "sj_files";
export const QC_INCOMING_RECEIVE_MAX_SJ_FILES = QC_ARRIVAL_MAX_FILES;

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
  // Additive (lot-inspection api.md → Response changes). A count from before that release has no lines, null numbers,
  // and its stored reason as the note (BR43).
  opened_box_count: z.number().int().nonnegative().nullable().optional(),
  minimum_opened_box_count: z.number().int().nonnegative().nullable().optional(),
  opened_box_reason: z.string().nullable().optional(),
  over_receipt_reason: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  box_lines: z.array(ResponseQCCountBoxLineSchema).optional(),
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
  // Additive (lot-inspection api.md → Response changes). A decision from before that release is DECIDED without the rest.
  result: QCDecisionResultEnumSchema.optional(),
  defects: z.array(ResponseQCDecisionDefectSchema).optional(),
  // Jumlah cacat of the cacat sampel; null when the decision uses the sample of another one (BR44).
  sample_defect_qty: RMStockBalanceQuantitySchema.nullable().optional(),
  recommendation: QCDecisionRecommendationEnumSchema.nullable().optional(),
  deviation_reason: z.string().nullable().optional(),
  // The decision with the cacat sampel of a later decision.
  sample_decision_slug: z.string().nullable().optional(),
  // HOLD only: the Berita Acara, the quantity that it names, and its signed files (BR51, BR52).
  ba_number: z.string().nullable().optional(),
  held_qty: RMStockBalanceQuantitySchema.nullable().optional(),
  ba_files: z.array(ResponseQCAttachmentSchema).optional(),
  // Goods Issues of "Permintaan Sampel" (BR55).
  samples: z.array(z.object({
    issue_slug: z.string(),
    issue_number: z.string(),
    purpose: QCIssuePurposeEnumSchema,
    recipient_name: z.string(),
    purpose_detail: z.string().nullable(),
    qty: RMStockBalanceQuantitySchema,
    reversed: z.boolean(),
  })).optional(),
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
  counts: z.array(QCIncomingCountResponseSchema),
  decisions: z.array(QCIncomingDecisionResponseSchema),
  corrections: z.array(QCIncomingCorrectionResponseSchema),
  // Additive: the paired FG of the lot RM when the incoming goes to an FG warehouse.
  fg: QCFinishedGoodReferenceSchema.nullable().optional(),
  // Additive (part B): the destination of a DIRECT lot; null or absent for an old row.
  destination_warehouse: QCDestinationWarehouseReferenceSchema.nullable().optional(),
  // Additive: the live plan of a lot with HOLD, else the stored plan of its latest decision that is not corrected.
  // Absent when no plan exists. The list response omits it (api.md → state table).
  sampling_plan: QCSamplingPlanSchema.optional(),
  // Additive (lot-inspection BR24): the PO remainder that a surplus of this lot can use without a typed reason.
  surplus_remainder_qty: RMStockBalanceQuantitySchema.optional(),
  // Additive (lot-inspection BR50, lot-release BR6): null before a decision gives a status.
  quality_status: QCLotQualityStatusEnumSchema.nullable().optional(),
  // Additive (lot-release BR1, BR5): where the stock of the lot is.
  stock_place: QCLotStockPlaceEnumSchema.optional(),
  // Additive (lot-release BR12): Dapat diserahkan and Sudah diserahkan.
  available_qty: RMStockBalanceQuantitySchema.optional(),
  handed_over_qty: RMStockBalanceQuantitySchema.optional(),
  // Additive (lot-release BR11): all physical boxes of the last count; null when that count has no boxes.
  total_box_count: z.number().int().nonnegative().nullable().optional(),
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
  // Additive (part B): the destination of a DIRECT item; null or absent for an old row.
  destination_warehouse: QCDestinationWarehouseReferenceSchema.nullable().optional(),
  // Additive: the PO item quantities of the one coverage source (receipt flow BR15).
  po_coverage: PurchaseItemQuantitiesSchema.optional(),
  // Additive (part B, BR13): the active paired FG of the item RM; null without a pair.
  paired_fg: z.object({ slug: z.string(), name: z.string() }).nullable().optional(),
});

// Condition balances, Goods Issue, and supplier coverage stay separate (contract §7).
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
  sj_number: z.string().nullable(),
  sj_date: StockBusinessDateSchema.nullable(),
  received_on: StockBusinessDateSchema.nullable(),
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
export const QC_INCOMING_SORT_KEYS = ["created_at", "sj_date", "incoming_number"] as const;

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

// ─── Sampling plans of a chosen version (sampling-standard-simplify api.md, BR12) ──
// GET /api/app/qc/incoming/:slug/sampling-plans?standard=<slug>: the live plan of each decidable lot from one
// PUBLISHED version. It needs qc:incoming:sampling-choose.
export const QueryQCIncomingSamplingPlansSchema = z.object({
  standard: StockSlugSchema,
});
export type QueryQCIncomingSamplingPlansDTO = z.infer<typeof QueryQCIncomingSamplingPlansSchema>;

export const ResponseQCIncomingSamplingPlansSchema = z.object({
  standard: z.object({
    slug: z.string(),
    version_number: z.number().int().positive(),
    name: z.string(),
    is_default: z.boolean(),
  }),
  // One row per decidable lot. A plan of the chosen version is always live (row 2 to 6), never stored.
  lots: z.array(z.object({
    lot_slug: z.string(),
    sampling_plan: QCSamplingPlanLiveSchema,
  })),
});
export type ResponseQCIncomingSamplingPlansDTO = z.infer<typeof ResponseQCIncomingSamplingPlansSchema>;
