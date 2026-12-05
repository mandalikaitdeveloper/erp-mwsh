import { z } from "zod";
import { ForecastMethodEnumSchema, ForecastAutoMetricEnumSchema } from "../../enums.js";
import { zDate } from "../../lib/boundary.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import { SAFETY_STOCK_SERVICE_LEVELS } from "../../outlet/safety-stock/safety-stock.schema.js";

/** Service level (%) for Outlet Safety Stock inside Forecast; maps to Z via SAFETY_STOCK_Z_BY_LEVEL. */
export const OutletServiceLevelSchema = z.number()
  .refine((value) => (SAFETY_STOCK_SERVICE_LEVELS as readonly number[]).includes(value), "Target layanan Outlet tidak tersedia");
export type OutletServiceLevelDTO = z.infer<typeof OutletServiceLevelSchema>;

/** Safety Stock Gudang percentage of Sales M−1. 0 = off. Mirrors the CHECK on forecast_settings. */
export const WAREHOUSE_SAFETY_STOCK_PERCENTAGES = [0, 10, 20, 30, 40, 50, 60, 70] as const;
export const WarehouseSafetyStockPercentageSchema = z.number()
  .refine((value) => (WAREHOUSE_SAFETY_STOCK_PERCENTAGES as readonly number[]).includes(value), "Persentase Safety Stock Gudang tidak tersedia");
export type WarehouseSafetyStockPercentageDTO = z.infer<typeof WarehouseSafetyStockPercentageSchema>;

const warehouseSafetyMonths = z.number().int().min(1).max(12);

/** One warehouse safety stock scope. Mirrors the six CHECKs `fs_wsafety_*` on forecast_settings. */
export const WarehouseSafetyScopeSchema = z.object({
  percentage: WarehouseSafetyStockPercentageSchema,
  sales_window_months: warehouseSafetyMonths,
  application_months: warehouseSafetyMonths,
}).strict();
export type WarehouseSafetyScopeDTO = z.infer<typeof WarehouseSafetyScopeSchema>;

/** Scopes of the warehouse safety stock: Top 6 (group rank of Sales M-1) and Others (the UI calls it "Lainnya"). */
export const WarehouseSafetySchema = z.object({
  top6: WarehouseSafetyScopeSchema,
  others: WarehouseSafetyScopeSchema,
}).strict();
export type WarehouseSafetyDTO = z.infer<typeof WarehouseSafetySchema>;

/** Deploy defaults of the six scope columns (migration `forecast_warehouse_safety_scopes`). */
export const WAREHOUSE_SAFETY_DEFAULTS: WarehouseSafetyDTO = {
  top6: { percentage: 0, sales_window_months: 1, application_months: 6 },
  others: { percentage: 0, sales_window_months: 1, application_months: 3 },
};

/** Auto switch margin (percentage points) that the migration stores and the form shows by default (BR8). */
export const FORECAST_AUTO_SWITCH_MARGIN_DEFAULT = 2;
// Auto switch margin, 0 = off (BR6, BR8). Mirrors forecast_settings_auto_switch_margin_check; 2 decimals (AB2).
const autoSwitchMargin = z.number().min(0).max(100).refine(hasMaxDecimals(2), "Margin maksimal 2 angka desimal");

export const RequestForecastSettingSchema = z.object({
  forecast_method: ForecastMethodEnumSchema,
  use_lead_time: z.boolean(),
  sales_history_months: z.number().int().min(1).max(12),
  safety_window_months: z.number().int().min(1).max(12),
  fg_forecast_active: z.boolean().default(true),
  outlet_service_level: OutletServiceLevelSchema.default(80),
  warehouse_safety_stock_percentage: WarehouseSafetyStockPercentageSchema.default(0),
  // Additive, optional in the contract lock (L212); an absent value keeps the stored scopes.
  warehouse_safety: WarehouseSafetySchema.optional(),
  auto_selection_metric: ForecastAutoMetricEnumSchema.default("MAE"),
  auto_mape_threshold: z.number().min(0).max(999.99).nullable().default(null),
  // No default: an absent margin keeps the stored value (BR8, AC25).
  auto_switch_margin: autoSwitchMargin.optional(),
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

// Shared horizon of the Forecast FG page, the same for every viewer. Holders of
// `forecast:horizon-settings` change it; it has its own endpoint so the global settings form never moves it.
const fgHorizonMonths = z.number().int().min(1, "Horizon minimal 1 bulan").max(12, "Horizon maksimal 12 bulan");

export const RequestForecastHorizonSchema = z.object({
  fg_horizon_months: fgHorizonMonths,
}).strict();
export type RequestForecastHorizonDTO = z.input<typeof RequestForecastHorizonSchema>;

export const ResponseForecastSettingSchema = z.object({
  forecast_method: ForecastMethodEnumSchema,
  use_lead_time: z.boolean(),
  sales_history_months: z.number().int().min(1).max(12),
  safety_window_months: z.number().int().min(1).max(12),
  fg_forecast_active: z.boolean(),
  outlet_service_level: OutletServiceLevelSchema,
  warehouse_safety_stock_percentage: WarehouseSafetyStockPercentageSchema,
  // Additive, optional in the contract lock (L212); the server always fills it.
  warehouse_safety: WarehouseSafetySchema.optional(),
  fg_horizon_months: fgHorizonMonths,
  auto_selection_metric: ForecastAutoMetricEnumSchema,
  auto_mape_threshold: z.number().min(0).max(999.99).nullable(),
  // Additive, optional in the contract lock (L212); the server always fills it.
  auto_switch_margin: z.number().min(0).max(100).optional(),
  updated_by: z.string().nullable(),
  updated_at: zDate,
});
export type ResponseForecastSettingDTO = z.infer<typeof ResponseForecastSettingSchema>;
