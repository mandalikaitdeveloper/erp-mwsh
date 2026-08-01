import { z } from "zod";
import { ForecastMethodEnumSchema } from "../../enums.js";

export const RequestForecastSettingSchema = z.object({
  forecast_method: z.literal("MODEL"),
  use_lead_time: z.boolean(),
  sales_history_months: z.coerce.number().int().min(1).max(12),
  safety_window_months: z.coerce.number().int().min(1).max(12),
});
export type RequestForecastSettingDTO = z.input<typeof RequestForecastSettingSchema>;

export const ResponseForecastSettingSchema = z.object({
  forecast_method: ForecastMethodEnumSchema,
  use_lead_time: z.boolean(),
  sales_history_months: z.number().int().min(1).max(12),
  safety_window_months: z.number().int().min(1).max(12),
  updated_by: z.string().nullable(),
  updated_at: z.coerce.date(),
});
export type ResponseForecastSettingDTO = z.infer<typeof ResponseForecastSettingSchema>;

export const QueryForecastSettingsSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
});
export type QueryForecastSettingsDTO = z.input<typeof QueryForecastSettingsSchema>;
