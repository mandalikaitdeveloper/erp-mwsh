import { createReportRequestSchema, ResponseTableReportSchema } from "../../../report/report.schema.js";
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

// Canonical report projection: picker IDs match the existing stock tables.
export const FG_STOCK_REPORT_COLUMN_KEYS = ["code", "name", "total"] as const;
const stockReportColumn = z.union([
  z.enum(FG_STOCK_REPORT_COLUMN_KEYS),
  z.templateLiteral(["loc-", z.string().min(1).max(100)]),
]);
const stockReportQuery = z.object({
  search: QueryFGStockSchema.shape.search,
  location_slug: QueryFGStockSchema.shape.location_slug,
  period_month: QueryFGStockSchema.shape.period_month,
  sortBy: QueryFGStockSchema.shape.sortBy,
  sortOrder: QueryFGStockSchema.shape.sortOrder,
}).strict();
export const RequestFGStockReportSchema = createReportRequestSchema(z.string().trim().min(1), stockReportQuery, stockReportColumn);
export type RequestFGStockReportDTO = z.input<typeof RequestFGStockReportSchema>;

export const ResponseFGStockReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: stockReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
  locations: z.array(z.object({ location_code: z.string().min(1).max(100), location_name: z.string() }).strict()),
}).superRefine((report, context) => {
  const allowed = new Set<string>([...FG_STOCK_REPORT_COLUMN_KEYS, ...report.locations.map(location => `loc-${location.location_code}`)]);
  if (new Set(report.locations.map(location => location.location_code)).size !== report.locations.length) context.addIssue({ code: "custom", path: ["locations"], message: "Location codes must be unique" });
  report.columns.forEach((column, index) => {
    if (!allowed.has(column.key)) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown stock report column" });
  });
});
export type ResponseFGStockReportDTO = z.infer<typeof ResponseFGStockReportSchema>;

export const FG_STOCK_SUMMARY_REPORT_COLUMN_KEYS = ["code", "name", "month-0", "month-1", "month-2", "month-3", "month-4", "month-5", "month-6"] as const;
const summaryReportColumn = z.enum(FG_STOCK_SUMMARY_REPORT_COLUMN_KEYS);
const summaryReportQuery = z.object({
  search: QueryFGStockSummarySchema.shape.search,
  sortBy: QueryFGStockSummarySchema.shape.sortBy,
  sortOrder: QueryFGStockSummarySchema.shape.sortOrder,
  period_month: PeriodMonthSchema.optional(),
  period_month_to: PeriodMonthSchema.optional(),
}).strict().superRefine((query, context) => {
  if (query.period_month && query.period_month_to && query.period_month > query.period_month_to) context.addIssue({ code: "custom", path: ["period_month_to"], message: "End period must not precede start period" });
});
export const RequestFGStockSummaryReportSchema = createReportRequestSchema(z.string().trim().min(1), summaryReportQuery, summaryReportColumn);
export type RequestFGStockSummaryReportDTO = z.input<typeof RequestFGStockSummaryReportSchema>;
export const ResponseFGStockSummaryReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: summaryReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
  periods: z.array(PeriodMonthSchema).max(7),
}).superRefine((report, context) => {
  if (new Set(report.periods).size !== report.periods.length) context.addIssue({ code: "custom", path: ["periods"], message: "Periods must be unique" });
  report.columns.forEach((column, index) => {
    if (!summaryReportColumn.safeParse(column.key).success || (column.key.startsWith("month-") && Number(column.key.slice(6)) >= report.periods.length)) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown summary report column" });
  });
});
export type ResponseFGStockSummaryReportDTO = z.infer<typeof ResponseFGStockSummaryReportSchema>;
