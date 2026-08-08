// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => vi.fn(),
    useSearch: () => ({}),
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("@/features/forecast/rm/rm.service", () => ({
    list: vi.fn().mockResolvedValue({
        items: [{
            rm_slug: "kain-katun", rm_code: "RM-001", rm_name: "Kain Katun",
            z_value: 1.65, lead_time: 14, current_stock: 50, need_produce: 20,
            total_forecast: 100, safety_stock: 10, total_demand: 110, add_ss_ratio: 0,
            sales_history: [
                { month: 11, year: 2025, actual_sales: 80 },
                { month: 12, year: 2025, actual_sales: 90 },
                { month: 1, year: 2026, actual_sales: 100 },
            ],
            monthly_data: [{ month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: "AUTO", actual_sales: null }],
            safety_stock_summary: null,
            recipe_forecast_needed: 422,
            recipe_recommendation_qty: 372,
            recipe_safety_stock_avg: 55.5,
            recipe_source_fg_count: 1,
        }],
        total: 1, page: 1, take: 25, query: {},
    }),
    run: vi.fn(), getRunStatus: vi.fn(), finalize: vi.fn(), resetByRm: vi.fn(), bulkReset: vi.fn(), manualUpdate: vi.fn(), upsertSafetyRatio: vi.fn(),
}));

import { ForecastRmList } from "@/features/forecast/rm/components";

function renderList() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <ForecastRmList />
        </QueryClientProvider>,
    );
}

describe("ForecastRmList", () => {
    test("renders the RM row from the list query", async () => {
        renderList();
        expect(await screen.findByText("Kain Katun")).toBeTruthy();
        expect(screen.getByText("RM-001")).toBeTruthy();
    });

    test("renders the page heading", async () => {
        renderList();
        expect(await screen.findByText("Forecast RM")).toBeTruthy();
    });
});