/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { act, render, screen, within } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { describe, expect, it, vi } from "vitest";
import { SkuCell, getForecastColumns } from "@/features/forecast/components/columns";
import { getForecastOthersColumns } from "@/features/forecast/others/components/columns";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { simulateTabOrderFocus } from "../keyboard";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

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
    "total_demand",
    "current_stock",
    "need_produce",
    "actions",
];

function OthersTable({ row }: { row: ResponseForecastDTO }) {
    const columns = getForecastOthersColumns({
        periods: [{ month: 1, year: 2026 }],
        salesHistoryView: 3,
        onEditBase: () => {}, onResetRow: () => {},
    });
    const table = useReactTable({ data: [row], columns: columns.filter((column) => column.id === "forecast-values"), getCoreRowModel: getCoreRowModel() });
    return <table><tbody>{table.getRowModel().rows.map((r) => <tr key={r.id}>
        {r.getVisibleCells().map((cell) => <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}
    </tr>)}</tbody></table>;
}

function OthersForecastHeader() {
    const columns = getForecastOthersColumns({
        periods: [{ month: 1, year: 2026 }],
        salesHistoryView: 3,
        onEditBase: () => {}, onResetRow: () => {},
    });
    const table = useReactTable({ data: [mockRow()], columns: columns.filter((column) => column.id === "forecast-values"), getCoreRowModel: getCoreRowModel() });
    return <table><thead>{table.getHeaderGroups().map((group) => <tr key={group.id}>
        {group.headers.map((header) => <th key={header.id}>{flexRender(header.column.columnDef.header, header.getContext())}</th>)}
    </tr>)}</thead></table>;
}

describe("Others Forecast header (BR1, BR12)", () => {
    it("does not show the Safety Stock Toko + Gudang legend", () => {
        render(<OthersForecastHeader />);
        expect(screen.getByText("Jan 2026")).toBeTruthy();
        expect(screen.queryByText(/sudah termasuk Safety Stock Toko \+ Gudang/)).toBeNull();
    });
});

describe("Others allocated monthly values", () => {
    const allocatedMonth: ResponseForecastDTO["monthly_data"][number] = {
        month: 1, year: 2026, base_forecast: 500, gross_forecast: 500, final_forecast: 0,
        trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0,
        safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: null,
        mape: null, actual_sales: null,
    };
    it.each([false, true])("shows input, stock allocation, and Net with adjust permission=%s", (canAdjust) => {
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
        expect(cells[0]?.textContent).toContain("500");
        expect(cells[0]?.textContent).toContain("−Stok 500");
        expect(cells[0]?.textContent).toContain("Net 0");
    });

    it("makes a finalized month focusable without an edit button", () => {
        permissionState.permissions = new Set(["forecast:adjust"]);
        const month = { ...allocatedMonth, status: "FINALIZED" as const };
        render(<OthersTable row={mockRow({ monthly_data: [month] })} />);
        expect(screen.queryByRole("button", { name: /Ubah forecast/ })).toBeNull();
        expect(screen.getByRole("group", { name: /periode sudah difinalisasi/ }).tabIndex).toBe(0);
    });

    it("shows a dash for a missing month without permission", () => {
        permissionState.permissions = new Set();
        render(<OthersTable row={mockRow({ monthly_data: [] })} />);
        expect(screen.getAllByRole("cell")[0]?.textContent).toBe("—");
    });

    it("offers an edit action for a missing month with permission", () => {
        permissionState.permissions = new Set(["forecast:adjust"]);
        render(<OthersTable row={mockRow({ monthly_data: [] })} />);
        expect(screen.getByRole("button", { name: /Ubah forecast .*belum ada data/ })).toBeTruthy();
        expect(screen.getAllByRole("cell")[0]?.textContent).toBe("—");
    });

    it("opens the allocation tooltip on keyboard focus without permission", async () => {
        permissionState.permissions = new Set();
        render(<OthersTable row={mockRow({ monthly_data: [allocatedMonth] })} />);
        act(() => screen.getByRole("group", { name: /Forecast Parfum A/ }).focus());
        expect((await screen.findByRole("tooltip")).textContent).toContain("Forecast bersih (Net)");
    });

    it("shows zero allocation without a minus sign in the tooltip", async () => {
        permissionState.permissions = new Set();
        const month = { ...allocatedMonth, base_forecast: 100, gross_forecast: 100, final_forecast: 100 };
        render(<OthersTable row={mockRow({ monthly_data: [month] })} />);
        act(() => screen.getByRole("group", { name: /Forecast Parfum A/ }).focus());
        const tooltip = await screen.findByRole("tooltip");
        expect(tooltip.textContent).toContain("Alokasi stok 0");
        expect(tooltip.textContent).not.toContain("−0");
    });

    it("shows only input when no stock is allocated", () => {
        const month: ResponseForecastDTO["monthly_data"][number] = {
            month: 1, year: 2026, base_forecast: 100, gross_forecast: 100, final_forecast: 100,
            trend: "STABLE", status: "DRAFT", is_actionable: true,
            additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0,
            system_ratio: 0, model_used: null, mape: null, actual_sales: null,
        };
        render(<OthersTable row={mockRow({ monthly_data: [month] })} />);
        const cell = screen.getAllByRole("cell")[0];
        expect(cell?.textContent).toBe("100");
        expect(cell?.textContent).not.toContain("Stok");
        expect(cell?.textContent).not.toContain("Net");
    });
});

function mockRow(overrides: Partial<ResponseForecastDTO> = {}): ResponseForecastDTO {
    return {
        item_id: "11111111-1111-4111-8111-111111111111",
        sku: "FG001",
        name: "Parfum A",
        category_name: "Parfum",
        size: 100,
        unit_name: "ML",
        forecast_group: null,
        z_value: 1.65,
        lead_time: 30,
        current_stock: 10,
        need_produce: 5,
        total_forecast: 120,
        safety_stock: 15, safety_stock_outlet: 6, safety_stock_warehouse: 0, safety_stock_warehouse_percentage: 0,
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
    salesHistoryView,
    showPercentages = false,
    periods = [{ month: 1, year: 2026 }],
    row = mockRow(),
}: {
    fgForecastActive: boolean;
    salesHistoryView?: number;
    showPercentages?: boolean;
    periods?: { month: number; year: number }[];
    row?: ResponseForecastDTO;
}) {
    const columns = getForecastColumns({
        periods,
        fgForecastActive,
        salesHistoryView,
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

    it("shows SKU as the first data column and Nama second, in the full and the inactive layout (AC7)", () => {
        for (const fgForecastActive of [true, false]) {
            const { unmount } = render(<TestTable fgForecastActive={fgForecastActive} />);
            const headers = screen.getAllByRole("columnheader").map((header) => header.textContent?.trim());
            expect(headers.slice(0, 2)).toEqual(["SKU", "Nama"]);
            const firstRow = screen.getAllByRole("row")[1];
            if (!firstRow) throw new Error("The row is missing");
            expect(within(firstRow).getAllByRole("cell")[0]?.textContent).toContain("FG001");
            expect(within(firstRow).getAllByRole("cell")[1]?.textContent).toContain("Parfum A");
            expect(screen.queryByText("Nama FG")).toBeNull();
            expect(screen.queryByText("Kode")).toBeNull();
            unmount();
        }
    });

    it("shows percentage parameters after Nama and replaces System/Manual safety", () => {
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
        // The Sales History MoM chips also use a dash, so the Acuan badge is read by its own title.
        expect(screen.getByTitle("Persentase EDAR acuan pada parameter FG.").textContent).toBe("—");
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

    it("shows the display-filter months in the Sales History header, not the calculation window", () => {
        render(<TestTable fgForecastActive salesHistoryView={6} />);

        expect(screen.getByText("Sales History · MoM")).toBeTruthy();
        // Six header chips end at the month before the January 2026 period.
        for (const label of ["Jul 2025", "Agu 2025", "Sep 2025", "Okt 2025", "Nov 2025", "Des 2025"]) expect(screen.getByText(label)).toBeTruthy();
    });

    it("shows the last months of the display filter with a MoM chip under each value", () => {
        const row = mockRow({ sales_history: [
            { month: 9, year: 2025, actual_sales: 0 },
            { month: 10, year: 2025, actual_sales: 400 },
            { month: 11, year: 2025, actual_sales: 380 },
            { month: 12, year: 2025, actual_sales: 380 },
        ] });
        render(<TestTable fgForecastActive salesHistoryView={3} row={row} />);

        expect(screen.queryByLabelText("Actual Sep 2025")).toBeNull();
        expect(screen.getByLabelText("Actual Okt 2025").textContent).toBe("400");
        // October reads September (0, not shown): no MoM. November falls 5%. December is flat.
        expect(screen.getByLabelText("MoM Okt 2025").textContent).toBe("—");
        expect(screen.getByLabelText("MoM Nov 2025").textContent).toBe("▼ −5,0%");
        expect(screen.getByLabelText("MoM Nov 2025").className).toContain("text-destructive");
        expect(screen.getByLabelText("MoM Des 2025").textContent).toBe("0,0%");
    });

    it("shows a rise in the success token with an arrow and a sign", () => {
        render(<TestTable fgForecastActive salesHistoryView={3} />);
        // Fixture: 80 → 90 → 100.
        expect(screen.getByLabelText("MoM Nov 2025").textContent).toBe("▲ +12,5%");
        expect(screen.getByLabelText("MoM Nov 2025").className).toContain("text-success");
        expect(screen.getByLabelText("MoM Des 2025").textContent).toBe("▲ +11,1%");
    });

    it("Safety Stock column shows FC Safety only; Toko and Gudang show under the M1 cell without a hover", () => {
        const month: ResponseForecastDTO["monthly_data"][number] = {
            month: 1, year: 2026, base_forecast: 1000, gross_forecast: 1280, safety_addition: 280, final_forecast: 780,
            trend: "STABLE", status: "DRAFT", is_actionable: true,
            additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0,
            system_ratio: 0, model_used: "PERCENTAGE", mape: null, actual_sales: null,
        };
        render(<TestTable fgForecastActive row={mockRow({
            monthly_data: [month], safety_stock: 150, safety_stock_outlet: 120, safety_stock_warehouse: 160, safety_stock_warehouse_percentage: 20,
        })} />, { wrapper });

        expect(screen.getByLabelText("Safety Stock FC 150").textContent).toBe("150");
        expect(screen.queryByText(/FC 150 \+ Toko/)).toBeNull();
        expect(screen.getByText("+Toko 120")).toBeTruthy();
        expect(screen.getByText("+Gudang 160")).toBeTruthy();
        expect(screen.getByLabelText("Forecast Jan 2026 sudah termasuk Safety Stock Toko 120 dan Gudang 160")).toBeTruthy();
        expect(screen.getByText("Forecast Percentage sudah termasuk Safety Stock Toko + Gudang di bulan penerapan (Top 6 atau Lainnya).")).toBeTruthy();
    });

    it("shows the Toko and Gudang note under each Percentage month with an addition, and not under a month without one", () => {
        const m1: ResponseForecastDTO["monthly_data"][number] = {
            month: 1, year: 2026, base_forecast: 1000, gross_forecast: 1000, safety_addition: 0, final_forecast: 1000,
            trend: "STABLE", status: "DRAFT", is_actionable: true,
            additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0,
            system_ratio: 0, model_used: "PERCENTAGE", mape: null, actual_sales: null,
        };
        const m2: ResponseForecastDTO["monthly_data"][number] = {
            month: 2, year: 2026, base_forecast: 900, gross_forecast: 1180, safety_addition: 280, final_forecast: 1180,
            trend: "STABLE", status: "DRAFT", is_actionable: true,
            additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0,
            system_ratio: 0, model_used: "PERCENTAGE", mape: null, actual_sales: null,
        };
        render(<TestTable fgForecastActive periods={[{ month: 1, year: 2026 }, { month: 2, year: 2026 }]} row={mockRow({
            monthly_data: [m1, m2], safety_stock_outlet: 120, safety_stock_warehouse: 160, safety_stock_warehouse_percentage: 20,
        })} />, { wrapper });

        expect(screen.queryByLabelText(/^Forecast Jan 2026 sudah termasuk/)).toBeNull();
        const note = screen.getByLabelText("Forecast Feb 2026 sudah termasuk Safety Stock Toko 120 dan Gudang 160");
        expect(within(note).getByText("+Toko 120")).toBeTruthy();
        expect(within(note).getByText("+Gudang 160")).toBeTruthy();
    });

    it("AC15: shows +Toko 120 and +Gudang 160 under M1–M3 only when n is 3", () => {
        const months = [1, 2, 3, 4, 5, 6].map((month): ResponseForecastDTO["monthly_data"][number] => ({
            month, year: 2026, base_forecast: 1000, gross_forecast: month <= 3 ? 1280 : 1000, safety_addition: month <= 3 ? 280 : 0, final_forecast: month <= 3 ? 1280 : 1000,
            trend: "STABLE", status: "DRAFT", is_actionable: true,
            additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0,
            system_ratio: 0, model_used: "PERCENTAGE", mape: null, actual_sales: null,
        }));
        render(<TestTable fgForecastActive periods={months.map(({ month, year }) => ({ month, year }))} row={mockRow({
            monthly_data: months, safety_stock_outlet: 120, safety_stock_warehouse: 160, safety_stock_warehouse_percentage: 20,
        })} />, { wrapper });

        expect(screen.getAllByText("+Toko 120")).toHaveLength(3);
        expect(screen.getAllByText("+Gudang 160")).toHaveLength(3);
        for (const label of ["Jan", "Feb", "Mar"]) {
            expect(screen.getByLabelText(`Forecast ${label} 2026 sudah termasuk Safety Stock Toko 120 dan Gudang 160`)).toBeTruthy();
        }
        for (const label of ["Apr", "Mei", "Jun"]) {
            expect(screen.queryByLabelText(new RegExp(`^Forecast ${label} 2026 sudah termasuk`))).toBeNull();
        }
    });

    it("explains Total Fc in the application-month Percentage wording", async () => {
        render(<TestTable fgForecastActive />, { wrapper });
        await act(async () => {
            screen.getByRole("button", { name: "Lihat formula Total Forecast" }).focus();
        });
        const tooltip = await screen.findByRole("tooltip");
        expect(within(tooltip).getByText("Final Forecast bulan Percentage di dalam bulan penerapan sudah termasuk Safety Stock Toko dan Gudang.")).toBeTruthy();
    });

    it("explains Total Demand in the application-month Percentage wording", async () => {
        render(<TestTable fgForecastActive />, { wrapper });
        await act(async () => {
            screen.getByRole("button", { name: "Lihat formula Total Demand" }).focus();
        });
        const tooltip = await screen.findByRole("tooltip");
        expect(within(tooltip).getByText("Metode mengikuti baris Forecast M1 tiap FG. Forecast M1 Model sudah termasuk Safety Stock FC, jadi tidak ditambah lagi. FG tanpa baris M1 memakai rumus Percentage. Safety Stock Toko dan Gudang sudah di dalam Total Fc lewat bulan Forecast Percentage di dalam bulan penerapan.")).toBeTruthy();
    });

    it("shows no Toko and Gudang note when the month has no addition", () => {
        const month: ResponseForecastDTO["monthly_data"][number] = {
            month: 1, year: 2026, base_forecast: 1000, gross_forecast: 1000, final_forecast: 1000,
            trend: "STABLE", status: "DRAFT", is_actionable: true,
            additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0,
            system_ratio: 0, model_used: "PERCENTAGE", mape: null, actual_sales: null,
        };
        render(<TestTable fgForecastActive row={mockRow({ monthly_data: [month], safety_stock_outlet: 0 })} />, { wrapper });
        expect(screen.queryByText(/^\+Toko/)).toBeNull();
        expect(screen.queryByText(/^\+Gudang/)).toBeNull();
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
        expect(screen.getAllByRole("cell")[9]!.textContent).toContain(expected);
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
        expect(getForecastOthersColumns({ ...options, onEditBase: vi.fn(), salesHistoryView: 3 }).some((column) => column.id === "actions")).toBe(false);
    });
});

const T3_SENTENCES = [
    "Model tidak memakai Window Safety Stock.",
    "% Safety manual tidak mengubah angka ini.",
    "Nilai disimpan saat run.",
    "Saat FG Forecast aktif, Forecast RM menghitung bagian safety M1 untuk FG Model biasa, yaitu FG selain FG Others yang tidak dihitung sebagai anggota grup anchor.",
    "Bagian itu adalah Base M1 dikali jumlah % Safety sistem dan % Safety manual, minimal 0, pada bulan pertama run.",
    "Tanpa baris Safety Stock FC, bagian ini 0.",
    "Kebutuhan M1 bahan memakai Final M1 FG dikurangi bagian itu, minimal 0.",
    "Bagian itu, dibulatkan ke unit FG, menjadi safety FG untuk Safety Stock bahan.",
    "Angkanya bisa berbeda dari kolom ini.",
    "Pada bulan lain, Forecast RM memakai angka kolom ini.",
    "Kasus lain memakai aturan yang sudah ada.",
    "FG Model tidak mendapat Safety Stock Toko dan Gudang.",
];

describe("AC13 T3: Safety Stock FC (Model) hint", () => {
    it("is in the tab order and states the Model rule in full sentences without the old claims", async () => {
        render(<TestTable fgForecastActive showPercentages={false} />);
        const trigger = screen.getByRole("button", { name: "Lihat formula Safety Stock FC (Model)" });
        await simulateTabOrderFocus(trigger);
        const text = (await screen.findByRole("tooltip")).textContent ?? "";
        for (const sentence of T3_SENTENCES) expect(text).toContain(sentence);
        expect(text).not.toContain("tidak ditambahkan lagi");
        expect(text).not.toContain("tidak menambahkannya lagi");
        await act(async () => { trigger.blur(); });
    });
});

const T6_SENTENCES = [
    "Safety Stock RM = Safety Stock FC × resep BOM untuk FG dengan baris M1 Percentage.",
    "Saat FG Forecast aktif, FG Model biasa pada bulan pertama run dengan baris Safety Stock FC memakai bagian safety M1, yaitu Base M1 dikali jumlah % Safety sistem dan % Safety manual, minimal 0.",
    "Pada bulan lain, FG Model biasa memakai Safety Stock FC.",
    "Kasus lain memakai aturan yang sudah ada.",
];

describe("AC13 T6: Safety Stock FC (Percentage) hint", () => {
    it("is in the tab order and names the Model case of an M1 row", async () => {
        render(<TestTable fgForecastActive showPercentages />);
        const trigger = screen.getByRole("button", { name: "Lihat formula Safety Stock FC (Percentage)" });
        await simulateTabOrderFocus(trigger);
        const text = (await screen.findByRole("tooltip")).textContent ?? "";
        for (const sentence of T6_SENTENCES) expect(text).toContain(sentence);
        await act(async () => { trigger.blur(); });
    });
});
