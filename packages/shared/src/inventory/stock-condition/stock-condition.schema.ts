import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { PurchaseNonnegativeDecimalSchema, PurchaseQuantitySchema } from "../../purchase/po/po.schema.js";
import {
  ConditionDocumentOperationEnumSchema,
  ConditionDocumentStatusEnumSchema,
  FGStockConditionEnumSchema,
  MOVEMENT_LOCATION_TYPE,
  MOVEMENT_TYPE,
  RMStockConditionEnumSchema,
} from "../../enums.js";

// ─── Shared stock primitives (contract §2) ─────────────────────────────
// RM command quantities reuse the Purchase quantity rules (Decimal(18,2)).
export const RMStockQuantitySchema = PurchaseQuantitySchema;
export type RMStockQuantityDTO = z.infer<typeof RMStockQuantitySchema>;
export const RMStockNonnegativeQuantitySchema = PurchaseNonnegativeDecimalSchema;
export type RMStockNonnegativeQuantityDTO = z.infer<typeof RMStockNonnegativeQuantitySchema>;

export const FGStockQuantitySchema = z.number().int("Qty FG harus bilangan bulat").positive("Qty harus > 0").max(1_000_000_000);
export type FGStockQuantityDTO = z.infer<typeof FGStockQuantitySchema>;
export const FGStockNonnegativeQuantitySchema = z.number().int("Qty FG harus bilangan bulat").min(0).max(1_000_000_000);
export type FGStockNonnegativeQuantityDTO = z.infer<typeof FGStockNonnegativeQuantitySchema>;

// Response balances (one balance row or an aggregate such as a location sum or an outlet total)
// do not have the 1,000,000,000 command cap. They stop at the safe integer limit of a JS number.
// The two-decimal check uses toFixed: the multiply-and-round check rejects valid values above 10,000,000.
const hasTwoDecimals = (value: number): boolean => Number(value.toFixed(2)) === value;
export const RMStockBalanceQuantitySchema = z
  .number()
  .finite()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER)
  .refine(hasTwoDecimals, "Maksimal 2 angka desimal");
export type RMStockBalanceQuantityDTO = z.infer<typeof RMStockBalanceQuantitySchema>;
// GOOD, physical, and available balances of the RM view of a dual-role item (IM11): may be negative.
export const RMStockSignedBalanceQuantitySchema = z
  .number()
  .finite()
  .min(-Number.MAX_SAFE_INTEGER)
  .max(Number.MAX_SAFE_INTEGER)
  .refine(hasTwoDecimals, "Maksimal 2 angka desimal");
export type RMStockSignedBalanceQuantityDTO = z.infer<typeof RMStockSignedBalanceQuantitySchema>;
export const FGStockBalanceQuantitySchema = z.number().int("Qty FG harus bilangan bulat").min(0).max(Number.MAX_SAFE_INTEGER);
export type FGStockBalanceQuantityDTO = z.infer<typeof FGStockBalanceQuantitySchema>;
// GOOD, physical, and available FG balances in read responses: an integration stock document may
// make GOOD negative (docs/modules/integration/stock-document BR11, BR19). REJECT stays nonnegative.
export const FGStockSignedBalanceQuantitySchema = z.number().int("Qty FG harus bilangan bulat")
  .min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
export type FGStockSignedBalanceQuantityDTO = z.infer<typeof FGStockSignedBalanceQuantitySchema>;

const isCalendarDate = (value: string): boolean => {
  const [year, month, day] = value.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

// Business date: YYYY-MM-DD calendar date; the service checks the correction window.
export const StockBusinessDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal YYYY-MM-DD")
  .refine(isCalendarDate, "Tanggal tidak valid");
export type StockBusinessDateDTO = z.infer<typeof StockBusinessDateSchema>;

export const StockReasonSchema = z.string().trim().min(1, "Alasan wajib diisi").max(500, "Alasan maksimal 500 karakter");
export type StockReasonDTO = z.infer<typeof StockReasonSchema>;
export const StockNotesSchema = z.string().trim().max(2000, "Catatan maksimal 2.000 karakter");
export type StockNotesDTO = z.infer<typeof StockNotesSchema>;

export const StockSlugSchema = z.string().trim().min(1, "Slug wajib diisi").max(255, "Slug maksimal 255 karakter");
export type StockSlugDTO = z.infer<typeof StockSlugSchema>;

// Location identity: server resolves location_type + slug; responses carry both.
export const StockConditionLocationSchema = z.object({
  type: z.enum(MOVEMENT_LOCATION_TYPE),
  slug: z.string(),
  name: z.string(),
});
export type StockConditionLocationDTO = z.infer<typeof StockConditionLocationSchema>;

export const StockConditionDocumentReferenceSchema = z.object({
  slug: z.string(),
  document_number: z.string(),
});
export type StockConditionDocumentReferenceDTO = z.infer<typeof StockConditionDocumentReferenceSchema>;

// ─── Response: condition document (inventory-only projection) ──────────
const balance = (qty: z.ZodType<number>) => z.object({ before: qty, after: qty });

const documentFields = {
  slug: z.string(),
  document_number: z.string(),
  version: z.number().int().positive(),
  status: ConditionDocumentStatusEnumSchema,
  operation: ConditionDocumentOperationEnumSchema,
  // IM1b: every item has a SKU (items.sku NOT NULL).
  item: z.object({ slug: z.string(), sku: z.string(), name: z.string() }),
  location: StockConditionLocationSchema,
  occurred_on: StockBusinessDateSchema,
  reason: z.string(),
  notes: z.string().nullable(),
  posting_group_id: z.uuid(),
  reversal_of: StockConditionDocumentReferenceSchema.nullable(),
  reversed_by: StockConditionDocumentReferenceSchema.nullable(),
  created_by: z.string(),
  created_at: zDate,
};

const movement = <C extends typeof RMStockConditionEnumSchema | typeof FGStockConditionEnumSchema>(
  condition: C,
  qty: z.ZodType<number>,
  balanceQty: z.ZodType<number>,
) => z.object({ stock_condition: condition, type: z.enum(MOVEMENT_TYPE), qty, qty_before: balanceQty, qty_after: balanceQty });

export const ResponseStockConditionSchema = z.discriminatedUnion("entity_type", [
  z.object({
    ...documentFields,
    entity_type: z.literal("RM"),
    from_condition: RMStockConditionEnumSchema,
    to_condition: RMStockConditionEnumSchema,
    qty: RMStockQuantitySchema,
    balances: z.object({ from: balance(RMStockBalanceQuantitySchema), to: balance(RMStockBalanceQuantitySchema) }),
    movements: z.array(movement(RMStockConditionEnumSchema, RMStockNonnegativeQuantitySchema, RMStockBalanceQuantitySchema)),
  }),
  z.object({
    ...documentFields,
    entity_type: z.literal("FG"),
    from_condition: FGStockConditionEnumSchema,
    to_condition: FGStockConditionEnumSchema,
    qty: FGStockQuantitySchema,
    balances: z.object({ from: balance(FGStockBalanceQuantitySchema), to: balance(FGStockBalanceQuantitySchema) }),
    movements: z.array(movement(FGStockConditionEnumSchema, FGStockNonnegativeQuantitySchema, FGStockBalanceQuantitySchema)),
  }),
]);
export type ResponseStockConditionDTO = z.infer<typeof ResponseStockConditionSchema>;

// ─── Query / Param ──────────────────────────────────────────────────────
export const STOCK_CONDITION_SORT_KEYS = ["created_at", "occurred_on", "document_number"] as const;

export const QueryStockConditionSchema = z.object({
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  entity_type: z.enum(["RM", "FG"]).optional(),
  status: ConditionDocumentStatusEnumSchema.optional(),
  operation: ConditionDocumentOperationEnumSchema.optional(),
  location_type: z.enum(MOVEMENT_LOCATION_TYPE).optional(),
  location_slug: StockSlugSchema.optional(),
  item_slug: StockSlugSchema.optional(),
  date_from: StockBusinessDateSchema.optional(),
  date_to: StockBusinessDateSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(25),
  sortBy: z.enum(STOCK_CONDITION_SORT_KEYS).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryStockConditionDTO = z.infer<typeof QueryStockConditionSchema>;

export const ParamStockConditionSchema = z.object({
  slug: StockSlugSchema,
});
export type ParamStockConditionDTO = z.infer<typeof ParamStockConditionSchema>;
