// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafetyRatioDialog } from "@/features/forecast/rm/components/safety-ratio-dialog";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

vi.mock("@/features/forecast/rm/rm.service", () => ({ upsertSafetyRatio: vi.fn() }));

const row: ResponseForecastRmDTO = {
    item_id: "kain-katun", sku: "RM-001", name: "Kain Katun", item_type: "RM",
    z_value: 1.65, lead_time: 14, moq: 0, current_stock: 0, need_produce: 0,
    total_forecast: 0, safety_stock: 0, total_demand: 0, add_ss_ratio: 0, safety_percentage: 0, mape: null,
    sales_history: [
        { month: 11, year: 2025, actual_sales: 0 },
        { month: 12, year: 2025, actual_sales: 0 },
        { month: 1, year: 2026, actual_sales: 0 },
    ],
    monthly_data: [
        { month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 5, add_ss_ratio: 0, system_ratio: 0, model_used: "AUTO", actual_sales: null, need_buy: false },
    ],
    safety_stock_summary: { safety_stock_quantity: 5, safety_stock_ratio: 5, mean_absolute_error: 1, last_updated: new Date() },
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

function renderDialog() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <SafetyRatioDialog open onOpenChange={vi.fn()} row={row} month={1} year={2026} />
        </QueryClientProvider>,
    );
}

describe("SafetyRatioDialog (RM)", () => {
    test("renders the SKU and the name in the dialog title", () => {
        renderDialog();
        expect(screen.getByText("%SAFETY RM — RM-001 · Kain Katun")).toBeTruthy();
    });
});
