import { z } from "zod";
import {
  ForecastExportModeEnumSchema,
  ForecastModelEnumSchema,
  ForecastRunModelEnumSchema,
  ForecastStatusEnumSchema,
  ForecastTrendEnumSchema,
} from "../enums.js";
import { zDate, zQueryBool, zQueryNumber } from "../lib/boundary.js";
import { ResponseForecastGroupMembershipSchema } from "./settings/group.schema.js";
import { isForecastReportColumnId } from "./forecast-report.js";
import { ForecastHistoryContextSchema } from "./history/history-meta.schema.js";

const Decimal18x2Schema = z.number()
  .finite()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER / 100)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, {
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

export const QueryForecastSchema = z.object({
  search: z
    .string()
    .trim()
    .max(100)
    .transform((value) => value || undefined)
    .optional(),
  status: ForecastStatusEnumSchema.optional(),
  sortBy: z.enum(["code", "need_produce"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).optional(),
  horizon: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  is_others: zQueryBool.optional(),
  export_mode: ForecastExportModeEnumSchema.optional(),
  export_columns: z.string().max(500).refine((value) => {
    const ids = value.split(",");
    return ids.length > 0 && ids.every(isForecastReportColumnId) && new Set(ids).size === ids.length;
  }, "Kolom export tidak valid atau duplikat").optional(),
});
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
  z_value: z.number(),
  lead_time: z.number(),
  current_stock: z.number(),
  need_produce: z.number(),
  total_forecast: z.number(),
  safety_stock: z.number(),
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
  sales_history: z.array(forecastSalesHistorySchema).min(1).max(12),
  monthly_data: z.array(forecastMonthlyDataSchema),
  safety_stock_summary: forecastSafetyStockSummarySchema.nullable(),
  // Additive optional archive metadata. Absent for ordinary live reads.
  history: ForecastHistoryContextSchema.optional(),
});
export type ResponseForecastDTO = z.infer<typeof ResponseForecastSchema>;

export const ResponseForecastListSchema = z.object({
  items: ResponseForecastSchema.array(),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryForecastSchema,
  period_finalized: z.boolean().optional(),
  history: ForecastHistoryContextSchema.optional(),
});
export type ResponseForecastListDTO = z.infer<typeof ResponseForecastListSchema>;


export const ForecastSkipReasonEnumSchema = z.enum([
  "NO_ANCHOR_ISSUANCE",
  "SYSTEM_RATIO_OUT_OF_RANGE",
  "GROWTH_NOT_CONFIGURED",
  "NO_SALES_HISTORY",
  "NO_FORECAST_ROLE",
  "NO_POOL_SOURCE",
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
  history: ForecastHistoryContextSchema.optional(),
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
