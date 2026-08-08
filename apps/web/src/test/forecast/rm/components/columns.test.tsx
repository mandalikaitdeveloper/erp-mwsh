// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getForecastRmColumns } from "@/features/forecast/rm/components/columns";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));

const rowData: ResponseForecastRmDTO = {
    rm_slug: "kain-katun", rm_code: "RM-001", rm_name: "Kain Katun",
    z_value: 1.65, lead_time: 14, current_stock: 50, need_produce: 20,
    total_forecast: 100, safety_stock: 10, total_demand: 110, add_ss_ratio: 0,
    sales_history: [
        { month: 11, year: 2025, actual_sales: 80 },
        { month: 12, year: 2025, actual_sales: 90 },
        { month: 1, year: 2026, actual_sales: 100 },
    ],
    monthly_data: [
        { month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: "AUTO", actual_sales: null },
    ],
    safety_stock_summary: null,
    recipe_forecast_needed: 422,
    recipe_recommendation_qty: 372,
    recipe_safety_stock_avg: 55.5,
    recipe_source_fg_count: 1,
};

function TestTable() {
    const columns = getForecastRmColumns({ periods: [{ month: 1, year: 2026 }], onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn() });
    const table = useReactTable({ data: [rowData], columns, getCoreRowModel: getCoreRowModel() });
    return (
        <table>
            <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                    <tr key={headerGroup.id}>
                        {headerGroup.headers.map((header) => (
                            <th key={header.id}>
                                {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                            </th>
                        ))}
                    </tr>
                ))}
            </thead>
            <tbody>
                {table.getRowModel().rows.map((row) => (
                    <tr key={row.id}>
                        {row.getVisibleCells().map((cell) => (
                            <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

describe("getForecastRmColumns", () => {
    test("renders the RM code and name", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable />
            </QueryClientProvider>,
        );
        expect(screen.getByText("RM-001")).toBeTruthy();
        expect(screen.getByText("Kain Katun")).toBeTruthy();
    });

    test("names the RM column header 'Nama RM', not the FG source's 'Nama FG'", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable />
            </QueryClientProvider>,
        );
        expect(screen.getByText("Nama RM")).toBeTruthy();
        expect(screen.queryByText("Nama FG")).toBeNull();
    });

    test("renders the recipe-recommendation columns", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable />
            </QueryClientProvider>,
        );
        expect(screen.getByText("422")).toBeTruthy();
        expect(screen.getByText("372")).toBeTruthy();
        expect(screen.getByText("56")).toBeTruthy();
    });

    test("renders '-' for recipe columns when the RM has no recipe linkage", () => {
        function ZeroLinkageTable() {
            const columns = getForecastRmColumns({ periods: [{ month: 1, year: 2026 }], onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn() });
            const zeroRow = { ...rowData, recipe_forecast_needed: 0, recipe_recommendation_qty: 0, recipe_source_fg_count: 0 };
            const table = useReactTable({ data: [zeroRow], columns, getCoreRowModel: getCoreRowModel() });
            return (
                <table>
                    <tbody>
                        {table.getRowModel().rows.map((row) => (
                            <tr key={row.id}>
                                {row.getVisibleCells().map((cell) => (
                                    <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            );
        }
        render(
            <QueryClientProvider client={new QueryClient()}>
                <ZeroLinkageTable />
            </QueryClientProvider>,
        );
        expect(screen.getAllByText("-").length).toBeGreaterThanOrEqual(2);
    });
});