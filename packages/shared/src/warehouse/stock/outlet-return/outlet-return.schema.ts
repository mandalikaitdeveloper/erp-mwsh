import { z } from "zod";
import { ItemStockOutletReturnStatusEnumSchema } from "../../../enums.js";
import { zDate, zListTake, zQueryNumber, withListWindow } from "../../../lib/boundary.js";
import { zPaginated } from "../../../lib/paginated.js";
import {
  FGStockBalanceQuantitySchema,
  StockBusinessDateSchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../../inventory/stock-condition/stock-condition.schema.js";
import { ITEM_STOCK_DOCUMENT_MAX_LINES, ItemStockLinesSchema, refuseDuplicateItemLines } from "../item-line.schema.js";
import { ResponseItemStockOutletReturnAttachmentSchema } from "./outlet-return-attachment.schema.js";

// Outlet return receipt: FG stock from an outlet into the Return warehouse (ADR 0027; docs/modules/warehouse/item-stock/api.md).
// The body has no month, no time, no condition, and no price. The server sets RETURN for each line.
// The unrefined base is exported for the schemas that extend it (L397).

// S06, L380: 100 lines of a short item id and a whole quantity stay under 64 KB.
export const ITEM_STOCK_OUTLET_RETURN_MAX_BODY_BYTES = 64 * 1024;
export const ITEM_STOCK_OUTLET_RETURN_MAX_LINES = ITEM_STOCK_DOCUMENT_MAX_LINES;

const idempotencyKey = z.uuid("Idempotency key harus UUID");

export const RequestItemStockOutletReturnBaseSchema = z.strictObject({
  location_slug: StockSlugSchema,
  outlet_slug: StockSlugSchema,
  occurred_on: StockBusinessDateSchema,
  reason: StockReasonSchema,
  notes: StockNotesSchema.optional(),
  lines: ItemStockLinesSchema,
  idempotency_key: idempotencyKey,
});
export type RequestItemStockOutletReturnBaseDTO = z.input<typeof RequestItemStockOutletReturnBaseSchema>;

export const RequestItemStockOutletReturnSchema = RequestItemStockOutletReturnBaseSchema.superRefine((value, ctx) => {
  refuseDuplicateItemLines(value.lines, ctx);
});
export type RequestItemStockOutletReturnDTO = z.input<typeof RequestItemStockOutletReturnSchema>;

export const RequestItemStockOutletReturnReverseSchema = z.strictObject({
  expected_version: z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0"),
  reason: StockReasonSchema,
  idempotency_key: idempotencyKey,
});
export type RequestItemStockOutletReturnReverseDTO = z.input<typeof RequestItemStockOutletReturnReverseSchema>;

export const ParamItemStockOutletReturnSchema = z.object({ slug: StockSlugSchema });
export type ParamItemStockOutletReturnDTO = z.infer<typeof ParamItemStockOutletReturnSchema>;

// Outlet picker of the receipt form: the outlets that can send returns to one location.
export const QueryItemStockOutletReturnOutletOptionSchema = z.strictObject({ location_slug: StockSlugSchema });
export type QueryItemStockOutletReturnOutletOptionDTO = z.infer<typeof QueryItemStockOutletReturnOutletOptionSchema>;

export const ResponseItemStockOutletReturnOutletOptionSchema = z.strictObject({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
});
export type ResponseItemStockOutletReturnOutletOptionDTO = z.infer<typeof ResponseItemStockOutletReturnOutletOptionSchema>;

// Riwayat Retur Outlet: search only.
export const QueryItemStockOutletReturnSchema = withListWindow(z.object({
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  page: zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1),
  take: zListTake,
}));
export type QueryItemStockOutletReturnDTO = z.infer<typeof QueryItemStockOutletReturnSchema>;

// The row of Riwayat Retur Outlet. It has no `created_at`, `posting_group_id`, or `deleted_at`.
export const ResponseItemStockOutletReturnListItemSchema = z.strictObject({
  slug: z.string(),
  document_number: z.string(),
  status: ItemStockOutletReturnStatusEnumSchema,
  version: z.number().int().positive(),
  location: z.strictObject({ slug: z.string(), name: z.string() }),
  outlet: z.strictObject({ slug: z.string(), code: z.string(), name: z.string() }),
  line_count: z.number().int().nonnegative(),
  total_qty: FGStockBalanceQuantitySchema,
  occurred_on: StockBusinessDateSchema,
  reason: z.string(),
  notes: z.string().nullable(),
  created_by: z.string(),
});
export type ResponseItemStockOutletReturnListItemDTO = z.infer<typeof ResponseItemStockOutletReturnListItemSchema>;

export const ResponseItemStockOutletReturnListSchema = zPaginated(ResponseItemStockOutletReturnListItemSchema).strict();
export type ResponseItemStockOutletReturnListDTO = z.infer<typeof ResponseItemStockOutletReturnListSchema>;

const returnLine = z.strictObject({
  item: z.strictObject({ id: z.string(), sku: z.string(), name: z.string() }),
  qty: FGStockBalanceQuantitySchema,
  return_before: FGStockBalanceQuantitySchema,
  return_after: FGStockBalanceQuantitySchema,
});

// The document page. `posted_at` is the posting time of its movements (A27).
export const ResponseItemStockOutletReturnDocumentSchema = z.strictObject({
  ...ResponseItemStockOutletReturnListItemSchema.shape,
  posted_at: zDate,
  reversed_at: zDate.nullable(),
  reversed_by: z.string().nullable(),
  reversal_reason: z.string().nullable(),
  lines: z.array(returnLine),
  attachments: z.array(ResponseItemStockOutletReturnAttachmentSchema),
});
export type ResponseItemStockOutletReturnDocumentDTO = z.infer<typeof ResponseItemStockOutletReturnDocumentSchema>;

// Create and reverse send `replayed`; the detail read does not.
export const ResponseItemStockOutletReturnSchema = z.strictObject({
  document: ResponseItemStockOutletReturnDocumentSchema,
  replayed: z.boolean().optional(),
});
export type ResponseItemStockOutletReturnDTO = z.infer<typeof ResponseItemStockOutletReturnSchema>;
