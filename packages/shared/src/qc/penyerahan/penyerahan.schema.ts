import { z } from "zod";
import { zDate, zListTake, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { QCHandoverStatusEnumSchema } from "../../enums.js";
import {
  RMStockBalanceQuantitySchema,
  RMStockNonnegativeQuantitySchema,
  RMStockQuantitySchema,
  StockBusinessDateSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../inventory/stock-condition/stock-condition.schema.js";
import {
  QCDestinationWarehouseReferenceSchema,
  QCFinishedGoodReferenceSchema,
  QCIdempotencyKeySchema,
  QCRawMaterialReferenceSchema,
  QCVersionSchema,
  QCWarehouseReferenceSchema,
  refuseNulCharacter,
} from "../incoming/incoming.schema.js";

// Penyerahan: QC hands RELEASE lots over from Gudang QC to their warehouse (docs/modules/qc/lot-release/api.md).

export const QC_PENYERAHAN_MAX_LINES = 50;
// The lots of one read by slug. The API refuses a query value above 2,000 characters, and a lot slug has 40.
export const QC_PENYERAHAN_MAX_LOTS_READ = 40;

// ─── Requests ────────────────────────────────────────────────────────────────
// The server reads the warehouse, the paired FG, the date, and the net quantity. Both objects are strict, so a body with
// one of them answers 422 (AB1, AB5).
export const QCPenyerahanLineInputSchema = z.strictObject({
  lot_slug: StockSlugSchema,
  expected_lot_version: QCVersionSchema,
  qty: RMStockQuantitySchema,
});
export type QCPenyerahanLineInputDTO = z.input<typeof QCPenyerahanLineInputSchema>;

export const RequestQCPenyerahanSchema = z.strictObject({
  idempotency_key: QCIdempotencyKeySchema,
  items: z
    .array(QCPenyerahanLineInputSchema)
    .min(1, "Minimal 1 lot")
    .max(QC_PENYERAHAN_MAX_LINES, "Maksimal 50 lot")
    .superRefine((items, ctx) => {
      const seen = new Set<string>();
      items.forEach((item, index) => {
        if (seen.has(item.lot_slug)) ctx.addIssue({ code: "custom", path: [index], message: "Lot tidak boleh duplikat" });
        seen.add(item.lot_slug);
      });
    }),
});
export type RequestQCPenyerahanDTO = z.input<typeof RequestQCPenyerahanSchema>;

export const RequestQCPenyerahanReverseSchema = z.strictObject({
  expected_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
  reason: refuseNulCharacter(StockReasonSchema),
});
export type RequestQCPenyerahanReverseDTO = z.input<typeof RequestQCPenyerahanReverseSchema>;

// The receipt by the warehouse (final-decision BR37, BR38): what arrived of each line, 0 when nothing did. The server asks for the
// reason when a line is short, because only it knows the sent quantities for sure.
export const RequestQCPenyerahanReceiveSchema = z.strictObject({
  expected_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
  items: z
    .array(z.strictObject({ item_slug: StockSlugSchema, received_qty: RMStockNonnegativeQuantitySchema }))
    .min(1, "Minimal 1 lot")
    .max(QC_PENYERAHAN_MAX_LINES, "Maksimal 50 lot")
    .refine((items) => new Set(items.map((item) => item.item_slug)).size === items.length, "Lot tidak boleh duplikat"),
  reason: refuseNulCharacter(StockReasonSchema).optional(),
});
export type RequestQCPenyerahanReceiveDTO = z.input<typeof RequestQCPenyerahanReceiveSchema>;

// ─── Queries / Param ─────────────────────────────────────────────────────────
const penyerahanListFields = {
  // Search on the item, the lot, or the PO number; on the document list also the document number.
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zListTake,
};

// WAITING: a check holds the lot, or both checks ended and the release decision is open (final-decision BR36). RELEASE: it has
// goods to hand over. A REJECT lot never joins the list (BR13).
export const QCPenyerahanLotStatusSchema = z.enum(["WAITING", "RELEASE"], { error: "Status lot harus WAITING atau RELEASE" });
export type QCPenyerahanLotStatusDTO = z.infer<typeof QCPenyerahanLotStatusSchema>;

// SENT waits for the warehouse. RECEIVED moved the stock. REJECTED: the warehouse received nothing. CANCELLED: QC took it back before
// the receipt, and REVERSED after it. The other values of the enum belong to the old handover.
export const QCPenyerahanStatusSchema = QCHandoverStatusEnumSchema.extract(["SENT", "RECEIVED", "REJECTED", "CANCELLED", "REVERSED"], { error: "Status penyerahan tidak valid" });
export type QCPenyerahanStatusDTO = z.infer<typeof QCPenyerahanStatusSchema>;

// The lots of a hand over as they are now: their slugs, as one comma-separated string. A longer hand over reads in parts.
const penyerahanLotSlugs = z.array(StockSlugSchema).min(1).max(QC_PENYERAHAN_MAX_LOTS_READ).refine((slugs) => new Set(slugs).size === slugs.length);
const QCPenyerahanLotSlugsQuerySchema = z.string().transform((value, ctx) => {
  const slugs = penyerahanLotSlugs.safeParse(value.split(","));
  if (slugs.success) return slugs.data.join(",");
  ctx.addIssue({ code: "custom", message: "Pilihan lot tidak valid" });
  return z.NEVER;
});

// The order of both lists is fixed: newest first.
export const QueryQCPenyerahanLotSchema = withListWindow(z.object({
  ...penyerahanListFields,
  status: QCPenyerahanLotStatusSchema.optional(),
  lots: QCPenyerahanLotSlugsQuerySchema.optional(),
}));
export type QueryQCPenyerahanLotDTO = z.infer<typeof QueryQCPenyerahanLotSchema>;

export const QueryQCPenyerahanSchema = withListWindow(z.object({ ...penyerahanListFields, status: QCPenyerahanStatusSchema.optional() }));
export type QueryQCPenyerahanDTO = z.infer<typeof QueryQCPenyerahanSchema>;

export const ParamQCPenyerahanSchema = z.object({ slug: StockSlugSchema });
export type ParamQCPenyerahanDTO = z.infer<typeof ParamQCPenyerahanSchema>;

// ─── Responses ───────────────────────────────────────────────────────────────
const QCPenyerahanPurchaseOrderSchema = z.object({ slug: z.string(), po_number: z.string().nullable() });

// One row of "Siap Diserahkan".
export const ResponseQCPenyerahanLotSchema = z.object({
  slug: z.string(),
  lot_code: z.string(),
  // Also the owner_version of the BA files of its HOLD (lot-inspection api.md).
  version: QCVersionSchema,
  supplier_batch: z.string().nullable(),
  incoming: z.object({ slug: z.string(), incoming_number: z.string() }),
  po: QCPenyerahanPurchaseOrderSchema,
  supplier: z.object({ slug: z.string(), name: z.string() }),
  rm: QCRawMaterialReferenceSchema,
  // The paired FG that an FG warehouse gets; null for an RM warehouse.
  fg: QCFinishedGoodReferenceSchema.nullable(),
  // Null for an older lot without a destination: it cannot be handed over (QC_DESTINATION_MISMATCH).
  destination_warehouse: QCDestinationWarehouseReferenceSchema.nullable(),
  status: QCPenyerahanLotStatusSchema,
  accepted_qty: RMStockBalanceQuantitySchema,
  reject_qty: RMStockBalanceQuantitySchema,
  // "Sampel & pengeluaran": permanent issues and open loans.
  issued_qty: RMStockBalanceQuantitySchema,
  // Sent, and not received by the warehouse yet (final-decision BR37).
  sent_qty: RMStockBalanceQuantitySchema,
  handed_over_qty: RMStockBalanceQuantitySchema,
  // Dapat diserahkan (BR12).
  available_qty: RMStockBalanceQuantitySchema,
  // The open HOLD of each check with its Berita Acara (BR14). A WAITING lot without one waits for its final decision.
  holds: z.array(z.object({
    /** The owner type of its BA files: COUNT is Cek Kuantitas, DECISION is Cek Kualitas. */
    owner: z.enum(["COUNT", "DECISION"]),
    slug: z.string(),
    ba_number: z.string(),
    held_qty: RMStockBalanceQuantitySchema,
    ba_file_count: z.number().int().nonnegative(),
  })),
});
export type ResponseQCPenyerahanLotDTO = z.infer<typeof ResponseQCPenyerahanLotSchema>;

const QCPenyerahanItemResponseSchema = z.object({
  slug: z.string(),
  // supplier_batch_internal is additive (final-decision BR60): true for the internal batch number ("Tanpa batch supplier").
  lot: z.object({ slug: z.string(), lot_code: z.string(), supplier_batch: z.string().nullable(), supplier_batch_internal: z.boolean().optional() }),
  incoming_slug: z.string(),
  po: QCPenyerahanPurchaseOrderSchema,
  rm: QCRawMaterialReferenceSchema,
  // The FG that this line posted; null for an RM warehouse.
  fg: QCFinishedGoodReferenceSchema.nullable(),
  // What QC sent.
  qty: RMStockBalanceQuantitySchema,
  // What the warehouse received. Null until the receipt, and for a cancelled document.
  received_qty: RMStockBalanceQuantitySchema.nullable(),
});

// One projection for list and detail. The detail adds the lines; the print reads it (BR18).
export const ResponseQCPenyerahanSchema = z.object({
  slug: z.string(),
  handover_number: z.string(),
  version: QCVersionSchema,
  status: QCPenyerahanStatusSchema,
  occurred_on: StockBusinessDateSchema,
  source_warehouse: QCWarehouseReferenceSchema,
  destination_warehouse: QCDestinationWarehouseReferenceSchema,
  lot_count: z.number().int().nonnegative(),
  handed_over_by: z.string(),
  // Who received or rejected the goods. Null before that, and for a document before 2026-12-17, which posted at once.
  received_by: z.string().nullable(),
  received_at: zDate.nullable(),
  difference_reason: z.string().nullable(),
  // Who took the document back, before the receipt (CANCELLED) or after it (REVERSED).
  reversed_by: z.string().nullable(),
  reversed_at: zDate.nullable(),
  reverse_reason: z.string().nullable(),
  created_at: zDate,
  items: z.array(QCPenyerahanItemResponseSchema).optional(),
  // Detail only: the reader can receive the goods now (final-decision BR39).
  can_receive: z.boolean().optional(),
  // Mutation responses: true when an idempotent replay returns the first result.
  replayed: z.boolean().optional(),
});
export type ResponseQCPenyerahanDTO = z.infer<typeof ResponseQCPenyerahanSchema>;

// The list endpoints return PaginatedResponse<row, query>.
export const ResponseQCPenyerahanLotListSchema = z.object({
  items: z.array(ResponseQCPenyerahanLotSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryQCPenyerahanLotSchema,
});
export type ResponseQCPenyerahanLotListDTO = z.infer<typeof ResponseQCPenyerahanLotListSchema>;

export const ResponseQCPenyerahanListSchema = z.object({
  items: z.array(ResponseQCPenyerahanSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryQCPenyerahanSchema,
});
export type ResponseQCPenyerahanListDTO = z.infer<typeof ResponseQCPenyerahanListSchema>;
