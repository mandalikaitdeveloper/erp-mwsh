import { createReportRequestSchema, ResponseTableReportSchema } from "../../../report/report.schema.js";
import { z } from "zod";
import { zDate, zQueryNumber } from "../../../lib/boundary.js";

const PeriodMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM");

// ─── Query ────────────────────────────────────────────────────────────
export const QueryRMStockSchema = z.object({
    search: z.string().trim().optional(),
    location_slug: z.string().optional(),
    period_month: PeriodMonthSchema.optional(),
    page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
    take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25),
    sortBy: z.enum(["barcode", "name", "updated_at"]).default("updated_at"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryRMStockDTO = z.infer<typeof QueryRMStockSchema>;

// ─── Request: Adjust ───────────────────────────────────────────────────
export const RequestAdjustRMStockSchema = z.object({
    rm_slug: z.string().min(1, "RM slug wajib diisi"),
    location_slug: z.string().min(1, "Lokasi slug wajib diisi"),
    period_month: PeriodMonthSchema.optional(),
    mode: z.enum(["IN", "OUT"]),
    qty: z.number().positive("Qty harus > 0"),
    reason: z.string().min(1).max(255, "Reason wajib diisi (maks 255)"),
});
export type RequestAdjustRMStockDTO = z.input<typeof RequestAdjustRMStockSchema>;

// ─── Response: List item ───────────────────────────────────────────────
export const ResponseRMStockSchema = z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    total: z.number(),
    locations: z.array(
        z.object({
            location_code: z.string(),
            location_name: z.string(),
            qty: z.number(),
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
});
export type ResponseRMStockAdjustDTO = z.infer<typeof ResponseRMStockAdjustSchema>;

// Canonical report projection: picker IDs match the existing stock tables.
export const RM_STOCK_REPORT_COLUMN_KEYS = ["barcode", "name", "total"] as const;
const stockReportColumn = z.union([
  z.enum(RM_STOCK_REPORT_COLUMN_KEYS),
  z.templateLiteral(["loc-", z.string().min(1).max(100)]),
]);
const stockReportQuery = z.object({
  search: QueryRMStockSchema.shape.search,
  location_slug: QueryRMStockSchema.shape.location_slug,
  period_month: QueryRMStockSchema.shape.period_month,
  sortBy: QueryRMStockSchema.shape.sortBy,
  sortOrder: QueryRMStockSchema.shape.sortOrder,
}).strict();
export const RequestRMStockReportSchema = createReportRequestSchema(z.string().trim().min(1), stockReportQuery, stockReportColumn);
export type RequestRMStockReportDTO = z.input<typeof RequestRMStockReportSchema>;

export const ResponseRMStockReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: stockReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
  locations: z.array(z.object({ location_code: z.string().min(1).max(100), location_name: z.string() }).strict()),
}).superRefine((report, context) => {
  const allowed = new Set<string>([...RM_STOCK_REPORT_COLUMN_KEYS, ...report.locations.map(location => `loc-${location.location_code}`)]);
  if (new Set(report.locations.map(location => location.location_code)).size !== report.locations.length) context.addIssue({ code: "custom", path: ["locations"], message: "Location codes must be unique" });
  report.columns.forEach((column, index) => {
    if (!allowed.has(column.key)) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown stock report column" });
  });
});
export type ResponseRMStockReportDTO = z.infer<typeof ResponseRMStockReportSchema>;

export const RM_STOCK_SUMMARY_REPORT_COLUMN_KEYS = ["barcode", "name", "month-0", "month-1", "month-2", "month-3", "month-4", "month-5", "month-6"] as const;
const summaryReportColumn = z.enum(RM_STOCK_SUMMARY_REPORT_COLUMN_KEYS);
const summaryReportQuery = z.object({
  search: QueryRMStockSummarySchema.shape.search,
  sortBy: QueryRMStockSummarySchema.shape.sortBy,
  sortOrder: QueryRMStockSummarySchema.shape.sortOrder,
  period_month: PeriodMonthSchema.optional(),
  period_month_to: PeriodMonthSchema.optional(),
}).strict().superRefine((query, context) => {
  if (query.period_month && query.period_month_to && query.period_month > query.period_month_to) context.addIssue({ code: "custom", path: ["period_month_to"], message: "End period must not precede start period" });
});
export const RequestRMStockSummaryReportSchema = createReportRequestSchema(z.string().trim().min(1), summaryReportQuery, summaryReportColumn);
export type RequestRMStockSummaryReportDTO = z.input<typeof RequestRMStockSummaryReportSchema>;
export const ResponseRMStockSummaryReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: summaryReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
  periods: z.array(PeriodMonthSchema).max(7),
}).superRefine((report, context) => {
  if (new Set(report.periods).size !== report.periods.length) context.addIssue({ code: "custom", path: ["periods"], message: "Periods must be unique" });
  report.columns.forEach((column, index) => {
    if (!summaryReportColumn.safeParse(column.key).success || (column.key.startsWith("month-") && Number(column.key.slice(6)) >= report.periods.length)) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown summary report column" });
  });
});
export type ResponseRMStockSummaryReportDTO = z.infer<typeof ResponseRMStockSummaryReportSchema>;
