import { z } from "zod";
import { ForecastMethodEnumSchema, ForecastAutoMetricEnumSchema } from "../../enums.js";
import { zDate } from "../../lib/boundary.js";
import { SAFETY_STOCK_SERVICE_LEVELS } from "../../outlet/safety-stock/safety-stock.schema.js";

/** Service level (%) for Outlet Safety Stock inside Forecast; maps to Z via SAFETY_STOCK_Z_BY_LEVEL. */
export const OutletServiceLevelSchema = z.number()
  .refine((value) => (SAFETY_STOCK_SERVICE_LEVELS as readonly number[]).includes(value), "Target layanan Outlet tidak tersedia");
export type OutletServiceLevelDTO = z.infer<typeof OutletServiceLevelSchema>;

export const RequestForecastSettingSchema = z.object({
  forecast_method: ForecastMethodEnumSchema,
  use_lead_time: z.boolean(),
  sales_history_months: z.number().int().min(1).max(12),
  safety_window_months: z.number().int().min(1).max(12),
  fg_forecast_active: z.boolean().default(true),
  outlet_service_level: OutletServiceLevelSchema.default(80),
  auto_selection_metric: ForecastAutoMetricEnumSchema.default("MAE"),
  auto_mape_threshold: z.number().min(0).max(999.99).nullable().default(null),
}).superRefine((data, ctx) => {
  if (data.fg_forecast_active && data.auto_mape_threshold !== null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "auto_mape_threshold harus null saat FG forecast aktif",
      path: ["auto_mape_threshold"],
    });
  }
  if (data.forecast_method === "PERCENTAGE" && !data.fg_forecast_active) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Mode Percentage hanya dapat dipakai saat FG Forecast aktif",
      path: ["forecast_method"],
    });
  }
});
export type RequestForecastSettingDTO = z.input<typeof RequestForecastSettingSchema>;

export const ResponseForecastSettingSchema = z.object({
  forecast_method: ForecastMethodEnumSchema,
  use_lead_time: z.boolean(),
  sales_history_months: z.number().int().min(1).max(12),
  safety_window_months: z.number().int().min(1).max(12),
  fg_forecast_active: z.boolean(),
  outlet_service_level: OutletServiceLevelSchema,
  auto_selection_metric: ForecastAutoMetricEnumSchema,
  auto_mape_threshold: z.number().min(0).max(999.99).nullable(),
  updated_by: z.string().nullable(),
  updated_at: zDate,
});
export type ResponseForecastSettingDTO = z.infer<typeof ResponseForecastSettingSchema>;
