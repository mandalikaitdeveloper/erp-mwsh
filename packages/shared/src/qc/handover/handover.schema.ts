import { z } from "zod";
import { zDate, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import {
  QCApprovalDecisionEnumSchema,
  QCApprovalStageEnumSchema,
  QCDestinationKindEnumSchema,
  QCHandoverStatusEnumSchema,
} from "../../enums.js";
import {
  RMStockBalanceQuantitySchema,
  RMStockQuantitySchema,
  StockBusinessDateSchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../inventory/stock-condition/stock-condition.schema.js";
import { ResponseQCAttachmentSchema } from "../attachment/attachment.schema.js";
import {
  QCFinishedGoodReferenceSchema,
  QCIdempotencyKeySchema,
  QCLotReferenceSchema,
  QCTimelineEventSchema,
  QCVersionSchema,
  QCWarehouseReferenceSchema,
} from "../incoming/incoming.schema.js";

// Print signature positions, in print order: three on the first row, two on the second row.
export const QC_HANDOVER_SIGNATURE_POSITIONS = ["CREATED_BY", "QC_APPROVER", "RM_APPROVER", "SURRENDERED_BY", "RECEIVED_BY"] as const;
// NOT_APPROVED prints the BELUM DISETUJUI mark before APPROVED.
export const QC_HANDOVER_WATERMARKS = ["NOT_APPROVED", "REJECTED", "CANCELLED", "REVERSED"] as const;

// ─── Request items ───────────────────────────────────────────────────────────
export const QCHandoverItemInputSchema = z.strictObject({
  lot_slug: StockSlugSchema,
  expected_lot_version: QCVersionSchema,
  qty: RMStockQuantitySchema,
});
export type QCHandoverItemInputDTO = z.input<typeof QCHandoverItemInputSchema>;

// ─── Request: base for draft, revise, submit, approve, reject, cancel, receive, reverse ──
// Server sets status, revision, approvals, and actors (received_by is the server actor).
// Routes pick and require the fields of one operation, then apply .superRefine(validateQCHandoverRequest).
export const RequestQCHandoverSchema = z.strictObject({
  source_warehouse_slug: StockSlugSchema.optional(),
  destination_warehouse_slug: StockSlugSchema.optional(),
  occurred_on: StockBusinessDateSchema.optional(),
  notes: StockNotesSchema.optional(),
  idempotency_key: QCIdempotencyKeySchema,
  expected_version: QCVersionSchema.optional(),
  // Approve, reject, and receive act on one revision; a newer revision rejects the action.
  expected_revision: QCVersionSchema.optional(),
  items: z.array(QCHandoverItemInputSchema).min(1, "Minimal 1 lot").max(100, "Maksimal 100 lot").optional(),
  reason: StockReasonSchema.optional(),
  // Reverse only: the officer confirms that the goods of the lots came back physically.
  physical_return_confirmed: z.literal(true, { error: "Konfirmasi barang kembali fisik wajib dicentang" }).optional(),
  // Receive only: account id of the active user who surrenders the goods (users have no slug).
  surrendered_by_user_slug: z.guid("Petugas penyerah tidak valid").optional(),
});
export type RequestQCHandoverDTO = z.input<typeof RequestQCHandoverSchema>;

type QCHandoverRequestRules = {
  source_warehouse_slug?: string | undefined;
  destination_warehouse_slug?: string | undefined;
  items?: ReadonlyArray<{ lot_slug: string }> | undefined;
};

// Cross-field rules. Zod rejects .pick()/.partial() on a refined object, so the base stays unrefined.
export function validateQCHandoverRequest(value: QCHandoverRequestRules, ctx: z.RefinementCtx): void {
  if (value.source_warehouse_slug !== undefined && value.source_warehouse_slug === value.destination_warehouse_slug) {
    ctx.addIssue({ code: "custom", path: ["destination_warehouse_slug"], message: "Gudang tujuan harus berbeda dari gudang QC" });
  }
  const seen = new Set<string>();
  value.items?.forEach((item, index) => {
    if (seen.has(item.lot_slug)) ctx.addIssue({ code: "custom", path: ["items", index], message: "Lot tidak boleh duplikat" });
    seen.add(item.lot_slug);
  });
}

// ─── Response ────────────────────────────────────────────────────────────────
export const QCActorSchema = z.object({ id: z.string(), email: z.string(), name: z.string() });
export type QCActorDTO = z.infer<typeof QCActorSchema>;

// Immutable approval record. effective is false for older revisions; history stays visible.
const QCHandoverApprovalResponseSchema = z.object({
  slug: z.string(),
  revision: QCVersionSchema,
  stage: QCApprovalStageEnumSchema,
  decision: QCApprovalDecisionEnumSchema,
  reason: z.string().nullable(),
  actor: QCActorSchema,
  created_at: zDate,
  effective: z.boolean(),
});

const QCHandoverItemResponseSchema = z.object({
  slug: z.string(),
  lot: QCLotReferenceSchema,
  qty: RMStockBalanceQuantitySchema,
  // Additive: the FG this item becomes (FG handover); after receive, the FG it posted.
  fg: QCFinishedGoodReferenceSchema.nullable().optional(),
});

// One projection for list and detail. Detail adds items, approvals, timeline, and attachments.
export const ResponseQCHandoverSchema = z.object({
  slug: z.string(),
  handover_number: z.string(),
  status: QCHandoverStatusEnumSchema,
  version: QCVersionSchema,
  revision: QCVersionSchema,
  source_warehouse: QCWarehouseReferenceSchema,
  destination_warehouse: QCWarehouseReferenceSchema,
  // Additive: RM, or FG for Kertas Tester received as their paired FG; stored at create.
  destination_kind: QCDestinationKindEnumSchema.optional(),
  occurred_on: StockBusinessDateSchema,
  notes: z.string().nullable(),
  created_by: z.string(),
  created_at: zDate,
  updated_at: zDate,
  cancel_reason: z.string().nullable(),
  cancelled_by: z.string().nullable(),
  cancelled_at: zDate.nullable(),
  surrendered_by: z.object({ id: z.string(), name: z.string() }).nullable(),
  received_by: QCActorSchema.nullable(),
  received_at: zDate.nullable(),
  receive_posting_group_id: z.uuid().nullable(),
  reversed_by: QCActorSchema.nullable(),
  reversed_at: zDate.nullable(),
  reverse_reason: z.string().nullable(),
  reverse_posting_group_id: z.uuid().nullable(),
  // Active approval stage for the queue; null outside PENDING_QC_APPROVAL and PENDING_RM_APPROVAL.
  pending_stage: QCApprovalStageEnumSchema.nullable(),
  summary: z.object({
    item_count: z.number().int().nonnegative(),
    total_qty: RMStockBalanceQuantitySchema,
  }),
  items: z.array(QCHandoverItemResponseSchema).optional(),
  approvals: z.array(QCHandoverApprovalResponseSchema).optional(),
  timeline: z.array(QCTimelineEventSchema).optional(),
  attachments: z.array(ResponseQCAttachmentSchema).optional(),
  // Mutation responses: true when an idempotent replay returns the first result.
  replayed: z.boolean().optional(),
});
export type ResponseQCHandoverDTO = z.infer<typeof ResponseQCHandoverSchema>;

const QCHandoverSignatureSchema = z.object({
  position: z.enum(QC_HANDOVER_SIGNATURE_POSITIONS),
  name: z.string().nullable(),
  email: z.string().nullable(),
  signed_at: zDate.nullable(),
});

// Server print data for the current revision. A GET of this data is not proof of a physical print.
export const ResponseQCHandoverPrintDataSchema = z.object({
  handover: ResponseQCHandoverSchema,
  suppliers: z.array(z.object({ slug: z.string(), code: z.string(), name: z.string() })),
  references: z.array(z.object({
    po_slug: z.string(),
    po_number: z.string().nullable(),
    incoming_slug: z.string(),
    incoming_number: z.string(),
    sj_number: z.string(),
    sj_date: StockBusinessDateSchema,
  })),
  signatures: z.array(QCHandoverSignatureSchema)
    .length(QC_HANDOVER_SIGNATURE_POSITIONS.length, "Print memuat lima posisi TTD")
    .refine(
      (rows) => rows.every((row, index) => row.position === QC_HANDOVER_SIGNATURE_POSITIONS[index]),
      "Urutan posisi TTD tidak sesuai",
    ),
  watermark: z.enum(QC_HANDOVER_WATERMARKS).nullable(),
  generated_at: zDate,
});
export type ResponseQCHandoverPrintDataDTO = z.infer<typeof ResponseQCHandoverPrintDataSchema>;

// ─── Query / Param ───────────────────────────────────────────────────────────
export const QC_HANDOVER_SORT_KEYS = ["created_at", "occurred_on", "handover_number"] as const;

export const QueryQCHandoverSchema = withListWindow(z.object({
  // Prefix search on the handover number.
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  status: QCHandoverStatusEnumSchema.optional(),
  pending_stage: QCApprovalStageEnumSchema.optional(),
  source_warehouse_slug: StockSlugSchema.optional(),
  destination_warehouse_slug: StockSlugSchema.optional(),
  date_from: StockBusinessDateSchema.optional(),
  date_to: StockBusinessDateSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(25),
  sortBy: z.enum(QC_HANDOVER_SORT_KEYS).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
}));
export type QueryQCHandoverDTO = z.infer<typeof QueryQCHandoverSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ────────────────
// The list endpoint returns PaginatedResponse<ResponseQCHandoverDTO, QueryQCHandoverDTO>.
export const ResponseQCHandoverListSchema = z.object({
  items: z.array(ResponseQCHandoverSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryQCHandoverSchema,
});
export type ResponseQCHandoverListDTO = z.infer<typeof ResponseQCHandoverListSchema>;

export const ParamQCHandoverSchema = z.object({
  slug: StockSlugSchema,
});
export type ParamQCHandoverDTO = z.infer<typeof ParamQCHandoverSchema>;
