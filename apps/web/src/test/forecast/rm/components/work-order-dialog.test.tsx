// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WorkOrderDialog } from "@/features/forecast/rm/components/work-order-dialog";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("@/features/forecast/rm/use.rm", () => ({
    useActionForecastRmWorkOrder: () => ({
        save: { mutate: vi.fn(), isPending: false },
        approve: { mutate: vi.fn(), isPending: false },
        reset: { mutate: vi.fn(), isPending: false },
    }),
}));

const row: ResponseForecastRmDTO = {
    rm_slug: "kain-katun",
    rm_code: "RM-001",
    rm_name: "Kain Katun",
    z_value: 1.65,
    lead_time: 14,
    moq: 0,
    current_stock: 50,
    need_produce: 20,
    total_forecast: 100,
    safety_stock: 10,
    total_demand: 110,
    add_ss_ratio: 0,
    safety_percentage: 0,
    mape: 12.34,
    sales_history: [
        { month: 11, year: 2025, actual_sales: 80 },
        { month: 12, year: 2025, actual_sales: 90 },
        { month: 1, year: 2026, actual_sales: 100 },
    ],
    monthly_data: [
        { month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: "AUTO", actual_sales: null, need_buy: true },
    ],
    safety_stock_summary: null,
    recipe_safety_stock_avg: 55.5,
    effective_safety_stock: 55.5,
    total_need: 100,
    total_need_horizon_effective: 1,
    net_stock: -5.5,
    open_po_quantity: 0,
    open_po_monthly: [],
    available_stock: -5.5,
    recommendation_quantity: 105.5,
    total_need_horizon: null,
    work_order_status: null,
    work_order_quantity: null,
};

function renderDialog(rowOverride: Partial<ResponseForecastRmDTO> = {}) {
    return render(
        <QueryClientProvider client={new QueryClient()}>
            <WorkOrderDialog
                row={{ ...row, ...rowOverride }}
                month={1}
                year={2026}
                onOpenChange={vi.fn()}
            />
        </QueryClientProvider>,
    );
}

describe("WorkOrderDialog", () => {
    test("uses the displayed Rekomendasi as the default order quantity", () => {
        renderDialog();

        expect(screen.getByText("105,5")).toBeTruthy();
        expect(screen.getByText("-5,5")).toBeTruthy();
        expect((screen.getByLabelText("Quantity Workorder") as HTMLInputElement).value).toBe("105.5");
    });

    test("preserves persisted work-order quantity to its canonical two decimals", () => {
        renderDialog({
            work_order_status: "DRAFT",
            work_order_quantity: 12584489.839999998,
        });

        expect((screen.getByLabelText("Quantity Workorder") as HTMLInputElement).value).toBe("12584489.84");
    });
});
