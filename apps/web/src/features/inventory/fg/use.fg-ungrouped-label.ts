import { usePermissions } from "@/features/auth/use.permissions";
import { useGlobalSettings } from "@/features/forecast/settings/use.settings";
import { PERMISSIONS } from "@/shared/permissions";

/**
 * FG Grouping drives only the Percentage run, so "Belum Dikelompokkan" is a real gap only
 * while FG Forecast is active and the method is Percentage. An unknown method (no forecast
 * read permission, loading, or error) hides the label.
 */
export function useFGUngroupedLabelVisible(): boolean {
    const { hasAny } = usePermissions();
    const canReadSetting = hasAny([PERMISSIONS.forecast.read, PERMISSIONS.forecastRm.read]);
    const { data: setting } = useGlobalSettings(canReadSetting);
    return setting?.fg_forecast_active === true && setting.forecast_method === "PERCENTAGE";
}
