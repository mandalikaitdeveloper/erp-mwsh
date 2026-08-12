// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { getPlanningColumns } from "@/features/forecast/rm/components/planning-columns";

const row: ResponseForecastRmDTO = {
    rm_slug: "rm-open",
    rm_code: "RM-OPEN",
    rm_name: "RM Open",
    z_value: 1.65,
    lead_time: 14,
    moq: 0,
    current_stock: 50,
    need_produce: 20,
    total_forecast: 100,
    safety_stock: 10,
    total_demand: 110,
    add_ss_ratio: 0,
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
    available_stock: 55,
    recommendation_quantity: 45,
    total_need_horizon: null,
    work_order_status: null,
    work_order_quantity: null,
};

function PlanningTable({
    canReadPurchasePo,
    openPoQuantity,
    onOpenPo = vi.fn(),
}: {
    canReadPurchasePo: boolean;
    openPoQuantity: number;
    onOpenPo?: (row: ResponseForecastRmDTO) => void;
}) {
    const columns = getPlanningColumns({
        periodsLength: 1,
        onWorkOrder: vi.fn(),
        onOpenPo,
        canReadPurchasePo,
    });
    const table = useReactTable({
        data: [{ ...row, open_po_quantity: openPoQuantity, available_stock: 40 + openPoQuantity }],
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

describe("getPlanningColumns Open PO cell", () => {
    test("renders positive Open PO as an interactive button for Purchase read holders", () => {
        const onOpenPo = vi.fn();
        render(
            <QueryClientProvider client={new QueryClient()}>
                <PlanningTable canReadPurchasePo openPoQuantity={15} onOpenPo={onOpenPo} />
            </QueryClientProvider>,
        );

        screen.getByRole("button", { name: "Lihat rincian Open PO RM Open" }).click();

        expect(onOpenPo).toHaveBeenCalledWith(expect.objectContaining({ rm_slug: "rm-open" }));
    });

    test("renders zero Open PO as static text even for Purchase read holders", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <PlanningTable canReadPurchasePo openPoQuantity={0} />
            </QueryClientProvider>,
        );

        expect(screen.queryByRole("button", { name: /Lihat rincian Open PO/ })).toBeNull();
        expect(screen.getByLabelText("Open PO RM Open: 0")).toBeTruthy();
    });

    test("renders positive Open PO as static text when Purchase read is missing", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <PlanningTable canReadPurchasePo={false} openPoQuantity={15} />
            </QueryClientProvider>,
        );

        expect(screen.queryByRole("button", { name: /Lihat rincian Open PO/ })).toBeNull();
        expect(screen.getByLabelText("Open PO RM Open: 15")).toBeTruthy();
    });
});
