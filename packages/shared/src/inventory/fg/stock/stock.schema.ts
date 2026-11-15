import { z } from "zod";
import { zDate, zQueryNumber } from "../../../lib/boundary.js";
import { PeriodMonthSchema } from "../../../lib/period-month.js";
import { FGStockConditionEnumSchema } from "../../../enums.js";
import { FGStockBalanceQuantitySchema, FGStockSignedBalanceQuantitySchema } from "../../stock-condition/stock-condition.schema.js";

// ─── Query ────────────────────────────────────────────────────────────
export const QueryFGStockSchema = z.object({
  search: z.string().trim().optional(),
  location_slug: z.string().optional(),
  period_month: PeriodMonthSchema.optional(),
  stock_condition: FGStockConditionEnumSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25),
  sortBy: z.enum(["sku", "name", "updated_at"]).default("updated_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryFGStockDTO = z.infer<typeof QueryFGStockSchema>;

// ─── Request: Adjust ───────────────────────────────────────────────────
// The server targets GOOD; the strict object rejects stock_condition.
export const RequestAdjustFGStockSchema = z.strictObject({
  fg_slug: z.string().min(1, "FG slug wajib diisi"),
  location_slug: z.string().min(1, "Lokasi slug wajib diisi"),
  period_month: PeriodMonthSchema.optional(),
  mode: z.enum(["IN", "OUT"]),
  qty: z.number().int().positive("Qty harus > 0").max(1_000_000_000, "Qty maksimal 1.000.000.000"),
  reason: z.string().min(1).max(255, "Reason wajib diisi (maks 255)"),
  idempotency_key: z.uuid("Idempotency key harus UUID"),
});
export type RequestAdjustFGStockDTO = z.input<
  typeof RequestAdjustFGStockSchema
>;

// ─── Condition balances (contract §3) ──────────────────────────────────
// physical = GOOD + HOLD + REJECT. available = GOOD outside QC warehouses. hold_qty (additive, AC13):
// a dual-role item, or any role item in a QC_INCOMING warehouse, may hold HOLD stock (IM10).
const fgBalances = {
  good_qty: FGStockSignedBalanceQuantitySchema,
  hold_qty: FGStockBalanceQuantitySchema,
  reject_qty: FGStockBalanceQuantitySchema,
  physical_qty: FGStockSignedBalanceQuantitySchema,
  available_qty: FGStockSignedBalanceQuantitySchema,
};

// ─── Response: List item ───────────────────────────────────────────────
// total and locations[].qty keep their meaning: the physical total.
export const ResponseFGStockSchema = z.object({
  slug: z.string(),
  sku: z.string(),
  name: z.string(),
  total: z.number().int(),
  ...fgBalances,
  locations: z.array(
    z.object({
      location_code: z.string(),
      location_name: z.string(),
      qty: z.number().int(),
      ...fgBalances,
    }),
  ),
  updated_at: zDate.nullable(),
  // Additive (rm-stock BR8): set only when the selected month has no row for this item and the
  // latest earlier month holds a physical balance other than 0 ("Belum SO bulan ini").
  last_balance: z.object({ period_month: PeriodMonthSchema, physical_qty: z.number().int() }).nullable().optional(),
});
export type ResponseFGStockDTO = z.infer<typeof ResponseFGStockSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ──────────
export const ResponseFGStockListSchema = z.object({
  items: z.array(ResponseFGStockSchema),
  total: z.number().int(),
  page: z.number().int(),
  take: z.number().int(),
  query: QueryFGStockSchema,
});
export type ResponseFGStockListDTO = z.infer<typeof ResponseFGStockListSchema>;

// ─── Query: Summary ─────────────────────────────────────────────────────
export const QueryFGStockSummarySchema = z.object({
  search: z.string().trim().optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25),
  sortBy: z.enum(["sku", "name"]).default("sku"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
  period_month: PeriodMonthSchema.optional(),
  period_month_to: PeriodMonthSchema.optional(),
});
export type QueryFGStockSummaryDTO = z.infer<typeof QueryFGStockSummarySchema>;

// ─── Response: Summary row (per SKU, 7 fixed month columns) ────────────
export const ResponseFGStockSummarySchema = z.object({
  slug: z.string(),
  sku: z.string(),
  name: z.string(),
  months: z.array(
    z.object({
      period_month: z.string(),
      total_qty: z.number().int(),
      ...fgBalances,
    }),
  ),
});
export type ResponseFGStockSummaryDTO = z.infer<
  typeof ResponseFGStockSummarySchema
>;

export const ResponseFGStockSummaryListSchema = z.object({
  items: z.array(ResponseFGStockSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  take: z.number().int(),
  query: QueryFGStockSummarySchema,
});
export type ResponseFGStockSummaryListDTO = z.infer<
  typeof ResponseFGStockSummaryListSchema
>;

// ─── Response: Adjust result ───────────────────────────────────────────
export const ResponseFGStockAdjustSchema = z.object({
  fg_sku: z.string(),
  location_code: z.string(),
  period_month: z.string(),
  qty: z.number().int(),
  qty_before: z.number().int(),
  movement_id: z.number().int(),
  replayed: z.boolean(),
});
export type ResponseFGStockAdjustDTO = z.infer<
  typeof ResponseFGStockAdjustSchema
>;
