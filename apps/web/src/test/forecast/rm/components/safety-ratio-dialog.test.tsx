// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafetyRatioDialog } from "@/features/forecast/rm/components/safety-ratio-dialog";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

vi.mock("@/features/forecast/rm/rm.service", () => ({ upsertSafetyRatio: vi.fn() }));

const row: ResponseForecastRmDTO = {
    rm_slug: "kain-katun", rm_code: "RM-001", rm_name: "Kain Katun",
    z_value: 1.65, lead_time: 14, current_stock: 0, need_produce: 0,
    total_forecast: 0, safety_stock: 0, total_demand: 0, add_ss_ratio: 0,
    sales_history: [
        { month: 11, year: 2025, actual_sales: 0 },
        { month: 12, year: 2025, actual_sales: 0 },
        { month: 1, year: 2026, actual_sales: 0 },
    ],
    monthly_data: [
        { month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 5, add_ss_ratio: 0, system_ratio: 0, model_used: "AUTO", actual_sales: null },
    ],
    safety_stock_summary: { safety_stock_quantity: 5, safety_stock_ratio: 5, mean_absolute_error: 1, last_updated: new Date() },
    recipe_forecast_needed: 0,
    recipe_recommendation_qty: 0,
    recipe_safety_stock_avg: 0,
    recipe_source_fg_count: 0,
};

function renderDialog() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <SafetyRatioDialog open onOpenChange={vi.fn()} row={row} month={1} year={2026} />
        </QueryClientProvider>,
    );
}

describe("SafetyRatioDialog (RM)", () => {
    test("renders the RM name in the dialog title", () => {
        renderDialog();
        expect(screen.getByText(/Kain Katun/)).toBeTruthy();
    });
});