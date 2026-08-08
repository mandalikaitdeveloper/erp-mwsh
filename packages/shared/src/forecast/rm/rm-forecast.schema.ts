import { z } from "zod";
import {
  ForecastModelEnumSchema,
  ForecastStatusEnumSchema,
  ForecastTrendEnumSchema,
} from "../../enums.js";

export const RequestForecastRmSchema = z.object({
  rm_slug: z.string().trim().min(1).max(150).optional(),
  rm_slugs: z.array(z.string().trim().min(1).max(150)).min(1).max(500).optional(),
  start_month: z.coerce.number().int().min(1).max(12).optional(),
  start_year: z.coerce.number().int().min(2000).max(2100).optional(),
  horizon: z.coerce.number().int().min(1).max(12).optional(),
  model_used: ForecastModelEnumSchema.optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  final_forecast: z.coerce.number().min(0).optional(),
  additional_ratio: z.coerce.number().min(-100).max(999.99).optional(),
  add_ss_ratio: z.coerce.number().min(-100).max(999.99).optional(),
});
export type RequestForecastRmDTO = z.input<typeof RequestForecastRmSchema>;

export const QueryForecastRmSchema = z.object({
  search: z.string().trim().max(100).transform((value) => value || undefined).optional(),
  status: ForecastStatusEnumSchema.optional(),
  sortBy: z.enum(["code", "need_produce"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  page: z.coerce.number().int().positive().optional(),
  take: z.coerce.number().int().positive().max(500).optional(),
  horizon: z.coerce.number().int().min(1).max(12).optional(),
  start_month: z.coerce.number().int().min(1).max(12).optional(),
  start_year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  recipe_sales_months: z.coerce.number().int().min(1).max(12).optional(),
  recipe_horizon_months: z.coerce.number().int().min(1).max(12).optional(),
});
export type QueryForecastRmDTO = z.input<typeof QueryForecastRmSchema>;

export const ParamForecastRmSchema = z.object({
  rm_slug: z.string().trim().min(1).max(150),
});
export type ParamForecastRmDTO = z.input<typeof ParamForecastRmSchema>;

const forecastRmSalesHistorySchema = z.object({
  month: z.number(),
  year: z.number(),
  actual_sales: z.number(),
});

const forecastRmMonthlyDataSchema = z.object({
  month: z.number(),
  year: z.number(),
  base_forecast: z.number(),
  final_forecast: z.number().nullable(),
  trend: ForecastTrendEnumSchema,
  status: ForecastStatusEnumSchema.nullable(),
  is_actionable: z.boolean(),
  additional_ratio: z.number(),
  safety_stock_ratio: z.number(),
  add_ss_ratio: z.number(),
  system_ratio: z.number(),
  model_used: ForecastModelEnumSchema.nullable(),
  actual_sales: z.number().nullable(),
});

const forecastRmSafetyStockSummarySchema = z.object({
  safety_stock_quantity: z.number().nullable(),
  safety_stock_ratio: z.number().nullable(),
  mean_absolute_error: z.number().nullable(),
  last_updated: z.coerce.date().nullable(),
});

export const ResponseForecastRmSchema = z.object({
  rm_slug: z.string().trim().min(1).max(150),
  rm_code: z.string().nullable(),
  rm_name: z.string(),
  z_value: z.number(),
  lead_time: z.number().nullable(),
  current_stock: z.number(),
  need_produce: z.number(),
  total_forecast: z.number(),
  safety_stock: z.number(),
  total_demand: z.number(),
  add_ss_ratio: z.number(),
  sales_history: z.array(forecastRmSalesHistorySchema).length(3),
  monthly_data: z.array(forecastRmMonthlyDataSchema),
  safety_stock_summary: forecastRmSafetyStockSummarySchema.nullable(),
  recipe_forecast_needed: z.number(),
  recipe_recommendation_qty: z.number(),
  recipe_safety_stock_avg: z.number(),
  recipe_source_fg_count: z.number().int().nonnegative(),
});
export type ResponseForecastRmDTO = z.infer<typeof ResponseForecastRmSchema>;

export const ResponseForecastRmRunSchema = z.object({
  message: z.string(),
  processed_rm_count: z.number().int().nonnegative(),
  processed_record_count: z.number().int().nonnegative(),
  skipped_rm_count: z.number().int().nonnegative(),
  skipped_rms: z.array(z.string()),
});
export type ResponseForecastRmRunDTO = z.infer<typeof ResponseForecastRmRunSchema>;

export const ResponseForecastRmRunEnqueueSchema = z.object({
  jobId: z.string().min(1),
  state: z.literal("queued"),
});
export type ResponseForecastRmRunEnqueueDTO = z.infer<typeof ResponseForecastRmRunEnqueueSchema>;

export const ResponseForecastRmRunStatusSchema = z.object({
  jobId: z.string().min(1),
  state: z.enum(["queued", "active", "completed", "failed"]),
  progress: z.object({
    processed_rm_count: z.number().int().nonnegative(),
    processed_record_count: z.number().int().nonnegative(),
  }),
  result: ResponseForecastRmRunSchema.optional(),
  error: z.string().min(1).optional(),
});
export type ResponseForecastRmRunStatusDTO = z.infer<typeof ResponseForecastRmRunStatusSchema>;

export const ResponseForecastRmMutationSchema = z.object({ message: z.string() });
export type ResponseForecastRmMutationDTO = z.infer<typeof ResponseForecastRmMutationSchema>;

export const ResponseForecastRmCountSchema = z.object({ count: z.number().int().nonnegative() });
export type ResponseForecastRmCountDTO = z.infer<typeof ResponseForecastRmCountSchema>;

export const ResponseForecastRmResetSchema = z.object({
  forecast: z.number().int().nonnegative(),
  safety_stock: z.number().int().nonnegative(),
  skipped_count: z.number().int().nonnegative(),
});
export type ResponseForecastRmResetDTO = z.infer<typeof ResponseForecastRmResetSchema>;
