import { z } from "zod";
import { ItemStockDisposalStatusEnumSchema } from "../../../enums.js";
import { zDate, zListTake, zQueryNumber, withListWindow } from "../../../lib/boundary.js";
import { zPaginated } from "../../../lib/paginated.js";
import {
  FGStockBalanceQuantitySchema,
  RMStockBalanceQuantitySchema,
  RMStockQuantitySchema,
  StockBusinessDateSchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../../inventory/stock-condition/stock-condition.schema.js";
import { ITEM_STOCK_DOCUMENT_MAX_LINES, ItemStockLineSchema, ItemStockLinesSchema, refuseDuplicateItemLines } from "../item-line.schema.js";
import { ResponseItemStockDisposalAttachmentSchema } from "./disposal-attachment.schema.js";

// Disposal of FG reject stock: a request, a change while waiting, a cancel, and an approval (ADR 0027).
// The approval posts the movements. The request does not reserve stock beyond the line's reserved_qty.
// The unrefined bases are exported for the schemas that extend them (L397).

// S06, L380: 100 lines of a short item id and a whole quantity stay under 64 KB.
export const ITEM_STOCK_DISPOSAL_MAX_BODY_BYTES = 64 * 1024;
export const ITEM_STOCK_DISPOSAL_MAX_LINES = ITEM_STOCK_DOCUMENT_MAX_LINES;

const idempotencyKey = z.uuid("Idempotency key harus UUID");
const expectedVersion = z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0");

export const RequestItemStockDisposalBaseSchema = z.strictObject({
  location_slug: StockSlugSchema,
  occurred_on: StockBusinessDateSchema,
  reason: StockReasonSchema,
  notes: StockNotesSchema.optional(),
  lines: ItemStockLinesSchema,
  idempotency_key: idempotencyKey,
});
export type RequestItemStockDisposalBaseDTO = z.input<typeof RequestItemStockDisposalBaseSchema>;

export const RequestItemStockDisposalSchema = RequestItemStockDisposalBaseSchema.superRefine((value, ctx) => {
  refuseDuplicateItemLines(value.lines, ctx);
});
export type RequestItemStockDisposalDTO = z.input<typeof RequestItemStockDisposalSchema>;

export const RequestItemStockDisposalUpdateBaseSchema = z.strictObject({
  expected_version: expectedVersion,
  occurred_on: StockBusinessDateSchema,
  reason: StockReasonSchema,
  notes: StockNotesSchema.optional(),
  lines: ItemStockLinesSchema,
});
export type RequestItemStockDisposalUpdateBaseDTO = z.input<typeof RequestItemStockDisposalUpdateBaseSchema>;

export const RequestItemStockDisposalUpdateSchema = RequestItemStockDisposalUpdateBaseSchema.superRefine((value, ctx) => {
  refuseDuplicateItemLines(value.lines, ctx);
});
export type RequestItemStockDisposalUpdateDTO = z.input<typeof RequestItemStockDisposalUpdateSchema>;

export const RequestItemStockDisposalCancelSchema = z.strictObject({
  expected_version: expectedVersion,
  reason: StockReasonSchema,
});
export type RequestItemStockDisposalCancelDTO = z.input<typeof RequestItemStockDisposalCancelSchema>;

export const RequestItemStockDisposalApproveSchema = z.strictObject({
  expected_version: expectedVersion,
});
export type RequestItemStockDisposalApproveDTO = z.input<typeof RequestItemStockDisposalApproveSchema>;

export const ParamItemStockDisposalSchema = z.object({ slug: StockSlugSchema });
export type ParamItemStockDisposalDTO = z.infer<typeof ParamItemStockDisposalSchema>;

// Riwayat Pemusnahan: search and status.
export const QueryItemStockDisposalSchema = withListWindow(z.object({
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  status: ItemStockDisposalStatusEnumSchema.optional(),
  page: zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1),
  take: zListTake,
}));
export type QueryItemStockDisposalDTO = z.infer<typeof QueryItemStockDisposalSchema>;

// Item picker of the disposal form: FG reject stock of one location.
export const QueryItemStockDisposalItemOptionSchema = z.strictObject({
  location_slug: StockSlugSchema,
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah minimal 1").max(100, "Jumlah maksimal 100")).default(25),
});
export type QueryItemStockDisposalItemOptionDTO = z.infer<typeof QueryItemStockDisposalItemOptionSchema>;

export const ResponseItemStockDisposalItemOptionSchema = z.strictObject({
  item_id: z.string(),
  sku: z.string(),
  name: z.string(),
  reject_qty: FGStockBalanceQuantitySchema,
  reject_reserved_qty: FGStockBalanceQuantitySchema,
  reject_available_qty: FGStockBalanceQuantitySchema,
});
export type ResponseItemStockDisposalItemOptionDTO = z.infer<typeof ResponseItemStockDisposalItemOptionSchema>;

// The row of Riwayat Pemusnahan. It has no `created_at`, `posting_group_id`, or `deleted_at`.
const listFields = {
  slug: z.string(),
  document_number: z.string(),
  status: ItemStockDisposalStatusEnumSchema,
  version: z.number().int().positive(),
  location: z.strictObject({ slug: z.string(), name: z.string() }),
  line_count: z.number().int().nonnegative(),
  total_qty: FGStockBalanceQuantitySchema,
  occurred_on: StockBusinessDateSchema,
  reason: z.string(),
  notes: z.string().nullable(),
  created_by: z.string(),
  approved_by: z.string().nullable(),
};

export const ResponseItemStockDisposalListItemSchema = z.strictObject(listFields);
export type ResponseItemStockDisposalListItemDTO = z.infer<typeof ResponseItemStockDisposalListItemSchema>;

export const ResponseItemStockDisposalListSchema = zPaginated(ResponseItemStockDisposalListItemSchema).strict();
export type ResponseItemStockDisposalListDTO = z.infer<typeof ResponseItemStockDisposalListSchema>;

const disposalLine = z.strictObject({
  item: z.strictObject({ id: z.string(), sku: z.string(), name: z.string() }),
  qty: FGStockBalanceQuantitySchema,
  reserved_qty: FGStockBalanceQuantitySchema,
  reject_qty: FGStockBalanceQuantitySchema,
  reject_reserved_qty: FGStockBalanceQuantitySchema,
});

// The document page. `approved_at` is set on approval; `cancelled_*` on cancel.
export const ResponseItemStockDisposalDocumentSchema = z.strictObject({
  ...ResponseItemStockDisposalListItemSchema.shape,
  approved_at: zDate.nullable(),
  cancelled_by: z.string().nullable(),
  cancelled_at: zDate.nullable(),
  cancel_reason: z.string().nullable(),
  lines: z.array(disposalLine),
  attachments: z.array(ResponseItemStockDisposalAttachmentSchema),
});
export type ResponseItemStockDisposalDocumentDTO = z.infer<typeof ResponseItemStockDisposalDocumentSchema>;

// Create, update, cancel, and approve send `replayed` on create and approve; the detail read does not.
export const ResponseItemStockDisposalSchema = z.strictObject({
  document: ResponseItemStockDisposalDocumentSchema,
  replayed: z.boolean().optional(),
});
export type ResponseItemStockDisposalDTO = z.infer<typeof ResponseItemStockDisposalSchema>;

// ─── RM disposal at the QC Warehouse (S4-2c, po-qc-items BR47, api.md → RM disposal contract) ─────────────
// The RM schemas extend the unrefined FG bases (L397) and replace the quantity fields: RMStockQuantitySchema for a
// request (> 0, at most 2 decimals, item unit), RMStockBalanceQuantitySchema for a response. The FG schemas do not change.
const rmLines = z
  .array(ItemStockLineSchema.extend({ qty: RMStockQuantitySchema }))
  .min(1, "Isi minimal satu barang")
  .max(ITEM_STOCK_DOCUMENT_MAX_LINES, "Maksimal 100 barang");

export const RequestItemStockRmDisposalSchema = RequestItemStockDisposalBaseSchema.extend({ lines: rmLines }).superRefine((value, ctx) => {
  refuseDuplicateItemLines(value.lines, ctx);
});
export type RequestItemStockRmDisposalDTO = z.input<typeof RequestItemStockRmDisposalSchema>;

export const RequestItemStockRmDisposalUpdateSchema = RequestItemStockDisposalUpdateBaseSchema.extend({ lines: rmLines }).superRefine((value, ctx) => {
  refuseDuplicateItemLines(value.lines, ctx);
});
export type RequestItemStockRmDisposalUpdateDTO = z.input<typeof RequestItemStockRmDisposalUpdateSchema>;

export const ResponseItemStockRmDisposalItemOptionSchema = ResponseItemStockDisposalItemOptionSchema.extend({
  reject_qty: RMStockBalanceQuantitySchema,
  reject_reserved_qty: RMStockBalanceQuantitySchema,
  reject_available_qty: RMStockBalanceQuantitySchema,
});
export type ResponseItemStockRmDisposalItemOptionDTO = z.infer<typeof ResponseItemStockRmDisposalItemOptionSchema>;

export const ResponseItemStockRmDisposalListItemSchema = ResponseItemStockDisposalListItemSchema.extend({
  total_qty: RMStockBalanceQuantitySchema,
});
export type ResponseItemStockRmDisposalListItemDTO = z.infer<typeof ResponseItemStockRmDisposalListItemSchema>;

export const ResponseItemStockRmDisposalListSchema = zPaginated(ResponseItemStockRmDisposalListItemSchema).strict();
export type ResponseItemStockRmDisposalListDTO = z.infer<typeof ResponseItemStockRmDisposalListSchema>;

const rmDisposalLine = disposalLine.extend({
  qty: RMStockBalanceQuantitySchema,
  reserved_qty: RMStockBalanceQuantitySchema,
  reject_qty: RMStockBalanceQuantitySchema,
  reject_reserved_qty: RMStockBalanceQuantitySchema,
});

export const ResponseItemStockRmDisposalDocumentSchema = ResponseItemStockDisposalDocumentSchema.extend({
  total_qty: RMStockBalanceQuantitySchema,
  lines: z.array(rmDisposalLine),
});
export type ResponseItemStockRmDisposalDocumentDTO = z.infer<typeof ResponseItemStockRmDisposalDocumentSchema>;

export const ResponseItemStockRmDisposalSchema = z.strictObject({
  document: ResponseItemStockRmDisposalDocumentSchema,
  replayed: z.boolean().optional(),
});
export type ResponseItemStockRmDisposalDTO = z.infer<typeof ResponseItemStockRmDisposalSchema>;
