import {
  FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
  type RequestForecastSettingDTO,
  type ResponseForecastSettingDTO,
} from "@erp/shared/forecast/settings/settings.schema";

/** Form values of the global settings panel, read from the settings response. */
export function settingValues(setting: ResponseForecastSettingDTO): RequestForecastSettingDTO {
  return {
    sales_history_months: setting.sales_history_months,
    safety_window_months: setting.safety_window_months,
    use_lead_time: setting.use_lead_time,
    forecast_method: setting.forecast_method,
    fg_forecast_active: setting.fg_forecast_active,
    outlet_service_level: setting.outlet_service_level,
    warehouse_safety: setting.warehouse_safety,
    auto_selection_metric: setting.auto_selection_metric,
    auto_mape_threshold: setting.auto_mape_threshold,
    // A response without the margin reads as the default; the form always sends it (BR8).
    auto_switch_margin:
      setting.auto_switch_margin ?? FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
  };
}
