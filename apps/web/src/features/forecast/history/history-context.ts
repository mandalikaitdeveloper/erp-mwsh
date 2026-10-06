import type { ForecastHistoryCapturedSettingsDTO, ForecastHistoryContextDTO, ForecastHistoryCompleteContextDTO } from "@erp/shared/forecast/history/history-meta.schema";
import type { ResponseForecastSettingDTO } from "@erp/shared/forecast/settings/settings.schema";
/** Missing history is LIVE only when the caller supplies an explicit LIVE context. */
export function resolveHistoryContext<T extends ForecastHistoryCapturedSettingsDTO | ResponseForecastSettingDTO>(history: ForecastHistoryContextDTO, liveSettings: T) {
    switch (history.state) {
        case "LIVE":
            return { state: history.state, history, settings: liveSettings, readOnly: false, horizon: null, poMonths: null, source: null } as const;
        case "COMPLETE":
            return { state: history.state, history, settings: history.captured_settings, readOnly: true, horizon: history.horizon, poMonths: history.po_months, source: history.source } as const;
        case "LEGACY_INCOMPLETE":
            return { state: history.state, history, settings: null, readOnly: true, horizon: null, poMonths: null, source: null } as const;
    }
}

/** Shared table/PDF mode. Unknown captured mode uses the conservative audit view. */
export function archivedFgForecastActive(context: ForecastHistoryCompleteContextDTO): boolean {
    return context.scope === "FG_OTHERS" || context.captured_settings.fg_forecast_active === true;
}
