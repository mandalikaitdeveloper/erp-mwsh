import { z } from "zod";
import { zDate, zQueryNumber } from "../../../lib/boundary.js";
import { RMStockConditionEnumSchema } from "../../../enums.js";
import { RMStockNonnegativeQuantitySchema, RMStockQuantitySchema } from "../../stock-condition/stock-condition.schema.js";

const PeriodMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM");

// ─── Query ────────────────────────────────────────────────────────────
export const QueryRMStockSchema = z.object({
    search: z.string().trim().optional(),
    location_slug: z.string().optional(),
    period_month: PeriodMonthSchema.optional(),
    stock_condition: RMStockConditionEnumSchema.optional(),
    page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
    take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25),
    sortBy: z.enum(["barcode", "name", "updated_at"]).default("updated_at"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryRMStockDTO = z.infer<typeof QueryRMStockSchema>;

// ─── Request: Adjust ───────────────────────────────────────────────────
// The server targets GOOD; the strict object rejects stock_condition.
export const RequestAdjustRMStockSchema = z.strictObject({
    rm_slug: z.string().min(1, "RM slug wajib diisi"),
    location_slug: z.string().min(1, "Lokasi slug wajib diisi"),
    period_month: PeriodMonthSchema.optional(),
    mode: z.enum(["IN", "OUT"]),
    qty: RMStockQuantitySchema,
    reason: z.string().min(1).max(255, "Reason wajib diisi (maks 255)"),
    idempotency_key: z.uuid("Idempotency key harus UUID"),
});
export type RequestAdjustRMStockDTO = z.input<typeof RequestAdjustRMStockSchema>;

// ─── Condition balances (contract §3) ──────────────────────────────────
// physical = GOOD + HOLD + REJECT. available = GOOD on an operational (STANDARD) warehouse.
const rmBalances = {
    good_qty: RMStockNonnegativeQuantitySchema,
    hold_qty: RMStockNonnegativeQuantitySchema,
    reject_qty: RMStockNonnegativeQuantitySchema,
    physical_qty: RMStockNonnegativeQuantitySchema,
    available_qty: RMStockNonnegativeQuantitySchema,
};

// ─── Response: List item ───────────────────────────────────────────────
// total and locations[].qty keep their meaning: the physical total.
export const ResponseRMStockSchema = z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    total: z.number(),
    ...rmBalances,
    locations: z.array(
        z.object({
            location_code: z.string(),
            location_name: z.string(),
            qty: z.number(),
            ...rmBalances,
        }),
    ),
    updated_at: zDate.nullable(),
});
export type ResponseRMStockDTO = z.infer<typeof ResponseRMStockSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ──────────
export const ResponseRMStockListSchema = z.object({
    items: z.array(ResponseRMStockSchema),
    total: z.number().int(),
    page: z.number().int(),
    take: z.number().int(),
    query: QueryRMStockSchema,
});
export type ResponseRMStockListDTO = z.infer<typeof ResponseRMStockListSchema>;

// ─── Query: Summary ─────────────────────────────────────────────────────
export const QueryRMStockSummarySchema = z.object({
    search: z.string().trim().optional(),
    page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
    take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25),
    sortBy: z.enum(["barcode", "name"]).default("barcode"),
    sortOrder: z.enum(["asc", "desc"]).default("asc"),
    period_month: z.string().optional(),
    period_month_to: z.string().optional(),
});
export type QueryRMStockSummaryDTO = z.infer<typeof QueryRMStockSummarySchema>;

// ─── Response: Summary row (per SKU, 7 fixed month columns) ────────────
export const ResponseRMStockSummarySchema = z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    months: z.array(
        z.object({
            period_month: z.string(),
            total_qty: z.number(),
            ...rmBalances,
        }),
    ),
});
export type ResponseRMStockSummaryDTO = z.infer<typeof ResponseRMStockSummarySchema>;

export const ResponseRMStockSummaryListSchema = z.object({
    items: z.array(ResponseRMStockSummarySchema),
    total: z.number().int(),
    page: z.number().int(),
    take: z.number().int(),
    query: QueryRMStockSummarySchema,
});
export type ResponseRMStockSummaryListDTO = z.infer<typeof ResponseRMStockSummaryListSchema>;

// ─── Response: Adjust result ───────────────────────────────────────────
export const ResponseRMStockAdjustSchema = z.object({
    rm_name: z.string(),
    location_code: z.string(),
    period_month: z.string(),
    qty: z.number(),
    qty_before: z.number(),
    movement_id: z.number().int(),
    replayed: z.boolean(),
});
export type ResponseRMStockAdjustDTO = z.infer<typeof ResponseRMStockAdjustSchema>;
