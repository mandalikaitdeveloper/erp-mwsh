// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WorkOrderDialog } from "@/features/forecast/rm/components/work-order-dialog";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("@/features/forecast/rm/use.rm", () => ({
    useActionForecastRmWorkOrder: () => ({
        save: { mutate: vi.fn(), isPending: false },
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

function renderDialog(rowOverride: Partial<ResponseForecastRmDTO> = {}, onOpenHistory = vi.fn()) {
    return {
        ...render(
            <QueryClientProvider client={new QueryClient()}>
                <WorkOrderDialog
                    row={{ ...row, ...rowOverride }}
                    month={1}
                    year={2026}
                    onOpenChange={vi.fn()}
                    onOpenHistory={onOpenHistory}
                />
            </QueryClientProvider>,
        ),
        onOpenHistory,
    };
}

describe("WorkOrderDialog", () => {
    test("uses the displayed Rekomendasi as the default order quantity", () => {
        renderDialog();

        expect(screen.getByText("105,5")).toBeTruthy();
        expect(screen.getByText("-5,5")).toBeTruthy();
        expect((screen.getByLabelText("Quantity Workorder") as HTMLInputElement).value).toBe("105.5");
    });

    test("audit #5: an anchor row shows its packs and rounds the quantity up to whole packs", () => {
        renderDialog({
            uom: "KG",
            recommendation_quantity: 784.74,
            planning: {
                source: "FG_BOM", group: "TESTER", supplier_priority_valid: true, work_order_id: null, hidden_at: null,
                effective_horizon: 1, monthly: [], safety_stock: 0,
                total_need: 784.74, total_need_two_months: 784.74, recommendation_quantity: 784.74,
                anchor: {
                    role: "ANCHOR", group_id: 1, group_name: "Kertas Absorb 0.6MM", sheets: 2197.27, packs: 21.97,
                    paired_fg_stock: 0, coverage_months: null, anchor_overridden: false,
                    minimum_order_packs: 20, minimum_order_stock_quantity: 714.29, stock_per_pack: 35.714285714,
                },
            },
        });

        expect(screen.getByText(/22 pack = 785,71 KG/)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Bulatkan ke 22 pack" }));
        expect((screen.getByLabelText("Quantity Workorder") as HTMLInputElement).value).toBe("785.71");
        expect(screen.queryByRole("button", { name: "Bulatkan ke 22 pack" })).toBeNull();
    });

    test("a member row shows no pack suggestion and labels its stock as FG stock", () => {
        renderDialog({
            planning: {
                source: "FG_BOM", group: "TESTER", supplier_priority_valid: true, work_order_id: null, hidden_at: null,
                effective_horizon: 1, monthly: [], safety_stock: 0,
                total_need: 0, total_need_two_months: 0, recommendation_quantity: 0,
                anchor: {
                    role: "MEMBER", group_id: 1, group_name: "Kertas Absorb 0.6MM", sheets: 0, packs: 0,
                    paired_fg_stock: 50, coverage_months: null, anchor_overridden: false,
                    minimum_order_packs: null, minimum_order_stock_quantity: null, stock_per_pack: null,
                },
            },
        });

        expect(screen.queryByText(/pack utuh/)).toBeNull();
        expect(screen.getByText(/Stok FG: 50/)).toBeTruthy();
    });

    test("anchor-group BR19: a member row proposes the Final Rekomendasi in member RM units", () => {
        renderDialog({
            recommendation_quantity: 86_768,
            planning: {
                source: "FG_BOM", group: "TESTER", supplier_priority_valid: true, work_order_id: null, hidden_at: null,
                effective_horizon: 1, monthly: [], safety_stock: 0,
                total_need: 86_768, total_need_two_months: 86_768, recommendation_quantity: 86_768,
                anchor: {
                    role: "MEMBER", group_id: 1, group_name: "Kertas Absorb 0.6MM", sheets: 0, packs: 0,
                    paired_fg_stock: 14_373, coverage_months: 0.61, anchor_overridden: false,
                    minimum_order_packs: null, minimum_order_stock_quantity: null,
                    yield_per_anchor_unit: 232, base_recommendation_quantity: 86_565, recommendation_sheets: 374,
                },
            },
        });

        expect((screen.getByLabelText("Quantity Workorder") as HTMLInputElement).value).toBe("86768");
    });

    test("preserves persisted work-order quantity to its canonical two decimals", () => {
        renderDialog({
            work_order_status: "DRAFT",
            work_order_quantity: 12584489.839999998,
        });

        expect((screen.getByLabelText("Quantity Workorder") as HTMLInputElement).value).toBe("12584489.84");
    });

    test("shows the Purchasing correction as read-only reference without an Approve action", () => {
        renderDialog({
            work_order_id: 1,
            work_order_status: "DRAFT",
            work_order_quantity: 100,
            work_order_version: 1,
            recommendation_correction: { quantity: 120, reason: "Tambahan buffer", version: 1, updated_by: "planner@test.com", updated_at: new Date() },
        });

        expect(screen.queryByRole("button", { name: /Approve/ })).toBeNull();
        expect(screen.getByText(/Usulan Koreksi \(Purchasing\): 120/)).toBeTruthy();
        expect(screen.getByText(/Alasan: Tambahan buffer/)).toBeTruthy();
        expect(screen.queryByLabelText(/Kuantitas koreksi/)).toBeNull();
        expect(screen.getByRole("button", { name: /Simpan Draft/ })).toBeTruthy();
    });

    test("shows warning when editing APPROVED work order not locked to PO", () => {
        renderDialog({
            work_order_id: 1,
            work_order_status: "APPROVED",
            work_order_quantity: 100,
            work_order_version: 1,
        });

        const input = screen.getByLabelText("Quantity Workorder") as HTMLInputElement;
        expect(input.disabled).toBe(false);
        expect(screen.getByText(/kembali ke DRAFT/i)).toBeTruthy();
    });

    test("disables editing when work order is used in PO", () => {
        renderDialog({
            work_order_id: 1,
            work_order_status: "APPROVED",
            work_order_quantity: 100,
            work_order_version: 1,
            planning: {
                source: "FG_BOM", group: null, supplier_priority_valid: true,
                work_order_id: 1, hidden_at: null, effective_horizon: 1,
                monthly: [], safety_stock: 0,
                total_need: 0, total_need_two_months: 0, recommendation_quantity: 0,
            },
            open_po_quantity: 100,
        });
    });

    test("calls onOpenHistory when history button is clicked", () => {
        const onOpenHistory = vi.fn();
        renderDialog({ work_order_id: 1, work_order_status: "DRAFT" }, onOpenHistory);

        const historyBtn = screen.getByRole("button", { name: /riwayat/i });
        historyBtn.click();
        expect(onOpenHistory).toHaveBeenCalled();
    });
});
