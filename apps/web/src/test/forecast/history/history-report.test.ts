import { describe, expect, it } from "vitest";
import { ForecastHistoryCompleteContextSchema } from "@erp/shared/forecast/history/history-meta.schema";
import { renderRmPlanningReport } from "@/features/forecast/rm/planning-report";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { archivedUrlPeriod } from "@/features/forecast/history/components/history-url";
import { archiveReportQuery } from "@/features/forecast/history/components/history-report";

describe("archive report context", () => {
    it("uses saved horizon and period for the selected archive", () => {
        const context = ForecastHistoryCompleteContextSchema.parse({ state: "COMPLETE", scope: "RM", archive_id: "00000000-0000-4000-8000-000000000001", month: 10, year: 2026, horizon: 2, po_months: 1, source: "RM_ENGINE", captured_settings: { forecast_method: "MODEL", use_lead_time: false, sales_history_months: 5, safety_window_months: 2, auto_selection_metric: "MAPE", auto_mape_threshold: 30, use_size_calc_default: false, fg_forecast_active: false }, growth: [], finalized_at: new Date("2026-10-06T15:00:00Z"), finalized_by: "Operator", schema_version: 1, calculation_version: "v1" });
        const row = { rm_name: "Archived oil", planning: { source: "RM_ENGINE", monthly: [{ month: 10, year: 2026, effective_need: 321, override_need: null }, { month: 11, year: 2026, effective_need: 654, override_need: null }], effective_horizon: 2 }, sales_history: [], open_po_monthly: [] } as unknown as ResponseForecastRmDTO;
        const html = renderRmPlanningReport([row], { group: "FFO", start_month: 1, start_year: 2027, horizon: 12, po_months: 12 }, ["rm_name", "forecast-values"], undefined, context);
        expect(html).toContain("NEED Okt 2026");
        expect(html).toContain("NEED Nov 2026");
        expect(html).not.toContain("NEED Des 2026");
        expect(html).toContain(">321</td>");
        expect(html).toContain("Sales Window 5");
        expect(html).toContain("Safety Window 2");
        expect(html).toContain("Operator");
        expect(archivedUrlPeriod(context)).toEqual({ horizon: 2, po_months: 1 });
        expect(archivedUrlPeriod({ ...context, po_months: null })).toEqual({ horizon: 2 });
        expect(archivedUrlPeriod({ state: "LIVE", scope: "RM", month: 10, year: 2026 })).toBeNull();
        expect(archivedUrlPeriod({ state: "LEGACY_INCOMPLETE", scope: "RM", month: 10, year: 2026, archive_id: context.archive_id, horizon: null, po_months: null, source: null, captured_settings: null, growth: null, finalized_at: null, finalized_by: null, schema_version: 0, calculation_version: null, classification_basis: "CURRENT_MASTER_AT_MIGRATION" })).toBeNull();
        expect(archiveReportQuery(context, { group: "FFO" })).toMatchObject({ start_month: 10, start_year: 2026, horizon: 2, po_months: 1, group: "FFO" });
    });
    it("prints captured FG_BOM planning values with no supplier-group filter or engine rows", () => {
        const context = ForecastHistoryCompleteContextSchema.parse({ state: "COMPLETE", scope: "RM", archive_id: "00000000-0000-4000-8000-000000000001", month: 10, year: 2026, horizon: 1, po_months: 1, source: "FG_BOM", captured_settings: { forecast_method: "MODEL", use_lead_time: false, sales_history_months: 5, safety_window_months: 2, auto_selection_metric: "MAPE", auto_mape_threshold: 30, use_size_calc_default: false, fg_forecast_active: true }, growth: [], finalized_at: new Date("2026-10-06T15:00:00Z"), finalized_by: "Operator", schema_version: 1, calculation_version: "v1" });
        const row = { rm_name: "Captured oil", safety_stock: 999, total_need: 999, recommendation_quantity: 999, monthly_data: [], sales_history: [], open_po_monthly: [], planning: { source: "FG_BOM", effective_horizon: 1, total_need: 123, safety_stock: 45, recommendation_quantity: 67, monthly: [{ month: 10, year: 2026, effective_need: 123, override_need: null }] } } as unknown as ResponseForecastRmDTO;
        const html = renderRmPlanningReport([row], {}, ["rm_name", "forecast-values", "safety_stock", "total_need", "recommendation"], undefined, context);
        expect(html).toContain("NEED Okt 2026");
        expect(html).toContain("Total Need</th>");
        expect(html).toContain(">123 (1 bln)</td>");
        expect(html).toContain(">45</td>");
        expect(html).toContain(">67</td>");
        expect(html).not.toContain(">999</td>");
    });
});
