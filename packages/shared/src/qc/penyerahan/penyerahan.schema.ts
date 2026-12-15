import { z } from "zod";
import { zDate, zQueryNumber, withListWindow, zListTake } from "../../lib/boundary.js";
import { zPaginated } from "../../lib/paginated.js";
import { QCDestinationKindEnumSchema, QCPenyerahanStatusEnumSchema } from "../../enums.js";
import { PurchaseItemRefSchema, PurchaseUnitRefSchema, purchaseItemLineFields } from "../../purchase/po/item-options.schema.js";
import {
  RMStockBalanceQuantitySchema,
  RMStockQuantitySchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../inventory/stock-condition/stock-condition.schema.js";
import {
  QCIdempotencyKeySchema,
  QCVersionSchema,
  QCWarehouseReferenceSchema,
  refuseNulCharacter,
} from "../incoming/incoming.schema.js";

// S4-2 Penyerahan: GOOD of decided item lots from the QC Warehouse to the main Warehouse of one type
// (docs/modules/purchase/po-qc-items/api.md → New endpoints (S4-2), BR38–BR45). The system creates and syncs the DRAFT;
// no create or line edit endpoint exists. The submit carries the line edits and posts at once.

// ─── Error codes (api.md → Error codes (S4-2)) ───────────────────────────────
export const QC_PENYERAHAN_ERROR_CODE = {
  // 409: submit of a document that is not DRAFT, reverse of one that is not POSTED, print of a DRAFT (D12).
  QC_PENYERAHAN_STATE_INVALID: "QC_PENYERAHAN_STATE_INVALID",
  // 422: a line above the lot remaining GOOD, or on a lot without a decision (BR39).
  QC_PENYERAHAN_QTY_INVALID: "QC_PENYERAHAN_QTY_INVALID",
  // 422 at lines.<i>.line_slug: the slug is not a line of this DRAFT.
  QC_PENYERAHAN_LINE_INVALID: "QC_PENYERAHAN_LINE_INVALID",
  // 422: the item-unit quantity is not whole for an FG item or has more than 2 decimals for an RM item (BR15).
  QC_ITEM_UNIT_QTY_INVALID: "QC_ITEM_UNIT_QTY_INVALID",
  // 409 "Gudang utama belum diatur": the main holder of the destination type is missing (BR34).
  WAREHOUSE_MAIN_NOT_SET: "WAREHOUSE_MAIN_NOT_SET",
  STALE_VERSION: "STALE_VERSION",
  // 409: the same idempotency key with another payload (BR41).
  IDEMPOTENCY_CONFLICT: "IDEMPOTENCY_CONFLICT",
  // 400: item GOOD at the QC Warehouse short (submit, BR39) or GOOD Tersedia at the main Warehouse short (reverse, BR42).
  STOCK_INSUFFICIENT: "STOCK_INSUFFICIENT",
  // 409: an opname freezes the Warehouse (BR38).
  STOCK_WAREHOUSE_FROZEN: "STOCK_WAREHOUSE_FROZEN",
} as const;
export type QCPenyerahanErrorCode = (typeof QC_PENYERAHAN_ERROR_CODE)[keyof typeof QC_PENYERAHAN_ERROR_CODE];

// ─── Query / Param ───────────────────────────────────────────────────────────
// Paged list (ADR 0026; the screen sends take 50). Order: created_at desc, then id (D10); no sort parameter.
export const QueryQCPenyerahanSchema = withListWindow(z.object({
  // Matches the Penyerahan number, the incoming number, or the PO number.
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  status: QCPenyerahanStatusEnumSchema.optional(),
  destination_kind: QCDestinationKindEnumSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zListTake,
}));
export type QueryQCPenyerahanDTO = z.infer<typeof QueryQCPenyerahanSchema>;

export const ParamQCPenyerahanSchema = z.object({
  slug: StockSlugSchema,
});
export type ParamQCPenyerahanDTO = z.infer<typeof ParamQCPenyerahanSchema>;

// ─── Requests ────────────────────────────────────────────────────────────────
export const QC_PENYERAHAN_SUBMIT_MAX_LINES = 200;

// One line of "Ajukan": the posted quantity in the line unit (> 0, 2 decimals). A DRAFT line left out is not posted and
// goes to the next DRAFT (BR40). The server checks the remaining GOOD (BR39) and the item-unit quantity (BR15).
export const QCPenyerahanSubmitLineSchema = z.strictObject({
  line_slug: StockSlugSchema,
  qty: RMStockQuantitySchema,
});
export type QCPenyerahanSubmitLineDTO = z.input<typeof QCPenyerahanSubmitLineSchema>;

export const RequestQCPenyerahanSubmitSchema = z.strictObject({
  expected_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
  lines: z.array(QCPenyerahanSubmitLineSchema)
    .min(1, "Minimal 1 baris")
    .max(QC_PENYERAHAN_SUBMIT_MAX_LINES, `Maksimal ${QC_PENYERAHAN_SUBMIT_MAX_LINES} baris`),
}).superRefine((value, ctx) => {
  const seen = new Set<string>();
  value.lines.forEach((line, index) => {
    if (seen.has(line.line_slug)) {
      ctx.addIssue({ code: "custom", path: ["lines", index, "line_slug"], message: "Baris tidak boleh duplikat" });
    }
    seen.add(line.line_slug);
  });
});
export type RequestQCPenyerahanSubmitDTO = z.input<typeof RequestQCPenyerahanSubmitSchema>;

// "Balik" of a POSTED document, once, whole (BR42).
export const RequestQCPenyerahanReverseSchema = z.strictObject({
  expected_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
  reason: refuseNulCharacter(StockReasonSchema),
});
export type RequestQCPenyerahanReverseDTO = z.input<typeof RequestQCPenyerahanReverseSchema>;

// ─── Responses ───────────────────────────────────────────────────────────────
// List row. destination_warehouse: stored at submit; for a DRAFT the current main holder of the type, or null (BR44).
export const ResponseQCPenyerahanRowSchema = z.object({
  slug: z.string(),
  // Null in DRAFT; prefix QCP, set at submit.
  penyerahan_number: z.string().nullable(),
  status: QCPenyerahanStatusEnumSchema,
  incoming: z.object({ slug: z.string(), incoming_number: z.string() }),
  po: z.object({ slug: z.string(), po_number: z.string().nullable() }),
  destination_kind: QCDestinationKindEnumSchema,
  destination_warehouse: QCWarehouseReferenceSchema.nullable(),
  line_count: z.number().int().nonnegative(),
  created_at: zDate,
  submitted_at: zDate.nullable(),
});
export type ResponseQCPenyerahanRowDTO = z.infer<typeof ResponseQCPenyerahanRowSchema>;

export const ResponseQCPenyerahanListSchema = zPaginated(ResponseQCPenyerahanRowSchema, QueryQCPenyerahanSchema);
export type ResponseQCPenyerahanListDTO = z.infer<typeof ResponseQCPenyerahanListSchema>;

// One lot of the document with the item identity of its PO line (BR29). DRAFT: remaining_good_qty is the lot good_qty,
// and qty and item_unit_qty are null. POSTED and REVERSED: qty in the line unit and item_unit_qty in the item unit.
export const ResponseQCPenyerahanLineSchema = z.object({
  slug: z.string(),
  lot: z.object({ slug: z.string(), lot_code: z.string(), supplier_batch: z.string().nullable() }),
  item: purchaseItemLineFields.item,
  unit: purchaseItemLineFields.unit,
  item_unit_ratio: purchaseItemLineFields.item_unit_ratio,
  item_unit: purchaseItemLineFields.item_unit,
  remaining_good_qty: RMStockBalanceQuantitySchema,
  qty: RMStockBalanceQuantitySchema.nullable(),
  item_unit_qty: z.number().nonnegative().nullable(),
});
export type ResponseQCPenyerahanLineDTO = z.infer<typeof ResponseQCPenyerahanLineSchema>;

// Detail, and the result of the submit and the reverse (200).
export const ResponseQCPenyerahanSchema = ResponseQCPenyerahanRowSchema.extend({
  version: QCVersionSchema,
  qc_warehouse: QCWarehouseReferenceSchema,
  submitted_by: z.string().nullable(),
  reversed_by: z.string().nullable(),
  reversed_at: zDate.nullable(),
  reverse_reason: z.string().nullable(),
  lines: z.array(ResponseQCPenyerahanLineSchema),
  // Mutation responses: true when an idempotent replay returns the first result.
  replayed: z.boolean().optional(),
});
export type ResponseQCPenyerahanDTO = z.infer<typeof ResponseQCPenyerahanSchema>;

// "Cetak" of a POSTED or REVERSED document with the QC and receiver signature boxes (AC67). A DRAFT answers 409.
export const ResponseQCPenyerahanPrintSchema = z.object({
  penyerahan_number: z.string(),
  status: QCPenyerahanStatusEnumSchema.exclude(["DRAFT"]),
  submitted_at: zDate,
  submitted_by: z.string(),
  qc_warehouse: QCWarehouseReferenceSchema,
  destination_warehouse: QCWarehouseReferenceSchema,
  incoming: z.object({ incoming_number: z.string() }),
  po: z.object({ po_number: z.string().nullable() }),
  supplier: z.object({ name: z.string() }),
  lines: z.array(z.object({
    lot_code: z.string(),
    item: PurchaseItemRefSchema,
    qty: RMStockBalanceQuantitySchema,
    unit: PurchaseUnitRefSchema,
    item_unit_qty: z.number().nonnegative(),
    item_unit: PurchaseUnitRefSchema,
  })),
});
export type ResponseQCPenyerahanPrintDTO = z.infer<typeof ResponseQCPenyerahanPrintSchema>;
