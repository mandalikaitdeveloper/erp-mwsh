import { z } from "zod";
import { ForecastMethodEnumSchema, ForecastAutoMetricEnumSchema } from "../../enums.js";

export const RequestForecastSettingSchema = z.object({
  forecast_method: ForecastMethodEnumSchema,
  use_lead_time: z.boolean(),
  sales_history_months: z.coerce.number().int().min(1).max(12),
  safety_window_months: z.coerce.number().int().min(1).max(12),
  fg_forecast_active: z.boolean().default(true),
  auto_selection_metric: ForecastAutoMetricEnumSchema.default("MAE"),
  auto_mape_threshold: z.coerce.number().min(0).max(999.99).nullable().default(null),
}).superRefine((data, ctx) => {
  if (data.auto_selection_metric !== "MAPE" && data.auto_mape_threshold !== null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "auto_mape_threshold harus null saat auto_selection_metric bukan MAPE",
      path: ["auto_mape_threshold"],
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
  auto_selection_metric: ForecastAutoMetricEnumSchema,
  auto_mape_threshold: z.number().min(0).max(999.99).nullable(),
  updated_by: z.string().nullable(),
  updated_at: z.coerce.date(),
});
export type ResponseForecastSettingDTO = z.infer<typeof ResponseForecastSettingSchema>;
