// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { ReactNode } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { getPlanningColumns } from "@/features/forecast/rm/components/planning-columns";
import { simulateTabOrderFocus } from "../../keyboard";

const row: ResponseForecastRmDTO = {
    item_id: "rm-open",
    sku: "RM-OPEN",
    name: "RM Open",
    item_type: "RM",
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
    sales_history: [{ month: 1, year: 2026, actual_sales: 90 }],
    monthly_data: [
        { month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: "AUTO", actual_sales: null, need_buy: true },
    ],
    safety_stock_summary: null,
    recipe_safety_stock_avg: 10,
    effective_safety_stock: 10,
    total_need: 100,
    total_need_horizon_effective: 1,
    net_stock: 40,
    open_po_quantity: 15,
    open_po_monthly: [],
    available_stock: 55,
    recommendation_quantity: 45,
    total_need_horizon: null,
    work_order_status: null,
    work_order_quantity: null,
};

function PlanningTable({ planningMode = false, planning, openPoQuantity, openPoMonthly = [], openPoPeriods = [], onOpenPoCell }: {
    planningMode?: boolean;
    planning?: ResponseForecastRmDTO["planning"];
    openPoQuantity: number;
    openPoMonthly?: ResponseForecastRmDTO["open_po_monthly"];
    openPoPeriods?: { month: number; year: number }[];
    onOpenPoCell?: (row: ResponseForecastRmDTO, period: { month: number; year: number }) => void;
}) {
    const columns = getPlanningColumns({
        planningMode,
        periodsLength: 1,
        onWorkOrder: vi.fn(),
        openPoPeriods,
        onOpenPoCell,
    });
    const table = useReactTable({
        data: [{ ...row, planning, open_po_quantity: openPoQuantity, open_po_monthly: openPoMonthly, available_stock: 40 + openPoQuantity }],
        columns,
        getCoreRowModel: getCoreRowModel(),
    });

    return (
        <table>
            <tbody>
                {table.getRowModel().rows.map((tableRow) => (
                    <tr key={tableRow.id}>
                        {tableRow.getVisibleCells().map((cell) => (
                            <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

describe("getPlanningColumns Open PO grid", () => {
    test("renders Total PO and no longer duplicates it inside the Stok + Open PO cell", () => {
        render(<QueryClientProvider client={new QueryClient()}><PlanningTable openPoQuantity={15} /></QueryClientProvider>);
        expect(screen.getByLabelText("Total PO RM Open: 15")).toBeTruthy();
        expect(screen.queryByText(/^Open PO:/)).toBeNull();
    });
    test("renders every derived period, using 0 for months without an entry", () => {
        render(<QueryClientProvider client={new QueryClient()}><PlanningTable openPoQuantity={15} openPoMonthly={[{ month: 7, year: 2026, quantity: 15 }]} openPoPeriods={[{ month: 7, year: 2026 }, { month: 9, year: 2026 }]} /></QueryClientProvider>);
        expect(screen.getByLabelText("Open PO RM Open Jul 2026: 15")).toBeTruthy();
        expect(screen.getByLabelText("Open PO RM Open Sep 2026: 0")).toBeTruthy();
    });
    test("opens the drill-down only for months with a positive quantity", () => {
        const onOpenPoCell = vi.fn();
        render(<QueryClientProvider client={new QueryClient()}><PlanningTable openPoQuantity={15} openPoMonthly={[{ month: 7, year: 2026, quantity: 15 }]} openPoPeriods={[{ month: 7, year: 2026 }, { month: 9, year: 2026 }]} onOpenPoCell={onOpenPoCell} /></QueryClientProvider>);
        const positive = screen.getByLabelText("Open PO RM Open Jul 2026: 15");
        expect(positive.tagName).toBe("BUTTON");
        fireEvent.click(positive);
        expect(onOpenPoCell).toHaveBeenCalledWith(expect.objectContaining({ item_id: "rm-open" }), { month: 7, year: 2026 });
        expect(screen.getByLabelText("Open PO RM Open Sep 2026: 0").tagName).not.toBe("BUTTON");
    });
});

 test("planning uses backend totals and marks absent planning unavailable", () => {
    const { rerender } = render(<PlanningTable planningMode openPoQuantity={0} />);
    expect(screen.getAllByText("Tidak tersedia").length).toBeGreaterThan(0);
    rerender(<PlanningTable planningMode openPoQuantity={0} planning={{ source: "FG_BOM", group: null, supplier_priority_valid: false, work_order_id: null, hidden_at: null, effective_horizon: 2, monthly: [{ month: 1, year: 2026, source_need: 10, override_need: 0, effective_need: 0, locked: false }], safety_stock: 11, total_need: 432, total_need_two_months: 321, recommendation_quantity: 0 }} />);
    expect(screen.getByText("432")).toBeTruthy(); expect(screen.getByText("321")).toBeTruthy();
    expect(screen.getByText("Supplier prioritas tidak valid")).toBeTruthy(); expect(screen.getByText("FG → BOM")).toBeTruthy();
 });

test("lot-release BR21: the Di QC hint of the planning view names the last balance", async () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    const column = getPlanningColumns({ planningMode: true, periodsLength: 1, onWorkOrder: vi.fn(), openPoPeriods: [] }).find(({ id }) => id === "in_qc");
    const Header = column!.header as () => ReactNode;
    render(<Header />);
    const trigger = screen.getByRole("button", { name: "Lihat formula Di QC" });
    await simulateTabOrderFocus(trigger);
    expect(within(await screen.findByRole("tooltip")).getByText("Di QC = HOLD + GOOD di gudang QC (saldo terakhir sampai bulan ini)")).toBeTruthy();
    await act(async () => { trigger.blur(); });
    vi.unstubAllGlobals();
});
