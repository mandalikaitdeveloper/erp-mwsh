import { z } from "zod";
import {
  ForecastModelEnumSchema,
  ForecastStatusEnumSchema,
  ForecastTrendEnumSchema,
} from "../enums.js";

export const RequestForecastSchema = z.object({
  fg_slug: z.string().trim().min(1).max(150).optional(),
  fg_slugs: z
    .array(z.string().trim().min(1).max(150))
    .min(1)
    .max(500)
    .optional(),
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
  page: z.coerce.number().int().positive().optional(),
  take: z.coerce.number().int().positive().max(500).optional(),
  horizon: z.coerce.number().int().min(1).max(12).optional(),
  start_month: z.coerce.number().int().min(1).max(12).optional(),
  start_year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});
export type QueryForecastDTO = z.input<typeof QueryForecastSchema>;

export const ParamForecastSchema = z.object({
  fg_slug: z.string().trim().min(1).max(150),
});
export type ParamForecastDTO = z.input<typeof ParamForecastSchema>;

export const RequestForecastSettingSchema = z.object({
  use_lead_time: z.boolean(),
});
export type RequestForecastSettingDTO = z.input<
  typeof RequestForecastSettingSchema
>;
export const ResponseForecastSettingSchema = z.object({
  use_lead_time: z.boolean(),
  updated_by: z.string().nullable(),
  updated_at: z.coerce.date(),
});
export type ResponseForecastSettingDTO = z.infer<
  typeof ResponseForecastSettingSchema
>;

const forecastSalesHistorySchema = z.object({
  month: z.number(),
  year: z.number(),
  actual_sales: z.number(),
});

const forecastMonthlyDataSchema = z.object({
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

const forecastSafetyStockSummarySchema = z.object({
  safety_stock_quantity: z.number().nullable(),
  safety_stock_ratio: z.number().nullable(),
  mean_absolute_error: z.number().nullable(),
  last_updated: z.coerce.date().nullable(),
});

export const ResponseForecastSchema = z.object({
  fg_slug: z.string().trim().min(1).max(150),
  fg_code: z.string().nullable(),
  fg_name: z.string(),
  z_value: z.number(),
  lead_time: z.number(),
  current_stock: z.number(),
  need_produce: z.number(),
  total_forecast: z.number(),
  safety_stock: z.number(),
  total_demand: z.number(),
  add_ss_ratio: z.number(),
  sales_history: z.array(forecastSalesHistorySchema).length(3),
  monthly_data: z.array(forecastMonthlyDataSchema),
  safety_stock_summary: forecastSafetyStockSummarySchema.nullable(),
});
export type ResponseForecastDTO = z.infer<typeof ResponseForecastSchema>;

export const ResponseForecastRunSchema = z.object({
  message: z.string(),
  processed_fg_count: z.number().int().nonnegative(),
  processed_record_count: z.number().int().nonnegative(),
  skipped_fg_count: z.number().int().nonnegative(),
  skipped_fgs: z.array(z.string()),
});
export type ResponseForecastRunDTO = z.infer<typeof ResponseForecastRunSchema>;

export const ResponseForecastRunEnqueueSchema = z.object({
  jobId: z.string().min(1),
  state: z.literal("queued"),
});
export type ResponseForecastRunEnqueueDTO = z.infer<
  typeof ResponseForecastRunEnqueueSchema
>;

export const ResponseForecastRunStatusSchema = z.object({
  jobId: z.string().min(1),
  state: z.enum(["queued", "active", "completed", "failed"]),
  progress: z.object({
    processed_fg_count: z.number().int().nonnegative(),
    processed_record_count: z.number().int().nonnegative(),
  }),
  result: ResponseForecastRunSchema.optional(),
  error: z.string().min(1).optional(),
});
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
