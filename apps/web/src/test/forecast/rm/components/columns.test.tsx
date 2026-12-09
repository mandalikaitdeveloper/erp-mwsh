// @vitest-environment jsdom
import { afterEach, describe, test, expect, vi } from "vitest";
import type { ReactNode } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getPlanningColumns } from "@/features/forecast/rm/components/planning-columns";
import { getForecastRmColumns } from "@/features/forecast/rm/components/columns";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { simulateTabOrderFocus } from "../../keyboard";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const denied = vi.hoisted(() => new Set<string>());
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => !denied.has(key) }) }));

const rowData: ResponseForecastRmDTO = {
    item_id: "kain-katun", sku: "RM-001", name: "Kain Katun", item_type: "RM",
    z_value: 1.65, lead_time: 14, moq: 0, current_stock: 50, need_produce: 20,
    total_forecast: 100, safety_stock: 10, total_demand: 110, add_ss_ratio: 0, safety_percentage: 0, mape: 12.3456,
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

function TestTable({ onModelHistory = undefined, showModel = false, planningColumns = false, readOnly = false, planningMode = false, fgForecastActive = true, safetyWindowMonths = 4, salesHistoryMonths = 3, moq = 0, currentStock = 50, workOrderStatus = null, workOrderQuantity = null, mape = 12.3456, periods = [{ month: 1, year: 2026 }], monthlyData = rowData.monthly_data, rowOverrides = {} }: { onModelHistory?: (row: ResponseForecastRmDTO) => void; showModel?: boolean; planningColumns?: boolean; readOnly?: boolean; planningMode?: boolean; fgForecastActive?: boolean; safetyWindowMonths?: number; salesHistoryMonths?: number; moq?: number; currentStock?: number; workOrderStatus?: ResponseForecastRmDTO["work_order_status"]; workOrderQuantity?: number | null; mape?: number | null; periods?: { month: number; year: number }[]; monthlyData?: ResponseForecastRmDTO["monthly_data"]; rowOverrides?: Partial<ResponseForecastRmDTO> }) {
    const columns = planningColumns ? getPlanningColumns({ readOnly, periodsLength: periods.length, onWorkOrder: vi.fn() }) : getForecastRmColumns({ readOnly, planningMode, periods, showModel, onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn(), onWorkOrder: vi.fn(), onModelHistory, fgForecastActive, safetyWindowMonths, salesHistoryMonths });
    const table = useReactTable({ data: [{ ...rowData, moq, current_stock: currentStock, work_order_status: workOrderStatus, work_order_quantity: workOrderQuantity, mape, monthly_data: monthlyData, ...rowOverrides }], columns, getCoreRowModel: getCoreRowModel() });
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
    test("shows one RM model for all saved months", () => {
        const month = { ...rowData.monthly_data[0]!, model_used: "HOLT_WINTERS" as const };
        const client = new QueryClient();
        const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
        const { rerender } = render(
            <TestTable showModel fgForecastActive={false} periods={[{ month: 1, year: 2026 }, { month: 2, year: 2026 }]} monthlyData={[month, { ...month, month: 2 }]} />, { wrapper },
        );
        expect(screen.getAllByText("Model · Holt-Winters")).toHaveLength(1);
        rerender(<TestTable showModel fgForecastActive={false} monthlyData={[month, { ...month, month: 2, model_used: "LINEAR_REGRESSION" }]} />);
        expect(screen.queryByText(/Model ·/)).toBeNull();
    });

    test("shows the RM model with FG Forecast active when the gate allows it (AC2)", () => {
        const month = { ...rowData.monthly_data[0]!, model_used: "HOLT_WINTERS" as const };
        const client = new QueryClient();
        render(<QueryClientProvider client={client}><TestTable showModel fgForecastActive monthlyData={[month]} /></QueryClientProvider>);
        expect(screen.getAllByText("Model · Holt-Winters")).toHaveLength(1);
    });

    test("keeps independent engine controls when optional planning is absent", () => {
        const client = new QueryClient();
        const view = render(<QueryClientProvider client={client}><TestTable planningMode fgForecastActive={false} /></QueryClientProvider>);
        expect(screen.getByRole("button", { name: "NEED BUY Forecast Jan 2026" })).toBeTruthy();
        expect(screen.getAllByText("Planning tidak tersedia").length).toBeGreaterThan(0);
        view.rerender(<QueryClientProvider client={client}><TestTable planningMode fgForecastActive /></QueryClientProvider>);
        expect(screen.queryByRole("button", { name: "NEED BUY Forecast Jan 2026" })).toBeNull();
        expect(screen.getAllByText("Planning tidak tersedia").length).toBeGreaterThan(0);
    });
    test("planning Need Purchase uses the server amount without subtracting stock again", () => {
        render(<QueryClientProvider client={new QueryClient()}><TestTable planningMode rowOverrides={{ need_produce: 123 }} /></QueryClientProvider>);
        expect(screen.getByText("Pembelian 123")).toBeTruthy();
        expect(screen.queryByText("Pembelian 50")).toBeNull();
    });

    test("rm-notes: Master RM shows the Catatan column before AKSI with the read-month note", () => {
        const note = { text: "Order maju", version: 1, updated_by: "a@b.c", updated_at: new Date() };
        const columns = getForecastRmColumns({ periods: [{ month: 11, year: 2026 }], onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn(), onWorkOrder: vi.fn(), fgForecastActive: true });
        const ids = columns.map((column) => column.id);

        expect(ids.indexOf("note")).toBe(ids.indexOf("actions") - 1);
        render(<TestTable periods={[{ month: 11, year: 2026 }]} rowOverrides={{ note }} />);
        expect(screen.getByText("Order maju")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Ubah catatan" })).toBeTruthy();
    });

    describe("Riwayat Model row button", () => {
        afterEach(() => denied.clear());
        const renderTable = (props: Parameters<typeof TestTable>[0]) =>
            render(<QueryClientProvider client={new QueryClient()}><TestTable {...props} /></QueryClientProvider>);

        test("shows before Reset Forecast and opens the history of the row (AC16)", () => {
            const onModelHistory = vi.fn();
            renderTable({ fgForecastActive: false, onModelHistory });
            const history = screen.getByRole("button", { name: "Riwayat Model" });
            const reset = screen.getByRole("button", { name: "Reset Forecast" });

            expect(history.compareDocumentPosition(reset) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
            fireEvent.click(history);
            expect(onModelHistory).toHaveBeenCalledWith(expect.objectContaining({ item_id: "kain-katun" }));
        });

        test("is hidden while FG Forecast is active", () => {
            renderTable({ fgForecastActive: true, onModelHistory: vi.fn() });

            expect(screen.queryByRole("button", { name: "Riwayat Model" })).toBeNull();
        });

        test("is hidden when the view gives no handler (not Master RM)", () => {
            renderTable({ fgForecastActive: false });

            expect(screen.queryByRole("button", { name: "Riwayat Model" })).toBeNull();
        });

        test("shows for a reader without forecast:rm:adjust, who gets no Reset Forecast", () => {
            denied.add("forecast:rm:adjust");
            renderTable({ fgForecastActive: false, onModelHistory: vi.fn() });

            expect(screen.getByRole("button", { name: "Riwayat Model" })).toBeTruthy();
            expect(screen.queryByRole("button", { name: "Reset Forecast" })).toBeNull();
        });

        test("keeps the AKSI column in a read-only table, with the history button only", () => {
            renderTable({ readOnly: true, fgForecastActive: false, onModelHistory: vi.fn() });

            expect(screen.getByRole("columnheader", { name: "AKSI" })).toBeTruthy();
            expect(screen.getByRole("button", { name: "Riwayat Model" })).toBeTruthy();
            expect(screen.queryByRole("button", { name: "Reset Forecast" })).toBeNull();
        });

        test("is hidden without forecast:rm:read", () => {
            denied.add("forecast:rm:read");
            renderTable({ fgForecastActive: false, onModelHistory: vi.fn() });

            expect(screen.queryByRole("button", { name: "Riwayat Model" })).toBeNull();
        });

        test("a read-only table without the handler still has no AKSI column", () => {
            renderTable({ readOnly: true, fgForecastActive: false });

            expect(screen.queryByRole("columnheader", { name: "AKSI" })).toBeNull();
        });
    });

    describe("AC44: the Run action of an RM row (BR15)", () => {
        const runButtonsOfCodeCell = () => {
            const codeCell = screen.getByText("RM-001").closest("td");
            expect(codeCell).toBeTruthy();
            return within(codeCell as HTMLElement).queryAllByRole("button");
        };

        test("a regular RM row shows the Run action when FG Forecast is inactive", () => {
            render(<QueryClientProvider client={new QueryClient()}><TestTable fgForecastActive={false} rowOverrides={{ is_others: false }} /></QueryClientProvider>);
            expect(runButtonsOfCodeCell()).toHaveLength(1);
        });

        test("an Others RM row shows no Run action", () => {
            render(<QueryClientProvider client={new QueryClient()}><TestTable fgForecastActive={false} rowOverrides={{ is_others: true }} /></QueryClientProvider>);
            expect(screen.getByText("RM-001")).toBeTruthy();
            expect(runButtonsOfCodeCell()).toHaveLength(0);
        });

        test("a row without is_others behaves as a regular RM row", () => {
            render(<QueryClientProvider client={new QueryClient()}><TestTable fgForecastActive={false} /></QueryClientProvider>);
            expect(runButtonsOfCodeCell()).toHaveLength(1);
        });

        test("a regular RM row shows no Run action while FG Forecast is active", () => {
            render(<QueryClientProvider client={new QueryClient()}><TestTable fgForecastActive /></QueryClientProvider>);
            expect(runButtonsOfCodeCell()).toHaveLength(0);
        });
    });

    test("renders the RM code and name", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable />
            </QueryClientProvider>,
        );
        expect(screen.getByText("RM-001")).toBeTruthy();
        expect(screen.getByText("Kain Katun")).toBeTruthy();
    });

    test("renders the Lead Time and MOQ columns, placed before Riwayat Pemakaian", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable moq={25} />
            </QueryClientProvider>,
        );
        expect(screen.getByText("Lead Time")).toBeTruthy();
        expect(screen.getByText("MOQ")).toBeTruthy();
        expect(screen.getByText("14 hari")).toBeTruthy();
        expect(screen.getByText("25")).toBeTruthy();
        const headers = screen.getAllByRole("columnheader").map((h) => h.textContent);
        const leadIdx = headers.indexOf("Lead Time");
        const moqIdx = headers.indexOf("MOQ");
        const histIdx = headers.findIndex((header) => header?.startsWith("Riwayat Pemakaian (3 bln)"));
        expect(leadIdx).toBeGreaterThanOrEqual(0);
        expect(moqIdx).toBeGreaterThan(leadIdx);
        expect(histIdx).toBeGreaterThan(moqIdx);
    });

    test("names the identity columns 'SKU' and 'Nama' with the item type chip, not 'Kode' or 'Nama RM' (AC1)", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable />
            </QueryClientProvider>,
        );
        const headers = screen.getAllByRole("columnheader").map((h) => h.textContent?.trim());
        expect(headers[0]).toBe("SKU");
        expect(headers[1]).toBe("Nama");
        expect(screen.queryByText("Nama RM")).toBeNull();
        expect(screen.queryByText("Kode")).toBeNull();
        expect(screen.getByText("RM")).toBeTruthy();
    });

    test("renders the BOM safety avg column only when FG Forecast is inactive", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable fgForecastActive={false} rowOverrides={{ effective_safety_stock: 55.5 }} />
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

    test("renders the configured sales history months in the Riwayat Pemakaian header", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable salesHistoryMonths={2} />
            </QueryClientProvider>,
        );
        expect(screen.getByText(/Riwayat Pemakaian \(2 bln\)/)).toBeTruthy();
        expect(screen.getByText("Jumlah bulan diatur di Forecast FG")).toBeTruthy();
    });

    test("shows only the last months of the Forecast FG display filter", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable salesHistoryMonths={2} />
            </QueryClientProvider>,
        );
        // The fixture holds Nov 2025, Des 2025, and Jan 2026; a filter of 2 hides the oldest month.
        expect(screen.queryByText("Nov 2025")).toBeNull();
        expect(screen.getByText("Des 2025")).toBeTruthy();
        expect(screen.getByText("90")).toBeTruthy();
        expect(screen.queryByText("80")).toBeNull();
    });

    test("AC18: hovering a usage month shows the RM Issuance part and the BOM part", async () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable
                    salesHistoryMonths={1}
                    rowOverrides={{ sales_history: [{ month: 10, year: 2026, actual_sales: 1000, rm_issuance: 300, bom_usage: 700 }] }}
                />
            </QueryClientProvider>,
        );

        expect(screen.getByText("1.000")).toBeTruthy();
        const trigger = screen.getByRole("button", { name: /Rincian pemakaian Okt 2026/i });
        fireEvent.pointerMove(trigger, { pointerType: "mouse" });
        fireEvent.pointerEnter(trigger, { pointerType: "mouse" });

        const tooltip = await screen.findByRole("tooltip");
        expect(within(tooltip).getByText("RM Issuance 300")).toBeTruthy();
        expect(within(tooltip).getByText("BOM 700")).toBeTruthy();
    });

    test("AC18: the usage cell opens its tooltip on keyboard focus", async () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable
                    salesHistoryMonths={1}
                    rowOverrides={{ sales_history: [{ month: 10, year: 2026, actual_sales: 1000, rm_issuance: 300, bom_usage: 700 }] }}
                />
            </QueryClientProvider>,
        );

        const trigger = screen.getByRole("button", { name: /Rincian pemakaian Okt 2026/i });
        await act(async () => {
            trigger.focus();
        });
        const tooltip = await screen.findByRole("tooltip");
        expect(within(tooltip).getByText("RM Issuance 300")).toBeTruthy();
        expect(within(tooltip).getByText("BOM 700")).toBeTruthy();
    });

    test("BR10: a month without the parts shows the total and no tooltip", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable salesHistoryMonths={1} rowOverrides={{ sales_history: [{ month: 10, year: 2026, actual_sales: 1000 }] }} />
            </QueryClientProvider>,
        );

        expect(screen.getByText("1.000")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Rincian pemakaian/i })).toBeNull();
        expect(screen.queryByText(/^RM Issuance /)).toBeNull();
        expect(screen.queryByText(/^BOM /)).toBeNull();
    });

    test("BR10: a month with only one part shows the total and no invented value", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable salesHistoryMonths={1} rowOverrides={{ sales_history: [{ month: 10, year: 2026, actual_sales: 1000, rm_issuance: 300 }] }} />
            </QueryClientProvider>,
        );

        expect(screen.getByText("1.000")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Rincian pemakaian/i })).toBeNull();
    });

    test("AC20: the Safety Stok (Avg) hint names the usage as RM Issuance + BOM", async () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable fgForecastActive={false} />
            </QueryClientProvider>,
        );

        const hint = screen.getByRole("button", { name: /Lihat formula Safety Stock — Avg 4 Bulan/i });
        await act(async () => {
            hint.focus();
        });
        const tooltip = await screen.findByRole("tooltip");
        expect(within(tooltip).getByText("Safety Stock = AVG(pemakaian RM: RM Issuance + BOM, 4 bulan terakhir)")).toBeTruthy();
        expect(within(tooltip).queryByText(/penjualan RM dari BOM/)).toBeNull();
    });

    test("renders MAPE in active and inactive modes after Forecast", () => {
        const { rerender } = render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable fgForecastActive />
            </QueryClientProvider>,
        );

        expect(screen.getByText("MAPE")).toBeTruthy();
        expect(screen.getByText("12.35%")).toBeTruthy();
        let headers = screen.getAllByRole("columnheader").map((h) => h.textContent);
        expect(headers.indexOf("MAPE")).toBe(headers.indexOf("Forecast") + 1);

        rerender(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable fgForecastActive={false} />
            </QueryClientProvider>,
        );

        expect(screen.getByText("MAPE")).toBeTruthy();
        expect(screen.getByText("12.35%")).toBeTruthy();
        headers = screen.getAllByRole("columnheader").map((h) => h.textContent);
        expect(headers.indexOf("MAPE")).toBe(headers.indexOf("Forecast") + 1);
    });

    test("renders dash when MAPE is null", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable mape={null} />
            </QueryClientProvider>,
        );

        const headers = screen.getAllByRole("columnheader");
        const mapeColumnIndex = headers.findIndex((header) => header.textContent === "MAPE");
        expect(mapeColumnIndex).toBeGreaterThanOrEqual(0);

        const firstBodyRow = screen.getAllByRole("row")[1];
        expect(firstBodyRow).toBeTruthy();
        const mapeCell = firstBodyRow.querySelectorAll("td")[mapeColumnIndex];
        expect(mapeCell?.textContent).toBe("-");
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

    test("renders Net Stock and Stok + Open PO from backend fields", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable planningColumns />
            </QueryClientProvider>,
        );
        expect(screen.getByText("Net Stock")).toBeTruthy();
        expect(screen.getByText("Stok + Open PO")).toBeTruthy();
        expect(screen.getByText("40")).toBeTruthy();
        expect(screen.getByText("55")).toBeTruthy();
    });

    test("Net Stock remains the backend value when FG Forecast is inactive", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable planningColumns fgForecastActive={false} rowOverrides={{ net_stock: -7, available_stock: 8 }} />
            </QueryClientProvider>,
        );
        expect(screen.getByText("-7")).toBeTruthy();
        expect(screen.getByText("8")).toBeTruthy();
    });

    test("marks Forecast months from monthly_data.need_buy", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable
                    currentStock={35}
                    periods={[
                        { month: 1, year: 2026 },
                        { month: 2, year: 2026 },
                    ]}
                    monthlyData={[
                        { ...rowData.monthly_data[0], month: 1, year: 2026, final_forecast: 20, need_buy: false },
                        { ...rowData.monthly_data[0], month: 2, year: 2026, final_forecast: 20, need_buy: true },
                    ]}
                />
            </QueryClientProvider>,
        );

        const needBuyCell = screen.getByLabelText("NEED BUY Forecast Feb 2026");
        expect(needBuyCell).toBeTruthy();
        expect(needBuyCell.textContent).toBe("20");
        expect(needBuyCell.querySelector(".text-destructive")?.textContent).toBe("20");
        expect(needBuyCell.className).not.toContain("bg-destructive");
        expect(screen.queryByLabelText("NEED BUY Forecast Jan 2026")).toBeNull();
    });

    test("renders Total Need column with horizon label and editable horizon trigger", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable planningColumns rowOverrides={{ total_need: 123, total_need_horizon_effective: 1 }} />
            </QueryClientProvider>,
        );
        expect(screen.getByText("Total Need")).toBeTruthy();
        // header shows the displayed horizon window length (periods length = 1)
        expect(screen.getByText("(Horizon 1 Bln)")).toBeTruthy();
        // trigger shows the chosen horizon count
        expect(screen.getByText("1 Bln")).toBeTruthy();
        expect(screen.getByText("123")).toBeTruthy();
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

    test("renders Rekomendasi column with Beli badge when stock is insufficient", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable planningColumns rowOverrides={{ recommendation_quantity: 45 }} />
            </QueryClientProvider>,
        );
        expect(screen.getByText("Rekomendasi")).toBeTruthy();
        expect(screen.getByText("Beli 45")).toBeTruthy();
    });

    test("renders Cukup badge in Rekomendasi when stock covers Total Need + Safety", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable planningColumns currentStock={200} rowOverrides={{ recommendation_quantity: 0 }} />
            </QueryClientProvider>,
        );
        expect(screen.getByText("✓ Cukup")).toBeTruthy();
        expect(screen.queryByText(/^Beli /)).toBeNull();
    });

    test("renders the Workorder column after Rekomendasi", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable planningColumns />
            </QueryClientProvider>,
        );
        const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
        expect(headers.indexOf("Workorder")).toBe(headers.indexOf("Rekomendasi") + 1);
        expect(screen.getByRole("button", { name: "Buat Workorder" })).toBeTruthy();
    });

    test("renders the persisted Workorder status and quantity", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable planningColumns workOrderStatus="APPROVED" workOrderQuantity={1250} />
            </QueryClientProvider>,
        );
        expect(screen.getByRole("button", { name: "Buka Workorder APPROVED 1.250" })).toBeTruthy();
    });
});


test("Master RM keeps purchasing and planning columns in grouped recommendations", () => {
    const columns = getForecastRmColumns({ periods: [{ month: 1, year: 2026 }], fgForecastActive: false, onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn(), onWorkOrder: vi.fn() });
    for (const id of ["net_stock", "current_stock_open_po", "total_need", "recommendation", "workorder", "open_po_monthly", "total_po"]) expect(columns.some((column) => column.id === id)).toBe(false);
});

test("regular RM displays one Safety Stock; the outlet and total columns are gone", () => {
    const planning = { source: "RM_ENGINE" as const, group: null, supplier_priority_valid: true, work_order_id: null, hidden_at: null, effective_horizon: 1, monthly: [], safety_stock: 20, total_need: 0, total_need_two_months: 0, recommendation_quantity: 0 };
    render(<QueryClientProvider client={new QueryClient()}><TestTable rowOverrides={{ planning, safety_stock: 3 }} /></QueryClientProvider>);
    expect(screen.getByText("20")).toBeTruthy();
    for (const value of ["7", "27", "8", "11"]) expect(screen.queryByText(value)).toBeNull();
    expect(screen.queryByText("SS Outlet")).toBeNull();
    expect(screen.queryByText("Total Safety Stock")).toBeNull();
});

const T1_SENTENCES = [
    "Aturan ini berlaku saat FG Forecast aktif untuk FG Model biasa, yaitu FG selain FG Others yang tidak dihitung sebagai anggota grup anchor.",
    "Bagian safety M1 adalah Base M1 dikali jumlah % Safety sistem dan % Safety manual, minimal 0, pada bulan pertama run.",
    "Tanpa baris Safety Stock FC, bagian ini 0.",
    "Kebutuhan M1 bahan memakai Final M1 FG dikurangi bagian itu, minimal 0.",
    "Bagian itu, dibulatkan ke unit FG, menjadi safety FG.",
    "Pada bulan lain, safety FG memakai Safety Stock FC bulan itu.",
    "Kasus lain memakai aturan yang sudah ada.",
    "Bahan anchor juga menambah sisa safety anggota grup setelah cakupan stok dan suplai, dalam satuan stok.",
]

test("AC13 T1: the Master RM Safety Stock hint is in the tab order and states the Model rule in full sentences", async () => {
    render(<QueryClientProvider client={new QueryClient()}><TestTable fgForecastActive /></QueryClientProvider>);
    const trigger = screen.getByRole("button", { name: "Lihat formula Safety Stock" });
    await simulateTabOrderFocus(trigger);
    const tooltip = await screen.findByRole("tooltip");
    const text = tooltip.textContent ?? "";
    expect(within(tooltip).getByText("Kontribusi resep = Σ (safety FG × resep BOM)")).toBeTruthy();
    for (const sentence of T1_SENTENCES) expect(text).toContain(sentence);
    expect(text).not.toContain("tidak ditambahkan lagi");
    expect(text).not.toContain("tidak menambahkannya lagi");
    await act(async () => { trigger.blur(); });
});
