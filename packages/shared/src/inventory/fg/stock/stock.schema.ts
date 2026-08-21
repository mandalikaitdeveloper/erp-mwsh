import { z } from "zod";
import { zDate, zQueryNumber } from "../../../lib/boundary.js";

const PeriodMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM");

// ─── Query ────────────────────────────────────────────────────────────
export const QueryFGStockSchema = z.object({
  search: z.string().trim().optional(),
  location_slug: z.string().optional(),
  period_month: PeriodMonthSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25),
  sortBy: z.enum(["code", "name", "updated_at"]).default("updated_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryFGStockDTO = z.infer<typeof QueryFGStockSchema>;

// ─── Request: Adjust ───────────────────────────────────────────────────
export const RequestAdjustFGStockSchema = z.object({
  fg_slug: z.string().min(1, "FG slug wajib diisi"),
  location_slug: z.string().min(1, "Lokasi slug wajib diisi"),
  period_month: PeriodMonthSchema.optional(),
  mode: z.enum(["IN", "OUT"]),
  qty: z.number().int().positive("Qty harus > 0"),
  reason: z.string().min(1).max(255, "Reason wajib diisi (maks 255)"),
});
export type RequestAdjustFGStockDTO = z.input<
  typeof RequestAdjustFGStockSchema
>;

// ─── Response: List item ───────────────────────────────────────────────
export const ResponseFGStockSchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  total: z.number().int(),
  locations: z.array(
    z.object({
      location_code: z.string(),
      location_name: z.string(),
      qty: z.number().int(),
    }),
  ),
  updated_at: zDate.nullable(),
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
  sortBy: z.enum(["code", "name"]).default("code"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
  period_month: z.string().optional(),
  period_month_to: z.string().optional(),
});
export type QueryFGStockSummaryDTO = z.infer<typeof QueryFGStockSummarySchema>;

// ─── Response: Summary row (per SKU, 7 fixed month columns) ────────────
export const ResponseFGStockSummarySchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  months: z.array(
    z.object({
      period_month: z.string(),
      total_qty: z.number().int(),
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
  fg_code: z.string(),
  location_code: z.string(),
  period_month: z.string(),
  qty: z.number().int(),
  qty_before: z.number().int(),
  movement_id: z.number().int(),
});
export type ResponseFGStockAdjustDTO = z.infer<
  typeof ResponseFGStockAdjustSchema
>;
