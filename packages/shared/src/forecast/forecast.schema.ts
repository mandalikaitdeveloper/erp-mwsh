import { createReportRequestSchema, ResponseTableReportSchema, type ResponseTableReportDTO } from "../report/report.schema.js";
import { isForecastPeriodRangeValid, FORECAST_PERIOD_RANGE_ERROR } from "./forecast-period.js";
import { z } from "zod";
import { validateForecastModelProjection } from "./model-label.js";
import {
  ForecastExportModeEnumSchema,
  ForecastModelEnumSchema,
  GenderEnumSchema,
  ForecastRunModelEnumSchema,
  ForecastStatusEnumSchema,
  ForecastTrendEnumSchema,
} from "../enums.js";
import { zDate, zQueryBool, zQueryNumber, withListWindow } from "../lib/boundary.js";
import { hasMaxDecimals } from "../lib/decimal.js";
import { ResponseForecastGroupMembershipSchema } from "./settings/group.schema.js";
import { FORECAST_REPORT_COLUMN_IDS, isForecastReportColumnId } from "./forecast-report.js";

const Decimal18x2Schema = z.number()
  .finite()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER / 100)
  .refine(hasMaxDecimals(2), {
    message: "Maksimal 2 angka desimal",
  });

export const RequestForecastSchema = z.object({
  fg_slug: z.string().trim().min(1).max(150).optional(),
  fg_slugs: z
    .array(z.string().trim().min(1).max(150))
    .min(1)
    .max(500)
    .optional(),
  start_month: z.number().int().min(1).max(12).optional(),
  start_year: z.number().int().min(2000).max(2100).optional(),
  horizon: z.number().int().min(1).max(12).optional(),
  model_used: ForecastRunModelEnumSchema.optional(),
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
  final_forecast: Decimal18x2Schema.optional(),
  additional_ratio: z.number().min(-100).max(999.99).optional(),
  add_ss_ratio: z.number().min(-100).max(999.99).optional(),
  safety_percentage: z.number().min(0).max(999.99).optional(),
});
export type RequestForecastDTO = z.input<typeof RequestForecastSchema>;

// Unrefined fields: derive `.pick`, `.omit`, or `.partial` from this object (ADR 0013).
export const QueryForecastFieldsSchema = z.object({
  search: z
    .string()
    .trim()
    .max(100)
    .transform((value) => value || undefined)
    .optional(),
  status: ForecastStatusEnumSchema.optional(),
  // Product filters (Filter dialog); mirror QueryFGSchema shapes.
  category_slug: z.string({ message: "Kategori tidak valid" }).trim().min(1, "Kategori tidak valid").max(100, "Kategori maksimal 100 karakter").optional(),
  size: zQueryNumber.pipe(z.number().int("Ukuran wajib bilangan bulat").positive("Ukuran harus lebih besar dari 0")).optional(),
  gender: GenderEnumSchema.optional(),
  sortBy: z.enum(["code", "need_produce"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).optional(),
  horizon: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  // Reports and exports only: the Sales History months the screen shows (display filter of
  // Forecast FG). Absent → the months of Forecast Settings. Never changes a calculation.
  sales_history_view: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  is_others: zQueryBool.optional(),
  // Temporary Forecast FG view (Sementara): no Safety Stock Toko and Gudang, and the Top 6 safety boost on read.
  temporary_view: zQueryBool.optional(),
  export_mode: ForecastExportModeEnumSchema.optional(),
  export_columns: z.string().max(500).refine((value) => {
    const ids = value.split(",");
    return ids.length > 0 && ids.every(isForecastReportColumnId) && new Set(ids).size === ids.length;
  }, "Kolom export tidak valid atau duplikat").optional(),
});
export type QueryForecastFieldsDTO = z.infer<typeof QueryForecastFieldsSchema>;
export const QueryForecastSchema = withListWindow(QueryForecastFieldsSchema, { defaultTake: 25 });
export type QueryForecastDTO = z.infer<typeof QueryForecastSchema>;

export const ParamForecastSchema = z.object({
  fg_slug: z.string().trim().min(1).max(150),
});
export type ParamForecastDTO = z.infer<typeof ParamForecastSchema>;



const forecastSalesHistorySchema = z.object({
  month: z.number(),
  year: z.number(),
  actual_sales: z.number(),
});

const forecastMonthlyDataSchema = z.object({
  month: z.number(),
  year: z.number(),
  base_forecast: z.number(),
  gross_forecast: z.number().finite().nullable(),
  // Safety Stock Toko + Gudang inside gross_forecast. Only M1 holds a value above 0; absent reads as 0.
  safety_addition: z.number().finite().nonnegative().optional(),
  final_forecast: z.number().nullable(),
  trend: ForecastTrendEnumSchema,
  status: ForecastStatusEnumSchema.nullable(),
  is_actionable: z.boolean(),
  additional_ratio: z.number(),
  safety_stock_ratio: z.number(),
  add_ss_ratio: z.number(),
  system_ratio: z.number(),
  model_used: ForecastModelEnumSchema.nullable(),
  mape: z.number().nonnegative().nullable(),
  actual_sales: z.number().nullable(),
});

const forecastSafetyStockSummarySchema = z.object({
  safety_stock_quantity: z.number().nullable(),
  safety_stock_ratio: z.number().nullable(),
  mean_absolute_error: z.number().nullable(),
  last_updated: zDate.nullable(),
});

export const ResponseForecastSchema = z.object({
  fg_slug: z.string().trim().min(1).max(150),
  fg_code: z.string().nullable(),
  fg_name: z.string(),
  fg_category: z.string().nullable(),
  fg_size: z.number().int().nonnegative().nullable(),
  fg_unit: z.string().nullable(),
  forecast_group: ResponseForecastGroupMembershipSchema.nullable(),
  // Position of the group by sales M−1 (BR1, BR2). Optional: the lock adds response fields as optional (L212).
  forecast_group_rank: z.number().int().positive().nullable().optional(),
  z_value: z.number(),
  lead_time: z.number(),
  current_stock: z.number(),
  need_produce: z.number(),
  total_forecast: z.number(),
  safety_stock: z.number(),
  safety_stock_outlet: z.number().int().nonnegative().default(0),
  // Safety Stock Gudang = ROUND(Sales M−1 × percentage ÷ 100). Like Toko, it is inside gross M1.
  safety_stock_warehouse: z.number().int().nonnegative().default(0),
  safety_stock_warehouse_percentage: z.number().int().min(0).max(70).default(0),
  total_demand: z.number(),
  stock_surplus: z.number().finite().nonnegative(),
  stock_covered_until: z
    .object({ month: z.number().int().min(1).max(12), year: z.number().int() })
    .nullable(),
  add_ss_ratio: z.number(),
  safety_percentage: z.number().min(0).max(999.99),
  percentage_snapshot_available: z.boolean().optional(),
  distribution_percentage: z.number().finite().min(0).max(999.99),
  reference_distribution_percentage: z.number().finite().min(0).max(999.99).nullable(),
  mape: z.number().nonnegative().nullable(),
  // The list and the detail return 13 months (M−13 to M−1) so the screen can filter and show MoM.
  sales_history: z.array(forecastSalesHistorySchema).min(1).max(13),
  monthly_data: z.array(forecastMonthlyDataSchema),
  safety_stock_summary: forecastSafetyStockSummarySchema.nullable(),
});
export type ResponseForecastDTO = z.infer<typeof ResponseForecastSchema>;

export const ResponseForecastListSchema = z.object({
  items: ResponseForecastSchema.array(),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryForecastSchema,
  period_finalized: z.boolean().optional(),
});
export type ResponseForecastListDTO = z.infer<typeof ResponseForecastListSchema>;


export const ForecastSkipReasonEnumSchema = z.enum([
  "NO_ANCHOR_ISSUANCE",
  "SYSTEM_RATIO_OUT_OF_RANGE",
  "GROWTH_NOT_CONFIGURED",
  "NO_SALES_HISTORY",
  "NO_FORECAST_ROLE",
  "NO_POOL_SOURCE",
  "FG_NOT_ELIGIBLE",
]);
export type ForecastSkipReasonEnumDTO = z.infer<typeof ForecastSkipReasonEnumSchema>;

export const ResponseForecastRunSchema = z.object({
  message: z.string(),
  processed_fg_count: z.number().int().nonnegative(),
  processed_record_count: z.number().int().nonnegative(),
  skipped_fg_count: z.number().int().nonnegative(),
  skipped_fgs: z.array(z.string()),
  // Additive: per-FG skip reasons. Optional so existing responses still parse.
  skipped_details: z
    .array(
      z.object({
        fg: z.string(),
        reason: ForecastSkipReasonEnumSchema,
      }),
    )
    .optional(),
});
export type ResponseForecastRunDTO = z.infer<typeof ResponseForecastRunSchema>;

export const ResponseForecastRunEnqueueSchema = z.object({
  jobId: z.string().min(1),
  state: z.literal("queued"),
});
export type ResponseForecastRunEnqueueDTO = z.infer<
  typeof ResponseForecastRunEnqueueSchema
>;

const forecastRunProgressSchema = z.object({
    processed_fg_count: z.number().int().nonnegative(),
    processed_record_count: z.number().int().nonnegative(),
});
export const ResponseForecastRunStatusSchema = z.discriminatedUnion("state", [
  z.object({ jobId: z.string().min(1), state: z.literal("queued"), progress: forecastRunProgressSchema }),
  z.object({ jobId: z.string().min(1), state: z.literal("active"), progress: forecastRunProgressSchema }),
  z.object({ jobId: z.string().min(1), state: z.literal("completed"), progress: forecastRunProgressSchema, result: ResponseForecastRunSchema }),
  z.object({ jobId: z.string().min(1), state: z.literal("failed"), progress: forecastRunProgressSchema, error: z.string().min(1) }),
]);
export type ResponseForecastRunStatusDTO = z.infer<
  typeof ResponseForecastRunStatusSchema
>;

export const ResponseForecastMutationSchema = z.object({ message: z.string() });
export type ResponseForecastMutationDTO = z.infer<
  typeof ResponseForecastMutationSchema
>;

export const ResponseForecastCountSchema = z.object({
  count: z.number().int().nonnegative(),
});
export type ResponseForecastCountDTO = z.infer<
  typeof ResponseForecastCountSchema
>;

export const ResponseForecastResetSchema = z.object({
  forecast: z.number().int().nonnegative(),
  safety_stock: z.number().int().nonnegative(),
  skipped_count: z.number().int().nonnegative(),
});
export type ResponseForecastResetDTO = z.infer<
  typeof ResponseForecastResetSchema
>;

const forecastReportPeriod = z.object({ month: z.number().int().min(1).max(12), year: z.number().int().min(2000).max(2100) }).strict();
const forecastReportColumn = z.union([
  z.enum(FORECAST_REPORT_COLUMN_IDS),
  z.literal("safety_stock_ratio"),
  z.templateLiteral([z.enum(["sales-history", "forecast-values"]), ":", z.number(), ":", z.number()])
    .refine(key => /^(sales-history:(1999|20[0-9]{2}|2100)|forecast-values:(20[0-9]{2}|2100)):([1-9]|1[0-2])$/.test(key), "Invalid forecast period column"),
]);
const forecastReportQuery = z.object({
  search: QueryForecastSchema.shape.search,
  status: QueryForecastSchema.shape.status,
  category_slug: QueryForecastSchema.shape.category_slug,
  size: z.number().int().positive().optional(),
  gender: QueryForecastSchema.shape.gender,
  sortBy: QueryForecastSchema.shape.sortBy,
  sortOrder: QueryForecastSchema.shape.sortOrder,
  horizon: z.number().int().min(1).max(12).optional(),
  sales_history_view: z.number().int().min(1).max(12).optional(),
  start_month: z.number().int().min(1).max(12).optional(),
  start_year: z.number().int().min(2000).max(2100).optional(),
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
  is_others: z.boolean().optional(),
  temporary_view: z.boolean().optional(),
  export_mode: QueryForecastSchema.shape.export_mode,
}).strict().superRefine((query, context) => {
  const year = query.start_year ?? query.year;
  const month = query.start_month ?? query.month;
  if (year !== undefined && month !== undefined && !isForecastPeriodRangeValid(year, month, query.horizon ?? 4)) {
    context.addIssue({ code: "custom", path: ["horizon"], message: FORECAST_PERIOD_RANGE_ERROR });
  }
});
export const RequestForecastReportSchema = createReportRequestSchema(z.string().trim().min(1).max(150), forecastReportQuery, forecastReportColumn);
export type RequestForecastReportDTO = z.input<typeof RequestForecastReportSchema>;

const forecastGroupPrintColumn = z.enum(["forecast_group_id", "forecast_group_name", "forecast_group_rank"]);
const forecastPrintReportColumn = z.union([forecastReportColumn, z.literal("model_used"), forecastGroupPrintColumn]);
export const RequestForecastPrintReportSchema = createReportRequestSchema(z.string().trim().min(1).max(150), forecastReportQuery, forecastPrintReportColumn)
  .refine(({ columns }) => !columns?.includes("model_used") || columns.includes("fg_name"), {
    path: ["columns"],
    message: "Model requires the name column",
  })
  .refine(({ columns }) => !columns?.some(column => forecastGroupPrintColumn.safeParse(column).success) || columns.includes("fg_name"), {
    path: ["columns"],
    message: "Forecast group requires the name column",
  });
export type RequestForecastPrintReportDTO = z.input<typeof RequestForecastPrintReportSchema>;

export const RequestForecastOthersReportSchema = createReportRequestSchema(z.string().trim().min(1).max(150), forecastReportQuery, forecastReportColumn);
export type RequestForecastOthersReportDTO = z.input<typeof RequestForecastOthersReportSchema>;

const forecastTableReport = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: forecastPrintReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
  periods: z.array(forecastReportPeriod).max(12),
  history_periods: z.array(z.object({ month: z.number().int().min(1).max(12), year: z.number().int().min(1999).max(2100) }).strict()).max(12),
  fg_forecast_active: z.boolean().optional(),
  safety_window_months: z.number().int().min(1).max(12).optional(),
  export_mode: QueryForecastSchema.shape.export_mode,
}).superRefine((report, context) => {
  for (const [field, periods] of [["periods", report.periods], ["history_periods", report.history_periods]] as const) {
    if (new Set(periods.map(period => `${period.year}:${period.month}`)).size !== periods.length) context.addIssue({ code: "custom", path: [field], message: "Periods must be unique" });
  }
  const dynamic = new Set([
    ...report.periods.map(period => `forecast-values:${period.year}:${period.month}`),
    ...report.history_periods.map(period => `sales-history:${period.year}:${period.month}`),
  ]);
  report.columns.forEach((column, index) => {
    if (column.key.includes(":") && !dynamic.has(column.key)) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown forecast period column" });
  });
});
export const ResponseForecastReportSchema = forecastTableReport.safeExtend({
  columns: z.array(z.object({ key: forecastReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
});
export type ResponseForecastReportDTO = z.infer<typeof ResponseForecastReportSchema>;
const forecastGroupProjectionSchemas = [
  ["forecast_group_id", z.string().nullable()],
  ["forecast_group_name", z.string().nullable()],
  ["forecast_group_rank", z.number().int().positive().nullable()],
] as const;
function validateForecastGroupProjection(report: ResponseTableReportDTO, context: z.RefinementCtx): void {
  for (const [key, schema] of forecastGroupProjectionSchemas) {
    if (!report.columns.some(column => column.key === key)) continue;
    report.rows.forEach((row, index) => {
      if (!schema.safeParse(row[key]).success) context.addIssue({ code: "custom", path: ["rows", index, key], message: `Invalid ${key}` });
    });
  }
}
export const ResponseForecastPrintReportSchema = forecastTableReport
  .superRefine(validateForecastModelProjection)
  .superRefine(validateForecastGroupProjection);
export type ResponseForecastPrintReportDTO = z.infer<typeof ResponseForecastPrintReportSchema>;
export const ResponseForecastOthersReportSchema = ResponseForecastReportSchema;
export type ResponseForecastOthersReportDTO = z.infer<typeof ResponseForecastOthersReportSchema>;
