/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { describe, expect, it, vi } from "vitest";
import { SkuCell, getForecastColumns } from "@/features/forecast/components/columns";
import { getForecastOthersColumns } from "@/features/forecast/others/components/columns";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((p) => permissionState.permissions.has(p)),
        hasAll: (permissions: string[]) => permissions.every((p) => permissionState.permissions.has(p)),
    }),
}));

vi.mock("@/features/forecast/use.forecast", () => ({
    useFormForecastManualUpdate: () => ({ mutate: vi.fn(), isPending: false }),
}));

const ACTIF_COLUMN_IDS = [
    "fg_code",
    "fg_name",
    "sales-history",
    "forecast-values",
    "add_ss_ratio",
    "total_forecast",
    "safety_stock",
    "safety_stock_outlet",
    "total_demand",
    "current_stock",
    "need_produce",
    "actions",
];

function OthersTable({ row }: { row: ResponseForecastDTO }) {
    const columns = getForecastOthersColumns({
        periods: [{ month: 1, year: 2026 }],
        safetyWindowMonths: 4, salesHistoryMonths: 3,
        onEditBase: () => {}, onResetRow: () => {},
    });
    const table = useReactTable({ data: [row], columns: columns.filter((column) => column.id === "forecast-values"), getCoreRowModel: getCoreRowModel() });
    return <table><tbody>{table.getRowModel().rows.map((r) => <tr key={r.id}>
        {r.getVisibleCells().map((cell) => <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}
    </tr>)}</tbody></table>;
}

describe("Others allocated monthly values", () => {
    it.each([false, true])("shows allocated final with adjust permission=%s", (canAdjust) => {
        permissionState.permissions = new Set(canAdjust ? ["forecast:adjust"] : []);
        const month: ResponseForecastDTO["monthly_data"][number] = {
            month: 1, year: 2026, base_forecast: 500, gross_forecast: 500, final_forecast: 0,
            trend: "STABLE", status: "DRAFT", is_actionable: true,
            additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0,
            system_ratio: 0, model_used: null, mape: null, actual_sales: null,
        };
        render(<OthersTable row={mockRow({ monthly_data: [month], need_produce: 0, stock_surplus: 1000 })} />);
        const cells = screen.getAllByRole("cell");
        expect(cells[0]?.textContent).toContain("0");
        expect(cells[0]?.textContent).not.toContain("500");
    });
});

function mockRow(overrides: Partial<ResponseForecastDTO> = {}): ResponseForecastDTO {
    return {
        fg_slug: "fg-1",
        fg_code: "FG001",
        fg_name: "Parfum A",
        fg_category: "Parfum",
        fg_size: 100,
        fg_unit: "ML",
        forecast_group: null,
        z_value: 1.65,
        lead_time: 30,
        current_stock: 10,
        need_produce: 5,
        total_forecast: 120,
        safety_stock: 15, safety_stock_outlet: 6,
        total_demand: 135,
        stock_surplus: 0,
        stock_covered_until: null,
        add_ss_ratio: 3,
        safety_percentage: overrides.safety_percentage ?? 0,
        distribution_percentage: 60.25,
        reference_distribution_percentage: 50.5,
        sales_history: [
            { month: 10, year: 2025, actual_sales: 80 },
            { month: 11, year: 2025, actual_sales: 90 },
            { month: 12, year: 2025, actual_sales: 100 },
        ],
        monthly_data: [],
        safety_stock_summary: {
            safety_stock_quantity: 15,
            safety_stock_ratio: 15,
            mean_absolute_error: 5,
            last_updated: new Date("2026-01-01"),
        },
        ...overrides,
        mape: overrides.mape ?? null,
    };
}

function TestTable({
    fgForecastActive,
    salesHistoryMonths,
    showPercentages = false,
    row = mockRow(),
}: {
    fgForecastActive: boolean;
    salesHistoryMonths?: number;
    showPercentages?: boolean;
    row?: ResponseForecastDTO;
}) {
    const columns = getForecastColumns({
        periods: [{ month: 1, year: 2026 }],
        fgForecastActive,
        salesHistoryMonths,
        showPercentages,
        onEditSafetyRatio: vi.fn(),
        onRunRow: vi.fn(),
        onResetRow: vi.fn(),
    });
    const table = useReactTable({ data: [row], columns, getCoreRowModel: getCoreRowModel() });

    return (
        <table>
            <thead>
                {table.getHeaderGroups().map((group) => (
                    <tr key={group.id}>
                        {group.headers.map((header) => (
                            <th key={header.id}>
                                {flexRender(header.column.columnDef.header, header.getContext())}
                            </th>
                        ))}
                    </tr>
                ))}
            </thead>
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

function wrapper({ children }: { children: ReactNode }) {
    return <div>{children}</div>;
}

describe("getForecastColumns", () => {
    const handlers = {
        onEditSafetyRatio: vi.fn(),
        onRunRow: vi.fn(),
        onResetRow: vi.fn(),
    };

    it("shows percentage parameters after Nama FG and replaces System/Manual safety", () => {
        const columns = getForecastColumns({ periods: [{ month: 1, year: 2026 }],
            fgForecastActive: true, showPercentages: true, ...handlers });
        expect(columns.slice(0, 5).map((column) => column.id)).toEqual([
            "fg_code", "fg_name", "distribution_percentage", "reference_distribution_percentage", "safety_percentage",
        ]);
        expect(columns.some((column) => column.id === "add_ss_ratio")).toBe(false);
        render(<TestTable fgForecastActive showPercentages row={mockRow({ safety_percentage: 25 })} />);
        expect(screen.getByRole("columnheader", { name: "%EDAR" })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "%ACUAN" })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "%SAFETY" })).toBeTruthy();
        expect(screen.getByText("60,25%")).toBeTruthy();
        expect(screen.getByText("50,5%")).toBeTruthy();
        expect(screen.getByText("25%")).toBeTruthy();
        expect(screen.queryByText("System")).toBeNull();
        expect(screen.queryByText("Manual")).toBeNull();
    });

    it("preserves zero percentages and renders missing Acuan as a dash", () => {
        render(<TestTable fgForecastActive showPercentages row={mockRow({
            distribution_percentage: 0, reference_distribution_percentage: null, safety_percentage: 0,
        })} />);
        expect(screen.getAllByText("0%")).toHaveLength(2);
        expect(screen.getByText("—")).toBeTruthy();
    });

    it("shows unavailable historical percentages instead of current master values", () => {
        render(<TestTable fgForecastActive showPercentages row={mockRow({ percentage_snapshot_available: false })} />);
        expect(screen.getAllByTitle("Snapshot persentase historis belum tersedia untuk data lama.")).toHaveLength(3);
        expect(screen.queryByText("60,25%")).toBeNull();
        expect(screen.queryByText("50,5%")).toBeNull();
    });

    it("keeps percentage parameters hidden while Forecast FG is inactive", () => {
        const columns = getForecastColumns({ periods: [{ month: 1, year: 2026 }],
            fgForecastActive: false, showPercentages: true, ...handlers });
        expect(columns.map((column) => column.id)).toEqual(["fg_code", "fg_name", "sales-history", "mape"]);
    });

    it("includes backend MAPE when fgForecastActive is false", () => {
        const columns = getForecastColumns({
            periods: [{ month: 1, year: 2026 }],
            fgForecastActive: false,
            ...handlers,
        });

        expect(columns.map((c) => c.id)).toEqual(["fg_code", "fg_name", "sales-history", "mape"]);

        render(<TestTable fgForecastActive={false} row={mockRow({ mape: 12.345 })} />);
        expect(screen.getByText("MAPE")).toBeTruthy();
        expect(screen.getByText("12.35%")).toBeTruthy();
    });

    it("includes configured month count in active Sales History header", () => {
        render(<TestTable fgForecastActive salesHistoryMonths={6} />);

        expect(screen.getByText("Sales History (6 bln)")).toBeTruthy();
    });

    it.each(["ETS", "PERCENTAGE"] as const)(
        "%s persisted anchor controls additional safety; Reset remains available",
        (model_used) => {
            permissionState.permissions = new Set(["forecast:adjust"]);
            render(<TestTable fgForecastActive row={mockRow({ monthly_data: [{
                month: 1, year: 2026, base_forecast: 100, gross_forecast: 100, final_forecast: 100,
                trend: "STABLE", status: "DRAFT", is_actionable: true,
                additional_ratio: 0, safety_stock_ratio: 15, add_ss_ratio: 0,
                system_ratio: 0, model_used, mape: null, actual_sales: null,
            }] })} />);
            const edit = screen.queryByRole("button", { name: /edit tambahan safety/i });
            if (model_used === "PERCENTAGE") expect(edit).toBeNull();
            else expect(edit).toBeTruthy();
            expect(screen.getByRole("button", { name: "Reset" })).toBeTruthy();
        },
    );

    it.each([
        { need: 200, surplus: 0, covered: null, expected: "Produksi 200" },
        { need: 0, surplus: 500, covered: null, expected: "✓ 500" },
        { need: 0, surplus: 1000, covered: { month: 3, year: 2026 }, expected: "s/d Mar 2026" },
    ])("renders the legacy Need Produce display", ({ need, surplus, covered, expected }) => {
        render(<TestTable fgForecastActive row={mockRow({
            need_produce: need,
            stock_surplus: surplus,
            stock_covered_until: covered,
        })} />);
        expect(screen.getAllByRole("cell")[10]!.textContent).toContain(expected);
    });

    it("returns 12 columns when fgForecastActive is true", () => {
        const columns = getForecastColumns({
            periods: [{ month: 1, year: 2026 }],
            fgForecastActive: true,
            ...handlers,
        });

        expect(columns).toHaveLength(ACTIF_COLUMN_IDS.length);
        expect(columns.map((c) => c.id)).toEqual(ACTIF_COLUMN_IDS);
    });

    it("defaults to the full column set when fgForecastActive is omitted", () => {
        const columns = getForecastColumns({
            periods: [{ month: 1, year: 2026 }],
            ...handlers,
        });

        expect(columns.map((c) => c.id)).toEqual(ACTIF_COLUMN_IDS);
    });

    it.each([true, false])(
        "hides Forecast group labels in active=%s mode",
        (fgForecastActive) => {
            render(
                <TestTable
                    fgForecastActive={fgForecastActive}
                    row={mockRow({
                        forecast_group: {
                            id: "0f3f56dc-51ae-4d91-ae77-4419ffca2e94",
                            name: "Rose",
                            role: "MAIN_BOTTLE",
                        },
                    })}
                />,
            );

            expect(screen.queryByText("Rose")).toBeNull();
        },
    );

    it("does not repeat an ungrouped label in Forecast rows", () => {
        render(<TestTable fgForecastActive row={mockRow()} />);

        expect(screen.queryByText("Belum Dikelompokkan")).toBeNull();
    });

    it.each([true, false])(
        "shows category, size, and UOM in active=%s mode",
        (fgForecastActive) => {
            render(<TestTable fgForecastActive={fgForecastActive} />);

            expect(screen.getByText("Parfum · 100 ml · ML")).toBeTruthy();
        },
    );
});

describe("SkuCell", () => {
    const row = mockRow();

    it("renders the Run icon when fgForecastActive is true and user has the run permission", () => {
        permissionState.permissions = new Set(["forecast:run"]);

        render(<SkuCell row={row} onRun={vi.fn()} fgForecastActive />, { wrapper });

        expect(screen.getByRole("button")).toBeTruthy();
        expect(screen.getByText("FG001")).toBeTruthy();
    });

    it("hides the Run icon when fgForecastActive is false regardless of permission", () => {
        permissionState.permissions = new Set(["forecast:run"]);

        render(<SkuCell row={row} onRun={vi.fn()} fgForecastActive={false} />, { wrapper });

        expect(screen.queryByRole("button")).toBeNull();
        expect(screen.getByText("FG001")).toBeTruthy();
    });
});


describe("archived Forecast controls", () => {
    it("removes reset columns independently of captured row status", () => {
        const options = { readOnly: true, periods: [{ month: 1, year: 2026 }], onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn() };
        expect(getForecastColumns(options).some((column) => column.id === "actions")).toBe(false);
        expect(getForecastOthersColumns({ ...options, onEditBase: vi.fn(), safetyWindowMonths: 4, salesHistoryMonths: 3 }).some((column) => column.id === "actions")).toBe(false);
    });
});
