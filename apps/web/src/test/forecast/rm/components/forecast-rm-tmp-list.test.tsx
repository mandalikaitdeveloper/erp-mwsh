// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const { KAIN_ID, OTHER_ID } = vi.hoisted(() => ({ KAIN_ID: "11111111-1111-4111-8111-111111111111", OTHER_ID: "22222222-2222-4222-8222-222222222222" }));
const planningMocks = vi.hoisted(() => ({
    exportCsv: vi.fn(), printPdf: vi.fn(), visibility: vi.fn(),
    horizon: vi.fn().mockResolvedValue(undefined),
    search: {} as Record<string, string | number>, navigate: vi.fn(), fgActive: true, method: "MODEL" as "MODEL" | "PERCENTAGE",
    stage: undefined as "DRAFT" | "DIAJUKAN" | "DIRILIS" | undefined,
}));
vi.mock("@/features/forecast/rm/sign-off/use.sign-off", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/rm/sign-off/use.sign-off")>()),
    useRmSignOff: (params: unknown) => ({ data: params && planningMocks.stage ? { stage: planningMocks.stage } : undefined, isLoading: false, isFetching: false, refetch: vi.fn() }),
}));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { profile: { first_name: "Test", last_name: "Planner" }, position: { name: "Planner" }, division: { name: "Operations" }, role: "staff" } }) }));
vi.mock("@/features/forecast/rm/use.planning-report", () => ({ useActionRmPlanningReport: () => ({ exportCsv: planningMocks.exportCsv, printPdf: planningMocks.printPdf, isPending: false }) }));
vi.mock("@/features/forecast/rm/use.planning", () => ({
    useActionRmPlanningHorizon: () => ({ mutateAsync: planningMocks.horizon, isPending: false }),
    useFormRmPlanningOverride: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useActionRmPlanningReset: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useActionRmPlanningVisibility: () => ({ mutate: planningMocks.visibility, isPending: false }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <span>{children}</span>,
    useNavigate: () => planningMocks.navigate,
    useSearch: () => planningMocks.search,
}));
vi.mock("@/features/forecast/rm/planning.service", () => ({ report: vi.fn() }));
vi.mock("@/features/master/rm-category/rm-category.service", () => ({
    list: vi.fn().mockResolvedValue({ items: [{ slug: "botol", name: "Botol", created_at: new Date(), updated_at: new Date() }, { slug: "kemasan", name: "Kemasan", created_at: new Date(), updated_at: new Date() }], total: 2, page: 1, take: 500 }),
}));
vi.mock("@/features/forecast/rm/buffer.service", () => ({
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 100, query: {} }),
    active: vi.fn().mockResolvedValue(null),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true }),
}));
vi.mock("@/features/forecast/settings/settings.service", () => ({
    getGlobalSettings: vi.fn().mockImplementation(async () => ({
        forecast_method: planningMocks.method,
        use_lead_time: false,
        sales_history_months: 6,
        safety_window_months: 12,
        fg_forecast_active: planningMocks.fgActive,
        auto_selection_metric: "MAE",
        auto_mape_threshold: null,
        updated_by: null,
        updated_at: new Date("2026-01-01"),
    })),
}));
vi.mock("@/features/forecast/rm/rm.service", () => ({
    list: vi.fn().mockResolvedValue({
        items: [{
            item_id: KAIN_ID, sku: "RM-001", name: "Kain Katun", item_type: "RM",
            z_value: 1.65, lead_time: 14, moq: 0, current_stock: 50, need_produce: 20,
            total_forecast: 100, safety_stock: 10, total_demand: 110, add_ss_ratio: 0,
            sales_history: [
                { month: 11, year: 2025, actual_sales: 80 },
                { month: 12, year: 2025, actual_sales: 90 },
                { month: 1, year: 2026, actual_sales: 100 },
            ],
            monthly_data: [{ month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: "HOLT_WINTERS", actual_sales: null, need_buy: true }],
            planning: { source: "FG_BOM", group: "FFO", supplier_priority_valid: true, purchase_category: "FRAGRANCE", work_order_id: 7, hidden_at: null, effective_horizon: 2, monthly: [{ month: 1, year: 2026, source_need: 100, effective_need: 100, override_need: null, locked: false }], safety_stock: 10, total_need: 100, total_need_two_months: 100, recommendation_quantity: 60 },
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
            work_order_status: "DRAFT",
            work_order_quantity: 60,
            work_order_id: 7,
            work_order_version: 1,
            recommendation_correction: null,
        }],
        total: 1, page: 1, take: 25, query: {},
    }),
    run: vi.fn(), getRunStatus: vi.fn(), finalize: vi.fn(), unfinalize: vi.fn().mockResolvedValue({ count: 2 }), resetByRm: vi.fn(), bulkReset: vi.fn(), manualUpdate: vi.fn(), upsertSafetyRatio: vi.fn(),
    saveWorkOrder: vi.fn(), resetWorkOrder: vi.fn(),
    listOpenPo: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} }),
}));

import { ForecastRmList } from "@/features/forecast/rm/components";

import { ForecastRmTmpList } from "@/features/forecast/rm/components/forecast-rm-tmp-list";

function renderList() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <ForecastRmTmpList />
        </QueryClientProvider>,
    );
}

describe("ForecastRmTmpList", () => {
    test("the group print keeps sku and name and puts physical stock after Net Stock (BR19)", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        renderList();
        await screen.findByText("RM-001");
        const print = screen.getByRole("button", { name: "Print PDF" });
        await waitFor(() => expect(print.hasAttribute("disabled")).toBe(false));
        fireEvent.click(print);
        const options = planningMocks.printPdf.mock.calls[0]?.[0];
        expect(options.columnIds).toEqual(expect.arrayContaining(["sku", "name"]));
        expect(options.columnIds.indexOf("current_stock")).toBe(options.columnIds.indexOf("net_stock") + 1);
        expect(options.columnIds).not.toContain("recommendation_correction");
    });
});
