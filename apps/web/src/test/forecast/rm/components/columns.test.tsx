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
    recipe_safety_stock_avg: 55.5,
};

function TestTable({ fgForecastActive = true, safetyWindowMonths = 4 }: { fgForecastActive?: boolean; safetyWindowMonths?: number }) {
    const columns = getForecastRmColumns({ periods: [{ month: 1, year: 2026 }], onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn(), fgForecastActive, safetyWindowMonths });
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

    test("renders the BOM safety avg column only when FG Forecast is inactive", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable fgForecastActive={false} />
            </QueryClientProvider>,
        );
        expect(screen.getByText("56")).toBeTruthy();
        expect(screen.getByText("Safety Stok (Avg 4Bln)")).toBeTruthy();
    });

    test("renders the configured safety window months in the avg column header", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable fgForecastActive={false} safetyWindowMonths={6} />
            </QueryClientProvider>,
        );
        expect(screen.getByText("Safety Stok (Avg 6Bln)")).toBeTruthy();
    });

    test("hides the Safety Stok (Avg 4Bln) column when FG Forecast is active (default formula mode)", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable fgForecastActive={true} />
            </QueryClientProvider>,
        );
        expect(screen.queryByText("Safety Stok (Avg 4Bln)")).toBeNull();
    });

    test("does not render the removed recipe recommendation columns", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable />
            </QueryClientProvider>,
        );
        expect(screen.queryByText("Kebutuhan (Resep)")).toBeNull();
        expect(screen.queryByText("Rekomendasi Beli")).toBeNull();
    });

    test("hides the Safety Stok and %Safety columns when FG Forecast is inactive", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable fgForecastActive={false} />
            </QueryClientProvider>,
        );
        expect(screen.queryByText("Safety Stok")).toBeNull();
        expect(screen.queryByText("%Safety")).toBeNull();
        expect(screen.queryByText("Safety Stok (Avg 4Bln)")).toBeTruthy();
    });
});