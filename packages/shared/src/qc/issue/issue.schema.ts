import { z } from "zod";
import { zDate, zQueryNumber, withListWindow, zListTake } from "../../lib/boundary.js";
import { zPaginated } from "../../lib/paginated.js";
import {
  QCIssueCorrectionKindEnumSchema,
  QCIssuePurposeEnumSchema,
  QCIssueStatusEnumSchema,
  QCIssueTypeEnumSchema,
  RMStockConditionEnumSchema,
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
  QCIdempotencyKeySchema,
  QCLotReferenceSchema,
  QCTimelineEventSchema,
  QCVersionSchema,
  QCWarehouseReferenceSchema,
  refuseNulCharacter,
} from "../incoming/incoming.schema.js";

// ─── Error codes (po-qc-items api.md → Error codes (S4-2), BR48) ─────────────
export const QC_ISSUE_RELEASE_ERROR_CODE = {
  // 422: a release above the returned quantity not released, or on a CONSUMPTION issue.
  QC_RELEASE_QTY_INVALID: "QC_RELEASE_QTY_INVALID",
  // 409: a second reversal of a release (D12).
  QC_RELEASE_ALREADY_REVERSED: "QC_RELEASE_ALREADY_REVERSED",
  // 409: a return reversal that would leave the returned quantity below the released quantity.
  QC_RELEASE_EXISTS: "QC_RELEASE_EXISTS",
} as const;
export type QCIssueReleaseErrorCode = (typeof QC_ISSUE_RELEASE_ERROR_CODE)[keyof typeof QC_ISSUE_RELEASE_ERROR_CODE];

// ─── Request items ───────────────────────────────────────────────────────────
// Goods Issue takes GOOD or HOLD stock only. REJECT stock stays in QC custody (user decision 19 October 2026).
// Responses keep RMStockConditionEnumSchema, so historic REJECT items still parse.
export const QCIssueSourceConditionSchema = RMStockConditionEnumSchema.extract(["GOOD", "HOLD"], {
  error: "Kondisi sumber Goods Issue harus GOOD atau HOLD",
});
export type QCIssueSourceConditionDTO = z.infer<typeof QCIssueSourceConditionSchema>;

export const QCIssueItemInputSchema = z.strictObject({
  lot_slug: StockSlugSchema,
  expected_lot_version: QCVersionSchema,
  source_condition: QCIssueSourceConditionSchema,
  qty: RMStockQuantitySchema,
});
export type QCIssueItemInputDTO = z.input<typeof QCIssueItemInputSchema>;

// Return or settlement of one issue item (LOAN only).
export const QCIssueEventItemInputSchema = z.strictObject({
  issue_item_slug: StockSlugSchema,
  qty: RMStockQuantitySchema,
  expected_lot_version: QCVersionSchema,
});
export type QCIssueEventItemInputDTO = z.input<typeof QCIssueEventItemInputSchema>;

// ─── Request: base for create, returns, settlements, and reversals ───────────
// type (CONSUMPTION/LOAN) and purpose (SAMPLING/CUSTOMS/OTHER) are separate choices.
// Server sets status, actors, and outstanding quantities; the strict object rejects those fields.
// Routes pick and require the fields of one operation, then apply .superRefine(validateQCIssueRequest).
export const RequestQCIssueSchema = z.strictObject({
  type: QCIssueTypeEnumSchema.optional(),
  purpose: QCIssuePurposeEnumSchema.optional(),
  purpose_detail: z.string().trim().min(1, "Detail tujuan wajib diisi").max(500, "Detail tujuan maksimal 500 karakter").optional(),
  occurred_on: StockBusinessDateSchema.optional(),
  recipient_name: z.string().trim().min(1, "Penerima wajib diisi").max(255, "Penerima maksimal 255 karakter").optional(),
  custodian_location: z.string().trim().min(1, "Lokasi penguasaan wajib diisi").max(255, "Lokasi penguasaan maksimal 255 karakter").optional(),
  due_date: StockBusinessDateSchema.optional(),
  reason: StockReasonSchema.optional(),
  notes: StockNotesSchema.optional(),
  idempotency_key: QCIdempotencyKeySchema,
  expected_version: QCVersionSchema.optional(),
  items: z.array(QCIssueItemInputSchema).min(1, "Minimal 1 item").max(100, "Maksimal 100 item").optional(),
  event_items: z.array(QCIssueEventItemInputSchema).min(1, "Minimal 1 item").max(100, "Maksimal 100 item").optional(),
});
export type RequestQCIssueDTO = z.input<typeof RequestQCIssueSchema>;

type QCIssueRequestRules = {
  type?: string | undefined;
  purpose?: string | undefined;
  purpose_detail?: string | undefined;
  occurred_on?: string | undefined;
  due_date?: string | undefined;
  reason?: string | undefined;
  items?: ReadonlyArray<{ lot_slug: string; source_condition: string }> | undefined;
  event_items?: ReadonlyArray<{ issue_item_slug: string }> | undefined;
};

// Cross-field rules. Zod rejects .pick()/.partial() on a refined object, so the base stays unrefined.
export function validateQCIssueRequest(value: QCIssueRequestRules, ctx: z.RefinementCtx): void {
  if (value.purpose === "OTHER" && value.purpose_detail === undefined) {
    ctx.addIssue({ code: "custom", path: ["purpose_detail"], message: "Detail tujuan wajib diisi untuk tujuan OTHER" });
  }
  if (value.type === "CONSUMPTION" && value.reason === undefined) {
    ctx.addIssue({ code: "custom", path: ["reason"], message: "Alasan wajib diisi untuk pengeluaran permanen" });
  }
  if (value.type === "CONSUMPTION" && value.due_date !== undefined) {
    ctx.addIssue({ code: "custom", path: ["due_date"], message: "Tanggal kembali hanya untuk pinjaman" });
  }
  // YYYY-MM-DD strings compare in calendar order.
  if (value.due_date !== undefined && value.occurred_on !== undefined && value.due_date < value.occurred_on) {
    ctx.addIssue({ code: "custom", path: ["due_date"], message: "Tanggal kembali tidak boleh sebelum tanggal keluar" });
  }
  const items = value.items;
  const seenItems = new Set<string>();
  items?.forEach((item, index) => {
    const key = `${item.lot_slug}\u0000${item.source_condition}`;
    if (seenItems.has(key)) ctx.addIssue({ code: "custom", path: ["items", index], message: "Lot dan kondisi sumber tidak boleh duplikat" });
    seenItems.add(key);
  });
  const seenEvents = new Set<string>();
  value.event_items?.forEach((item, index) => {
    if (seenEvents.has(item.issue_item_slug)) {
      ctx.addIssue({ code: "custom", path: ["event_items", index], message: "Item pengeluaran tidak boleh duplikat" });
    }
    seenEvents.add(item.issue_item_slug);
  });
}

// ─── Request: release "Lepas ke Good" and its reversal (S4-2c, BR48) ──────────
// One LOAN issue line, REJECT to GOOD at the QC Warehouse, quantity in the line unit. The server sets the date and the
// actor and checks returned − released (422 QC_RELEASE_QTY_INVALID) and the item-unit quantity (BR15).
export const RequestQCIssueReleaseSchema = z.strictObject({
  expected_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
  issue_item_slug: StockSlugSchema,
  qty: RMStockQuantitySchema,
  reason: refuseNulCharacter(StockReasonSchema),
});
export type RequestQCIssueReleaseDTO = z.input<typeof RequestQCIssueReleaseSchema>;

// Reversal of one release, once, whole. The route param event_slug names the release.
export const RequestQCIssueReleaseReverseSchema = z.strictObject({
  expected_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
  reason: refuseNulCharacter(StockReasonSchema),
});
export type RequestQCIssueReleaseReverseDTO = z.input<typeof RequestQCIssueReleaseReverseSchema>;

// ─── Response ────────────────────────────────────────────────────────────────
// S4-2c (BR48, ui.md → Section "Rilis ke Good"): one release of an issue line; the reversal fields are null until reversed.
const QCIssueReleaseResponseSchema = z.object({
  slug: z.string(),
  qty: RMStockBalanceQuantitySchema,
  reason: z.string(),
  occurred_on: StockBusinessDateSchema,
  created_by: z.string(),
  created_at: zDate,
  reversed_by: z.string().nullable(),
  reversed_at: zDate.nullable(),
  reverse_reason: z.string().nullable(),
});

const QCIssueReturnResponseSchema = z.object({
  slug: z.string(),
  qty: RMStockBalanceQuantitySchema,
  notes: z.string().nullable(),
  occurred_on: StockBusinessDateSchema,
  created_by: z.string(),
  created_at: zDate,
  reversed: z.boolean(),
});

const QCIssueSettlementResponseSchema = z.object({
  slug: z.string(),
  qty: RMStockBalanceQuantitySchema,
  reason: z.string(),
  occurred_on: StockBusinessDateSchema,
  created_by: z.string(),
  created_at: zDate,
  reversed: z.boolean(),
});

// outstanding = issued − returned − settled (LOAN); CONSUMPTION has no outstanding quantity.
const QCIssueItemResponseSchema = z.object({
  slug: z.string(),
  lot: QCLotReferenceSchema,
  source_condition: RMStockConditionEnumSchema,
  issued_qty: RMStockBalanceQuantitySchema,
  returned_qty: RMStockBalanceQuantitySchema,
  settled_qty: RMStockBalanceQuantitySchema,
  outstanding_qty: RMStockBalanceQuantitySchema,
  // S4-2 (BR29, AC35): issued_qty in the item unit of the lot; the lot reference carries the item identity.
  item_unit_qty: z.number().nonnegative(),
  returns: z.array(QCIssueReturnResponseSchema),
  settlements: z.array(QCIssueSettlementResponseSchema),
  // S4-2c (BR48): required after both tracks merged (T21, L246); the release is the only writer of released_qty.
  released_qty: RMStockBalanceQuantitySchema,
  releases: z.array(QCIssueReleaseResponseSchema),
});

const QCIssueCorrectionResponseSchema = z.object({
  slug: z.string(),
  kind: QCIssueCorrectionKindEnumSchema,
  // Return or settlement slug; null for the reversal of the whole issue.
  source_event_slug: z.string().nullable(),
  reason: z.string(),
  occurred_on: StockBusinessDateSchema,
  created_by: z.string(),
  created_at: zDate,
});

// One projection for list and detail. Detail adds items, corrections, timeline, and attachments.
export const ResponseQCIssueSchema = z.object({
  slug: z.string(),
  issue_number: z.string(),
  type: QCIssueTypeEnumSchema,
  purpose: QCIssuePurposeEnumSchema,
  purpose_detail: z.string().nullable(),
  status: QCIssueStatusEnumSchema,
  version: QCVersionSchema,
  qc_warehouse: QCWarehouseReferenceSchema,
  occurred_on: StockBusinessDateSchema,
  recipient_name: z.string(),
  custodian_location: z.string().nullable(),
  due_date: StockBusinessDateSchema.nullable(),
  reason: z.string().nullable(),
  notes: z.string().nullable(),
  reversed_by: z.string().nullable(),
  reversed_at: zDate.nullable(),
  reverse_reason: z.string().nullable(),
  created_by: z.string(),
  created_at: zDate,
  updated_at: zDate,
  summary: z.object({
    issued_qty: RMStockBalanceQuantitySchema,
    returned_qty: RMStockBalanceQuantitySchema,
    settled_qty: RMStockBalanceQuantitySchema,
    outstanding_qty: RMStockBalanceQuantitySchema,
    item_count: z.number().int().nonnegative(),
  }),
  items: z.array(QCIssueItemResponseSchema).optional(),
  corrections: z.array(QCIssueCorrectionResponseSchema).optional(),
  timeline: z.array(QCTimelineEventSchema).optional(),
  attachments: z.array(ResponseQCAttachmentSchema).optional(),
  // Mutation responses: true when an idempotent replay returns the first result.
  replayed: z.boolean().optional(),
});
export type ResponseQCIssueDTO = z.infer<typeof ResponseQCIssueSchema>;

// ─── Query / Param ───────────────────────────────────────────────────────────
export const QC_ISSUE_SORT_KEYS = ["created_at", "occurred_on", "issue_number", "due_date"] as const;

export const QueryQCIssueSchema = withListWindow(z.object({
  // Prefix search on the issue number.
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  type: QCIssueTypeEnumSchema.optional(),
  purpose: QCIssuePurposeEnumSchema.optional(),
  status: QCIssueStatusEnumSchema.optional(),
  qc_warehouse_slug: StockSlugSchema.optional(),
  incoming_slug: StockSlugSchema.optional(),
  lot_slug: StockSlugSchema.optional(),
  due_before: StockBusinessDateSchema.optional(),
  date_from: StockBusinessDateSchema.optional(),
  date_to: StockBusinessDateSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zListTake,
  sortBy: z.enum(QC_ISSUE_SORT_KEYS).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
}));
export type QueryQCIssueDTO = z.infer<typeof QueryQCIssueSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ────────────────
// The list endpoint returns PaginatedResponse<ResponseQCIssueDTO, QueryQCIssueDTO>.
export const ResponseQCIssueListSchema = zPaginated(ResponseQCIssueSchema, QueryQCIssueSchema);
export type ResponseQCIssueListDTO = z.infer<typeof ResponseQCIssueListSchema>;

// event_slug: return, settlement, or release slug on the event reverse routes.
export const ParamQCIssueSchema = z.object({
  slug: StockSlugSchema,
  event_slug: StockSlugSchema.optional(),
});
export type ParamQCIssueDTO = z.infer<typeof ParamQCIssueSchema>;
