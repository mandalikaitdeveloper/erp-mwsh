import { describe, test, expect } from "vitest";
import { getMutableSafetyAnchor } from "@/features/forecast/rm/components/safety-ratio-state";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

function row(monthly: Partial<ResponseForecastRmDTO["monthly_data"][number]>): ResponseForecastRmDTO {
    return {
        rm_slug: "kain-katun", rm_code: null, rm_name: "Kain Katun",
        z_value: 1.65, lead_time: 14, current_stock: 0, need_produce: 0,
        total_forecast: 0, safety_stock: 0, total_demand: 0, add_ss_ratio: 0,
        sales_history: [
            { month: 11, year: 2025, actual_sales: 0 },
            { month: 12, year: 2025, actual_sales: 0 },
            { month: 1, year: 2026, actual_sales: 0 },
        ],
        monthly_data: [
            {
                month: 1, year: 2026, base_forecast: 100, final_forecast: 100,
                trend: "STABLE", status: "DRAFT", is_actionable: true,
                additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0,
                system_ratio: 0, model_used: null, actual_sales: null,
                ...monthly,
            },
        ],
        safety_stock_summary: null,
        recipe_forecast_needed: 0,
        recipe_recommendation_qty: 0,
        recipe_safety_stock_avg: 0,
        recipe_source_fg_count: 0,
    };
}

describe("getMutableSafetyAnchor (RM)", () => {
    test("returns the anchor when actionable and DRAFT", () => {
        expect(getMutableSafetyAnchor(row({}), 1, 2026)).not.toBeNull();
    });

    test("returns null when the anchor is FINALIZED", () => {
        expect(getMutableSafetyAnchor(row({ status: "FINALIZED" }), 1, 2026)).toBeNull();
    });

    test("returns null when not actionable", () => {
        expect(getMutableSafetyAnchor(row({ is_actionable: false }), 1, 2026)).toBeNull();
    });
});