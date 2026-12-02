import { z } from "zod";
import { ConditionDocumentOperationEnumSchema, ConditionDocumentStatusEnumSchema } from "../../../enums.js";
import { zDate, zQueryNumber, withListWindow } from "../../../lib/boundary.js";
import { zPaginated } from "../../../lib/paginated.js";
import {
  FGStockBalanceQuantitySchema,
  FGStockQuantitySchema,
  StockBusinessDateSchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../../inventory/stock-condition/stock-condition.schema.js";
import { ResponseItemStockRejectAttachmentSchema } from "./reject-attachment.schema.js";

// FG reject on the live model (docs/modules/warehouse/item-stock/api.md → Request rules, Response shapes; ADR 0023).
// No body takes a month, a time, a stock condition, or a location type (README BR15). The server sets GOOD → REJECT.
// The primitives come from the old stock-condition schema; its DTOs and responses are not reused (BR21).
// The requests have no refine, so no unrefined base is needed (L397).

// S06, L380: the fixed fields, a reason of 500 characters, and notes of 2,000 stay far under 16 KB.
export const ITEM_STOCK_REJECT_MAX_BODY_BYTES = 16 * 1024;

// D05: the service maps each key to a column.
export const ITEM_STOCK_REJECT_SORT_KEYS = ["created_at", "occurred_on", "document_number"] as const;

const idempotencyKey = z.uuid("Idempotency key harus UUID");

export const RequestItemStockRejectSchema = z.strictObject({
  item_id: z.string().trim().min(1, "Item tidak valid").max(64, "Item tidak valid"),
  location_slug: StockSlugSchema,
  occurred_on: StockBusinessDateSchema,
  qty: FGStockQuantitySchema,
  reason: StockReasonSchema,
  notes: StockNotesSchema.optional(),
  idempotency_key: idempotencyKey,
});
export type RequestItemStockRejectDTO = z.input<typeof RequestItemStockRejectSchema>;

export const RequestItemStockRejectReverseSchema = z.strictObject({
  expected_version: z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0"),
  reason: StockReasonSchema,
  idempotency_key: idempotencyKey,
});
export type RequestItemStockRejectReverseDTO = z.input<typeof RequestItemStockRejectReverseSchema>;

export const ParamItemStockRejectSchema = z.object({ slug: StockSlugSchema });
export type ParamItemStockRejectDTO = z.infer<typeof ParamItemStockRejectSchema>;

// Riwayat Reject: search only (A28, A29). The old filters are not part of S7b.
export const QueryItemStockRejectSchema = withListWindow(z.object({
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  page: zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1),
  take: zQueryNumber.pipe(z.number().int("Jumlah per halaman harus bilangan bulat").min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(25),
  sortBy: z.enum(ITEM_STOCK_REJECT_SORT_KEYS).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
}));
export type QueryItemStockRejectDTO = z.infer<typeof QueryItemStockRejectSchema>;

// The row of Riwayat Reject. It has no `created_at`, `posting_group_id`, or `deleted_at`.
const listFields = {
  slug: z.string(),
  document_number: z.string(),
  status: ConditionDocumentStatusEnumSchema,
  operation: ConditionDocumentOperationEnumSchema,
  version: z.number().int().positive(),
  item: z.strictObject({ id: z.string(), sku: z.string(), name: z.string() }),
  location: z.strictObject({ slug: z.string(), name: z.string() }),
  occurred_on: StockBusinessDateSchema,
  qty: FGStockQuantitySchema,
  reason: z.string(),
  notes: z.string().nullable(),
  created_by: z.string(),
};

export const ResponseItemStockRejectListItemSchema = z.strictObject(listFields);
export type ResponseItemStockRejectListItemDTO = z.infer<typeof ResponseItemStockRejectListItemSchema>;

export const ResponseItemStockRejectListSchema = zPaginated(ResponseItemStockRejectListItemSchema).strict();
export type ResponseItemStockRejectListDTO = z.infer<typeof ResponseItemStockRejectListSchema>;

const balance = z.strictObject({ before: FGStockBalanceQuantitySchema, after: FGStockBalanceQuantitySchema });
const reference = z.strictObject({ document_number: z.string(), slug: z.string() });

// The document page. `posted_at` is the posting time of its movements (A27).
export const ResponseItemStockRejectDocumentSchema = z.strictObject({
  ...listFields,
  posted_at: zDate,
  balances: z.strictObject({ good: balance, reject: balance }),
  reversal_of: reference.nullable(),
  reversed_by: reference.nullable(),
  attachments: z.array(ResponseItemStockRejectAttachmentSchema),
});
export type ResponseItemStockRejectDocumentDTO = z.infer<typeof ResponseItemStockRejectDocumentSchema>;

// Create and reverse send `replayed`; the detail read does not.
export const ResponseItemStockRejectSchema = z.strictObject({
  document: ResponseItemStockRejectDocumentSchema,
  replayed: z.boolean().optional(),
});
export type ResponseItemStockRejectDTO = z.infer<typeof ResponseItemStockRejectSchema>;
