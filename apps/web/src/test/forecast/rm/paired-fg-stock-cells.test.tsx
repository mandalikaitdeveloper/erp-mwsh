// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import type { ReactNode } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { getRmRecommendationColumns } from "@/features/forecast/rm/components/recommendation-columns";
import { getPlanningColumns } from "@/features/forecast/rm/components/planning-columns";
import { getForecastRmColumns } from "@/features/forecast/rm/components/columns";
import { WorkOrderDialog } from "@/features/forecast/rm/components/work-order-dialog";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }),
}));
vi.mock("@/features/forecast/rm/use.rm", async (importOriginal) => ({
    ...await importOriginal<typeof import("@/features/forecast/rm/use.rm")>(),
    useActionForecastRmWorkOrder: () => ({
        save: { mutate: vi.fn(), isPending: false },
        reset: { mutate: vi.fn(), isPending: false },
    }),
}));

// KEM-GIF (paired-fg-stock README AC1): RM stock 0, FG contribution 890; current_stock is the sum (N3).
const baseRow: ResponseForecastRmDTO = {
    rm_slug: "kem-gif", rm_code: "KEM-GIF", rm_name: "Kemasan Gift",
    z_value: 1.65, lead_time: 14, moq: 0, current_stock: 50, need_produce: 20,
    total_forecast: 1000, safety_stock: 915, total_demand: 1915, add_ss_ratio: 0, safety_percentage: 0, mape: 10,
    sales_history: [{ month: 1, year: 2026, actual_sales: 100 }],
    monthly_data: [
        { month: 1, year: 2026, base_forecast: 1000, final_forecast: 1000, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: "AUTO", actual_sales: null, need_buy: true },
    ],
    safety_stock_summary: null,
    recipe_safety_stock_avg: 915,
    effective_safety_stock: 915,
    total_need: 1000,
    total_need_horizon_effective: 1,
    net_stock: -25,
    open_po_quantity: 0,
    open_po_monthly: [],
    available_stock: -25,
    recommendation_quantity: 1025,
    total_need_horizon: null,
    work_order_status: null,
    work_order_quantity: null,
    planning: {
        source: "FG_BOM", group: "FFO", supplier_priority_valid: true, purchase_category: "LOCAL", work_order_id: null, hidden_at: null, effective_horizon: 1,
        monthly: [{ month: 1, year: 2026, source_need: 1000, override_need: null, effective_need: 1000, locked: false }],
        safety_stock: 915, total_need: 1000, total_need_two_months: 1000, recommendation_quantity: 1025,
    },
};
const pairedRow: ResponseForecastRmDTO = { ...baseRow, current_stock: 890, paired_fg_stock: { fg_code: "KEM-GIF", rm_stock: 0, fg_stock: 890 } };
const memberRow: ResponseForecastRmDTO = {
    ...pairedRow,
    planning: {
        ...baseRow.planning!, group: "TESTER",
        anchor: { role: "MEMBER", group_id: 1, group_name: "Grup Kertas", sheets: 100, packs: 1, paired_fg_stock: 12, coverage_months: 0, anchor_overridden: false, minimum_order_packs: null, minimum_order_stock_quantity: null },
    },
};
const periods = [{ month: 1, year: 2026 }];

function TestTable({ row, columns }: { row: ResponseForecastRmDTO; columns: ColumnDef<ResponseForecastRmDTO>[] }) {
    const table = useReactTable({ data: [row], columns, getCoreRowModel: getCoreRowModel() });
    return (
        <QueryClientProvider client={new QueryClient()}>
            <table>
                <tbody>
                    {table.getRowModel().rows.map((tableRow) => (
                        <tr key={tableRow.id}>
                            {tableRow.getVisibleCells().map((cell) => <td key={cell.id} data-testid={cell.column.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}
                        </tr>
                    ))}
                </tbody>
            </table>
        </QueryClientProvider>
    );
}

const recommendationColumns = (group: "FFO" | "TESTER") => getRmRecommendationColumns({
    periods, group, fgForecastActive: true,
    onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn(), onWorkOrder: vi.fn(), onEditHorizon: vi.fn(), onEditNeed: vi.fn(),
});
const planningColumns = (planningMode: boolean) => getPlanningColumns({ planningMode, periodsLength: 1, onWorkOrder: vi.fn(), group: planningMode ? "FFO" : undefined });
const cellText = (id: string) => screen.getByTestId(id).textContent;

describe("Recommendation Net Stock sub-line (ui.md item 1)", () => {
    test("a paired row shows the sum, then (RM x + FG y)", () => {
        render(<TestTable row={pairedRow} columns={recommendationColumns("FFO")} />);
        expect(cellText("net_stock")).toContain("Stok: 890 (RM 0 + FG 890)");
    });

    test("a row without paired_fg_stock stays as today", () => {
        render(<TestTable row={baseRow} columns={recommendationColumns("FFO")} />);
        expect(cellText("net_stock")).toContain("Stok fisik: 50");
        expect(cellText("net_stock")).not.toContain("RM ");
    });

    test("an anchor member row keeps its own label and the Stok FG pasangan column", () => {
        render(<TestTable row={memberRow} columns={recommendationColumns("TESTER")} />);
        expect(cellText("net_stock")).toContain("Stok FG: 890");
        expect(cellText("net_stock")).not.toContain("RM 0 + FG");
        expect(cellText("anchor_paired_fg_stock")).toBe("12pcs");
    });
});

describe("Planning Stok column and Net Stock sub-line (ui.md item 2)", () => {
    test("the Stok column shows the sum with the sub-text RM x + FG y", () => {
        render(<TestTable row={pairedRow} columns={planningColumns(true)} />);
        expect(cellText("current_stock")).toBe("890RM 0 + FG 890");
    });

    test("the Net Stock sub-line shows the sum only", () => {
        render(<TestTable row={pairedRow} columns={planningColumns(true)} />);
        expect(cellText("net_stock")).toContain("Stok: 890");
        expect(cellText("net_stock")).not.toContain("RM 0 + FG");
    });

    test("a row without paired_fg_stock stays as today", () => {
        render(<TestTable row={baseRow} columns={planningColumns(true)} />);
        expect(cellText("current_stock")).toBe("50");
        expect(cellText("net_stock")).toContain("Stok fisik: 50");
    });
});

describe("Master RM (ui.md item 7, AC7a)", () => {
    const masterColumns = () => getForecastRmColumns({ periods, onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn(), onWorkOrder: vi.fn(), fgForecastActive: true });

    test("Need Purchase is Final Forecast Bulan 1 minus the summed current_stock", () => {
        render(<TestTable row={pairedRow} columns={masterColumns()} />);
        expect(cellText("need_produce")).toBe("Pembelian 110");
    });

    test("the stock column shows no sub-text", () => {
        render(<TestTable row={pairedRow} columns={masterColumns()} />);
        expect(cellText("current_stock")).toBe("890");
        expect(screen.queryByText(/RM 0 \+ FG 890/)).toBeNull();
    });
});

describe("Work Order dialog stock line (ui.md item 6)", () => {
    const renderDialog = (row: ResponseForecastRmDTO) => render(
        <QueryClientProvider client={new QueryClient()}>
            <WorkOrderDialog row={row} month={1} year={2026} onOpenChange={vi.fn()} onOpenHistory={vi.fn()} />
        </QueryClientProvider>,
    );

    test("a paired row uses the Recommendation text", () => {
        renderDialog(pairedRow);
        expect(screen.getByText("Stok: 890 (RM 0 + FG 890)")).toBeTruthy();
    });

    test("a row without paired_fg_stock stays as today", () => {
        renderDialog(baseRow);
        expect(screen.getByText("Stok fisik: 50")).toBeTruthy();
    });

    test("an anchor member row keeps its own label", () => {
        renderDialog(memberRow);
        expect(screen.getByText("Stok FG: 890")).toBeTruthy();
    });
});
