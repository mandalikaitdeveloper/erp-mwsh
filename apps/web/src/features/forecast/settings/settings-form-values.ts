import {
  FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
  WAREHOUSE_SAFETY_DEFAULTS,
  type RequestForecastSettingDTO,
  type ResponseForecastSettingDTO,
  type WarehouseSafetyDTO,
} from "@erp/shared/forecast/settings/settings.schema";

// Lock window only (api.md → Contract phases, phase 2): a response without `warehouse_safety` gives the
// old percentage to both scopes and the window and months from the defaults, so a save never writes 0
// over the backfill. T24 removes this fallback.
function warehouseSafetyValues(setting: ResponseForecastSettingDTO): WarehouseSafetyDTO {
  if (setting.warehouse_safety) return setting.warehouse_safety;
  const percentage = setting.warehouse_safety_stock_percentage;
  return {
    top6: { ...WAREHOUSE_SAFETY_DEFAULTS.top6, percentage },
    others: { ...WAREHOUSE_SAFETY_DEFAULTS.others, percentage },
  };
}

/** Form values of the global settings panel, read from the settings response. */
export function settingValues(setting: ResponseForecastSettingDTO): RequestForecastSettingDTO {
  return {
    sales_history_months: setting.sales_history_months,
    safety_window_months: setting.safety_window_months,
    use_lead_time: setting.use_lead_time,
    forecast_method: setting.forecast_method,
    fg_forecast_active: setting.fg_forecast_active,
    outlet_service_level: setting.outlet_service_level,
    warehouse_safety: warehouseSafetyValues(setting),
    auto_selection_metric: setting.auto_selection_metric,
    auto_mape_threshold: setting.auto_mape_threshold,
    // A response without the margin reads as the default; the form always sends it (BR8).
    auto_switch_margin:
      setting.auto_switch_margin ?? FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
  };
}
