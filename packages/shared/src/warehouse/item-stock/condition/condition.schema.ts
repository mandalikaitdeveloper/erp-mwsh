import { z } from "zod";
import {
  ConditionDocumentOperationEnumSchema,
  ConditionDocumentStatusEnumSchema,
  ItemStockConditionMoveEnumSchema,
  StockConditionEnumSchema,
} from "../../../enums.js";
import { zDate, zListTake, zQueryNumber, withListWindow } from "../../../lib/boundary.js";
import { zPaginated } from "../../../lib/paginated.js";
import {
  FGStockBalanceQuantitySchema,
  FGStockQuantitySchema,
  StockBusinessDateSchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../../inventory/stock-condition/stock-condition.schema.js";
import { ResponseItemStockConditionAttachmentSchema } from "./condition-attachment.schema.js";

// FG condition move on the live model (ADR 0027; docs/modules/warehouse/item-stock/api.md → Request rules).
// The client names the two conditions. The server accepts only the three moves of README BR67.
// No body takes a month, a time, or a location type (README BR15).
// The base schema is exported without the refine (L397).

// S06, L380: the fixed fields, a reason of 500 characters, and notes of 2,000 stay far under 16 KB.
export const ITEM_STOCK_CONDITION_MAX_BODY_BYTES = 16 * 1024;

// D05: the service maps each key to a column.
export const ITEM_STOCK_CONDITION_SORT_KEYS = ["created_at", "occurred_on", "document_number"] as const;

const idempotencyKey = z.uuid("Idempotency key harus UUID");

// The allowed pairs as `FROM>TO`. HOLD is never a move (ADR 0027).
const ALLOWED_CONDITION_MOVES = new Set(["GOOD>REJECT", "GOOD>RETURN", "RETURN>REJECT"]);

export const RequestItemStockConditionBaseSchema = z.strictObject({
  item_id: z.string().trim().min(1, "Item tidak valid").max(64, "Item tidak valid"),
  location_slug: StockSlugSchema,
  occurred_on: StockBusinessDateSchema,
  qty: FGStockQuantitySchema,
  reason: StockReasonSchema,
  notes: StockNotesSchema.optional(),
  from_condition: StockConditionEnumSchema,
  to_condition: StockConditionEnumSchema,
  idempotency_key: idempotencyKey,
});
export type RequestItemStockConditionBaseDTO = z.input<typeof RequestItemStockConditionBaseSchema>;

export const RequestItemStockConditionSchema = RequestItemStockConditionBaseSchema.superRefine((value, ctx) => {
  if (!ALLOWED_CONDITION_MOVES.has(`${value.from_condition}>${value.to_condition}`)) {
    ctx.addIssue({ code: "custom", path: ["to_condition"], message: "Perpindahan kondisi tidak diizinkan" });
  }
});
export type RequestItemStockConditionDTO = z.input<typeof RequestItemStockConditionSchema>;

export const RequestItemStockConditionReverseSchema = z.strictObject({
  expected_version: z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0"),
  reason: StockReasonSchema,
  idempotency_key: idempotencyKey,
});
export type RequestItemStockConditionReverseDTO = z.input<typeof RequestItemStockConditionReverseSchema>;

export const ParamItemStockConditionSchema = z.object({ slug: StockSlugSchema });
export type ParamItemStockConditionDTO = z.infer<typeof ParamItemStockConditionSchema>;

// Riwayat Kondisi: search and move (A28, A29).
export const QueryItemStockConditionSchema = withListWindow(z.object({
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  move: ItemStockConditionMoveEnumSchema.optional(),
  page: zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1),
  take: zListTake,
  sortBy: z.enum(ITEM_STOCK_CONDITION_SORT_KEYS).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
}));
export type QueryItemStockConditionDTO = z.infer<typeof QueryItemStockConditionSchema>;

// The row of Riwayat Kondisi. It has no `created_at`, `posting_group_id`, or `deleted_at`.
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
  from_condition: StockConditionEnumSchema,
  to_condition: StockConditionEnumSchema,
};

export const ResponseItemStockConditionListItemSchema = z.strictObject(listFields);
export type ResponseItemStockConditionListItemDTO = z.infer<typeof ResponseItemStockConditionListItemSchema>;

export const ResponseItemStockConditionListSchema = zPaginated(ResponseItemStockConditionListItemSchema).strict();
export type ResponseItemStockConditionListDTO = z.infer<typeof ResponseItemStockConditionListSchema>;

const balance = z.strictObject({ before: FGStockBalanceQuantitySchema, after: FGStockBalanceQuantitySchema });
const reference = z.strictObject({ document_number: z.string(), slug: z.string() });

// The document page. `posted_at` is the posting time of its movements (A27).
// `balances` has one row per condition the document touches: the two conditions of its move.
export const ResponseItemStockConditionDocumentSchema = z.strictObject({
  ...listFields,
  posted_at: zDate,
  balances: z.array(z.strictObject({ condition: StockConditionEnumSchema, ...balance.shape })).length(2),
  reversal_of: reference.nullable(),
  reversed_by: reference.nullable(),
  attachments: z.array(ResponseItemStockConditionAttachmentSchema),
});
export type ResponseItemStockConditionDocumentDTO = z.infer<typeof ResponseItemStockConditionDocumentSchema>;

// Create and reverse send `replayed`; the detail read does not.
export const ResponseItemStockConditionSchema = z.strictObject({
  document: ResponseItemStockConditionDocumentSchema,
  replayed: z.boolean().optional(),
});
export type ResponseItemStockConditionDTO = z.infer<typeof ResponseItemStockConditionSchema>;
