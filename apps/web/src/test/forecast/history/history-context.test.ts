import { describe, expect, it } from "vitest";
import { ForecastHistoryContextSchema } from "@erp/shared/forecast/history/history-meta.schema";
import { archivedFgForecastActive, resolveHistoryContext } from "@/features/forecast/history/history-context";
const live = ForecastHistoryContextSchema.parse({ state: "LIVE", scope: "RM", month: 10, year: 2026 });
const settings = { forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, auto_selection_metric: "MAE", auto_mape_threshold: null, use_size_calc_default: false, fg_forecast_active: false } as const;
describe("history context authority", () => {
    it("uses current settings only for LIVE", () => {
        expect(resolveHistoryContext(live, settings)).toMatchObject({ state: "LIVE", settings, readOnly: false });
    });
    it("uses captured settings and preserves saved RM mode", () => {
        const complete = ForecastHistoryContextSchema.parse({ ...live, state: "COMPLETE", archive_id: "11111111-1111-1111-1111-111111111111", horizon: 5, po_months: 2, source: "RM_ENGINE", captured_settings: settings, growth: [], finalized_at: "2026-10-06T14:00:00Z", finalized_by: "admin@test.local", schema_version: 1, calculation_version: "v1" });
        const result = resolveHistoryContext(complete, { ...settings, sales_history_months: 12, fg_forecast_active: true });
        expect(result).toMatchObject({ state: "COMPLETE", settings, readOnly: true, horizon: 5, source: "RM_ENGINE" });
    });
    it("never replaces unavailable legacy fields with today's settings", () => {
        const legacy = ForecastHistoryContextSchema.parse({ ...live, state: "LEGACY_INCOMPLETE", archive_id: "11111111-1111-1111-1111-111111111111", horizon: null, po_months: null, source: null, captured_settings: null, growth: null, finalized_at: null, finalized_by: null, schema_version: 0, calculation_version: null, classification_basis: "CURRENT_MASTER_AT_MIGRATION" });
        expect(resolveHistoryContext(legacy, settings)).toMatchObject({ state: "LEGACY_INCOMPLETE", settings: null, horizon: null, readOnly: true });
    });
});

it.each([false, true, null])("table and PDF honor captured FG mode %s", (active) => {
    const context = ForecastHistoryContextSchema.parse({ state: "COMPLETE", scope: "FG_GENERAL", month: 10, year: 2026, archive_id: "11111111-1111-1111-1111-111111111111", horizon: 4, po_months: null, source: "FG_MODEL", captured_settings: { ...settings, fg_forecast_active: active }, growth: [], finalized_at: "2026-10-06T14:00:00Z", finalized_by: "admin@test.local", schema_version: 1, calculation_version: "v1" });
    if (context.state !== "COMPLETE") throw new Error("Invalid fixture");
    expect(archivedFgForecastActive(context)).toBe(active === true);
    expect(archivedFgForecastActive({ ...context, scope: "FG_OTHERS" })).toBe(true);
});
