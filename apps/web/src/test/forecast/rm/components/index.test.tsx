// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const planningMocks = vi.hoisted(() => ({
    exportCsv: vi.fn(), printPdf: vi.fn(), visibility: vi.fn(),
    search: {} as Record<string, string | number>, navigate: vi.fn(),
}));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { profile: { first_name: "Test", last_name: "Planner" }, position: { name: "Planner" }, division: { name: "Operations" }, role: "staff" } }) }));
vi.mock("@/features/forecast/rm/use.planning-report", () => ({ useActionRmPlanningReport: () => ({ exportCsv: planningMocks.exportCsv, printPdf: planningMocks.printPdf, isPending: false }) }));
vi.mock("@/features/forecast/rm/use.planning", () => ({
    useActionRmPlanningHorizon: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useFormRmPlanningOverride: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useActionRmPlanningReset: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useActionRmPlanningVisibility: () => ({ mutate: planningMocks.visibility, isPending: false }),
}));
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => planningMocks.navigate,
    useSearch: () => planningMocks.search,
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true }),
}));
vi.mock("@/features/forecast/settings/settings.service", () => ({
    getGlobalSettings: vi.fn().mockResolvedValue({
        forecast_method: "AUTO",
        use_lead_time: false,
        sales_history_months: 6,
        safety_window_months: 12,
        fg_forecast_active: true,
        auto_selection_metric: "MAE",
        auto_mape_threshold: null,
        updated_by: null,
        updated_at: new Date("2026-01-01"),
    }),
}));
vi.mock("@/features/forecast/rm/rm.service", () => ({
    list: vi.fn().mockResolvedValue({
        items: [{
            rm_slug: "kain-katun", rm_code: "RM-001", rm_name: "Kain Katun",
            z_value: 1.65, lead_time: 14, moq: 0, current_stock: 50, need_produce: 20,
            total_forecast: 100, safety_stock: 10, total_demand: 110, add_ss_ratio: 0,
            sales_history: [
                { month: 11, year: 2025, actual_sales: 80 },
                { month: 12, year: 2025, actual_sales: 90 },
                { month: 1, year: 2026, actual_sales: 100 },
            ],
            monthly_data: [{ month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: "AUTO", actual_sales: null, need_buy: true }],
            planning: { source: "FG_BOM", group: "FFO", supplier_priority_valid: true, work_order_id: 12, hidden_at: null, effective_horizon: 2, monthly: [{ month: 1, year: 2026, source_need: 100, effective_need: 100, override_need: null, locked: false }], safety_stock: 10, total_need: 100, total_need_two_months: 100, recommendation_quantity: 60 },
            safety_stock_summary: null,
            recipe_safety_stock_avg: 55.5,
            effective_safety_stock: 10,
            total_need: 100,
            total_need_horizon_effective: 1,
            net_stock: 40,
            open_po_quantity: 0,
            open_po_monthly: [],
            available_stock: 40,
            recommendation_quantity: 60,
            total_need_horizon: null,
            work_order_status: null,
            work_order_quantity: null,
        }],
        total: 1, page: 1, take: 25, query: {},
    }),
    run: vi.fn(), getRunStatus: vi.fn(), finalize: vi.fn(), resetByRm: vi.fn(), bulkReset: vi.fn(), manualUpdate: vi.fn(), upsertSafetyRatio: vi.fn(),
    saveWorkOrder: vi.fn(), approveWorkOrder: vi.fn(), resetWorkOrder: vi.fn(),
}));

import { ForecastRmList } from "@/features/forecast/rm/components";
import { getGlobalSettings } from "@/features/forecast/settings/settings.service";

function renderList() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <ForecastRmList />
        </QueryClientProvider>,
    );
}

describe("ForecastRmList", () => {
    beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); planningMocks.search = {}; });

    test("reports selected rows with persisted visible column order and preparer", async () => {
        localStorage.setItem("forecast-rm-table-v2-order", JSON.stringify(["rm_name", "rm_code", "total_need"]));
        localStorage.setItem("forecast-rm-table-v2-visibility", JSON.stringify({ total_need: false }));
        renderList();
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
        const csv = screen.getByRole("button", { name: "CSV" });
        await waitFor(() => expect(csv.hasAttribute("disabled")).toBe(false));
        fireEvent.click(csv);
        const options = planningMocks.exportCsv.mock.calls[0]?.[0];
        expect(options.selectedSlugs).toEqual(["kain-katun"]);
        expect(options.columnIds.slice(0, 2)).toEqual(["rm_name", "rm_code"]);
        expect(options.columnIds).not.toContain("total_need");
        expect(options.preparedBy.fullName).toBe("Test Planner");
    });

    test("clears selection and horizon dialog when period scope changes", async () => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const view = render(<QueryClientProvider client={qc}><ForecastRmList /></QueryClientProvider>);
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
        fireEvent.click(screen.getByRole("button", { name: "Atur horizon" }));
        expect(screen.getByRole("dialog")).toBeTruthy();
        planningMocks.search = { start_month: 2, start_year: 2026 };
        view.rerender(<QueryClientProvider client={qc}><ForecastRmList /></QueryClientProvider>);
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.getByRole("button", { name: "Atur horizon" }).hasAttribute("disabled")).toBe(true);
    });
    test("hides header and row run buttons when FG forecast is active", async () => {
        renderList();
        const code = await screen.findByText("RM-001");
        expect(screen.queryByRole("button", { name: "Run Forecast" })).toBeNull();
        expect(within(code.parentElement!).queryByRole("button")).toBeNull();
    });

    test("shows header and row run buttons when FG forecast is inactive", async () => {
        const settings = await getGlobalSettings();
        vi.mocked(getGlobalSettings).mockResolvedValueOnce({ ...settings, fg_forecast_active: false });
        renderList();
        const code = await screen.findByText("RM-001");
        expect(screen.getByRole("button", { name: "Run Forecast" })).toBeTruthy();
        expect(within(code.parentElement!).getByRole("button")).toBeTruthy();
    });

    test("renders the RM row from the list query", async () => {
        renderList();
        expect(await screen.findByText("Kain Katun")).toBeTruthy();
        expect(screen.getByText("RM-001")).toBeTruthy();
    });

    test("renders the page heading", async () => {
        renderList();
        expect(await screen.findByText("Forecast RM")).toBeTruthy();
    });

    test("renders the Open PO horizon control", async () => {
        renderList();
        expect(await screen.findByLabelText("Horizon Open PO")).toBeTruthy();
    });
});
