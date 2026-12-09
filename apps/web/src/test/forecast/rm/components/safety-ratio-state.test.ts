import { describe, test, expect } from "vitest";
import { getMutableSafetyAnchor } from "@/features/forecast/rm/components/safety-ratio-state";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

function row(monthly: Partial<ResponseForecastRmDTO["monthly_data"][number]>): ResponseForecastRmDTO {
    return {
        item_id: "kain-katun", sku: "RM-001", name: "Kain Katun", item_type: "RM",
        z_value: 1.65, lead_time: 14, moq: 0, current_stock: 0, need_produce: 0,
        total_forecast: 0, safety_stock: 0, total_demand: 0, add_ss_ratio: 0, safety_percentage: 0, mape: null,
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
                need_buy: false,
                ...monthly,
            },
        ],
        safety_stock_summary: null,
        recipe_safety_stock_avg: 0,
        effective_safety_stock: 0,
        total_need: 100,
        total_need_horizon_effective: 1,
        net_stock: 0,
        open_po_quantity: 0,
        open_po_monthly: [],
        available_stock: 0,
        recommendation_quantity: 100,
        total_need_horizon: null,
        work_order_status: null,
        work_order_quantity: null,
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
