import { z } from "zod";
import { FORECAST_MODEL, FORECAST_STATUS, FORECAST_TREND } from "../enums.js";

export const ForecastModelKeySchema = z.enum(FORECAST_MODEL);
export const ForecastStatusSchema = z.enum(FORECAST_STATUS);
export const ForecastTrendSchema = z.enum(FORECAST_TREND);

// ─── Run ────────────────────────────────────────────────────────────────────

export const RunForecastRequestSchema = z.object({
  fg_id: z.string().uuid().optional(),
  start_month: z.coerce.number().int().min(1).max(12),
  start_year: z.coerce.number().int().min(2000).max(2100),
  horizon: z.coerce.number().int().min(1).max(12).default(12),
  model_used: ForecastModelKeySchema.default("AUTO"),
});

// ─── Query / Param ──────────────────────────────────────────────────────────

export const QueryForecastSchema = z.object({
  search: z.string().optional(),
  status: ForecastStatusSchema.optional(),
  sortBy: z.enum(["code", "need_produce"]).default("code"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
  page: z.coerce.number().int().positive().default(1),
  take: z.coerce.number().int().positive().max(500).default(25),
  horizon: z.coerce.number().int().min(1).max(12).default(12),
  start_month: z.coerce.number().int().min(1).max(12).optional(),
  start_year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export const ParamForecastSchema = z.object({ fg_id: z.string().uuid() });

// ─── Finalize / Delete-by-period ────────────────────────────────────────────

export const FinalizeForecastRequestSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
});

export const DeleteForecastByPeriodQuerySchema = FinalizeForecastRequestSchema;

export const DetailForecastQuerySchema = FinalizeForecastRequestSchema;

// ─── Manual override ────────────────────────────────────────────────────────

export const UpdateManualForecastRequestSchema = z.object({
  fg_id: z.string().uuid(),
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  final_forecast: z.coerce.number().min(0).optional(),
  additional_ratio: z.coerce.number().optional(),
});

export const UpsertSafetyRatioRequestSchema = z.object({
  fg_id: z.string().uuid(),
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  add_ss_ratio: z.coerce.number(),
});

// ─── Settings ────────────────────────────────────────────────────────────────

export const ForecastSettingRequestSchema = z.object({ use_lead_time: z.boolean() });

export const ForecastSettingResponseSchema = ForecastSettingRequestSchema.extend({
  updated_by: z.string().nullable(),
  updated_at: z.coerce.date(),
});

// ─── Response ────────────────────────────────────────────────────────────────

export const ForecastMonthlyDataSchema = z.object({
  month: z.number(),
  year: z.number(),
  base_forecast: z.number(),
  final_forecast: z.number().nullable(),
  trend: ForecastTrendSchema,
  status: ForecastStatusSchema.nullable(),
  is_actionable: z.boolean(),
  additional_ratio: z.number(),
  system_ratio: z.number(),
  model_used: z.string().nullable(),
  actual_sales: z.number().nullable(),
});

export const ForecastSafetyStockSummarySchema = z.object({
  safety_stock_quantity: z.number().nullable(),
  safety_stock_ratio: z.number().nullable(),
  mean_absolute_error: z.number().nullable(),
  last_updated: z.coerce.date().nullable(),
});

export const ResponseForecastSchema = z.object({
  fg_id: z.string(),
  fg_code: z.string().nullable(),
  fg_name: z.string(),
  z_value: z.number(),
  lead_time: z.number(),
  current_stock: z.number(),
  need_produce: z.number(),
  total_forecast: z.number(),
  safety_stock: z.number(),
  total_demand: z.number(),
  monthly_data: z.array(ForecastMonthlyDataSchema),
  safety_stock_summary: ForecastSafetyStockSummarySchema.nullable(),
});

// ─── DTOs ────────────────────────────────────────────────────────────────────

export type RunForecastRequestDTO = z.input<typeof RunForecastRequestSchema>;
export type QueryForecastDTO = z.input<typeof QueryForecastSchema>;
export type ParamForecastDTO = z.input<typeof ParamForecastSchema>;
export type FinalizeForecastRequestDTO = z.input<typeof FinalizeForecastRequestSchema>;
export type DeleteForecastByPeriodQueryDTO = z.input<typeof DeleteForecastByPeriodQuerySchema>;
export type DetailForecastQueryDTO = z.input<typeof DetailForecastQuerySchema>;
export type UpdateManualForecastRequestDTO = z.input<typeof UpdateManualForecastRequestSchema>;
export type UpsertSafetyRatioRequestDTO = z.input<typeof UpsertSafetyRatioRequestSchema>;
export type ForecastSettingRequestDTO = z.input<typeof ForecastSettingRequestSchema>;
export type ForecastSettingResponseDTO = z.infer<typeof ForecastSettingResponseSchema>;
export type ResponseForecastDTO = z.infer<typeof ResponseForecastSchema>;
