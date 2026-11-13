// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import type { ReactNode } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { getRmRecommendationColumns } from "@/features/forecast/rm/components/recommendation-columns";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));

const permission = vi.hoisted(() => ({ adjust: true, keys: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => permission.adjust || permission.keys.has(key);
    return { usePermissions: () => ({ has, hasAny: (keys: string[]) => keys.some(has), hasAll: (keys: string[]) => keys.every(has) }) };
});
const rowData: ResponseForecastRmDTO = {
    rm_slug: "kain-katun", rm_code: "RM-001", rm_name: "Kain Katun",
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
    recommendation_correction: null,
};

const onEditNeed = vi.fn();
const onReviewWorkOrder = vi.fn();
type TableProps = {
    locked?: boolean;
    readOnly?: boolean;
    correction?: ResponseForecastRmDTO["recommendation_correction"];
    workOrder?: { status: "DRAFT" | "APPROVED"; quantity: number } | null;
    purchaseCategory?: "FRAGRANCE" | "IMPORT" | "LOCAL" | null;
    columnOrder?: string[];
    columnVisibility?: Record<string, boolean>;
    withSelect?: boolean;
    openPo?: { gaps?: ResponseForecastRmDTO["work_order_po_gaps"]; onOpenPoCell?: () => void };
};
function Table({ locked = false, readOnly = false, correction = null, workOrder = null, purchaseCategory = "LOCAL", columnOrder, columnVisibility, withSelect = false, openPo }: TableProps) {
    const row: ResponseForecastRmDTO = {
        ...rowData,
        recommendation_correction: correction,
        open_po_monthly: openPo ? [{ month: 1, year: 2026, quantity: 40 }, { month: 2, year: 2026, quantity: 5 }] : [],
        work_order_po_gaps: openPo?.gaps,
        work_order_status: workOrder?.status ?? null,
        work_order_quantity: workOrder?.quantity ?? null,
        work_order_id: workOrder ? 7 : null,
        work_order_version: workOrder ? 2 : null,
        planning: { source: "FG_BOM" as const, group: null, supplier_priority_valid: true, purchase_category: purchaseCategory, work_order_id: workOrder ? 7 : null, hidden_at: null, effective_horizon: 1, monthly: [{ month: 1, year: 2026, source_need: 0.5, override_need: 0.25, effective_need: 0.25, locked }], safety_stock: 10, total_need: 0.25, total_need_two_months: 0.25, recommendation_quantity: 0.25 },
    };
    const columns = getRmRecommendationColumns({
        periods: [{ month: 1, year: 2026 }],
        fgForecastActive: true,
        onEditSafetyRatio: vi.fn(),
        onRunRow: vi.fn(),
        onResetRow: vi.fn(),
        onWorkOrder: vi.fn(),
        onEditHorizon: vi.fn(),
        onEditNeed,
        onReviewWorkOrder,
        readOnly,
        ...(openPo ? { openPoPeriods: [{ month: 1, year: 2026 }, { month: 2, year: 2026 }], onOpenPoCell: openPo.onOpenPoCell } : {}),
    });
    // DataTable prepends an unstyled "select" column; the row strip must skip it.
    const allColumns: ColumnDef<ResponseForecastRmDTO>[] = withSelect ? [{ id: "select", cell: () => null }, ...columns] : columns;
    const table = useReactTable({ data: [row], columns: allColumns, getCoreRowModel: getCoreRowModel(), state: { columnOrder, columnVisibility } });
    return <table><thead>{table.getHeaderGroups().map(group => <tr key={group.id}>{group.headers.map(header => <th key={header.id} colSpan={header.colSpan}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</th>)}</tr>)}</thead><tbody data-testid="table-body">{table.getRowModel().rows.map(row => <tr key={row.id}>{row.getVisibleCells().map(cell => <td key={cell.id} data-testid={cell.column.id} className={cell.column.columnDef.meta?.getCellClassName?.(row.original, cell)}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody></table>;
}

test("rm-notes: the Catatan column shows the note cell of the read month; read-only hides the edit action", () => {
    const { unmount } = render(<Table />);

    expect(screen.getByText("Catatan")).toBeTruthy();
    const cell = screen.getByTestId("note");
    expect(within(cell).getByText("—")).toBeTruthy();
    expect(within(cell).getByRole("button", { name: "Tambah catatan" })).toBeTruthy();
    expect(within(cell).getByRole("button", { name: "Riwayat catatan" })).toBeTruthy();
    unmount();

    render(<Table readOnly />);
    expect(within(screen.getByTestId("note")).queryByRole("button", { name: "Tambah catatan" })).toBeNull();
});

test("month labels live in headers while body quantities keep period-specific actions", () => {
    permission.adjust = true;
    render(<Table />);
    expect(within(screen.getByRole("columnheader", { name: /Sales History/ })).getByText("Nov 2025")).toBeTruthy();
    expect(within(screen.getByRole("columnheader", { name: /Needs Buy/ })).getByText("Jan 2026")).toBeTruthy();
    expect(within(screen.getByTestId("table-body")).queryByText("Nov 2025")).toBeNull();
    expect(within(screen.getByTestId("table-body")).queryByText("Jan 2026")).toBeNull();
    expect(screen.getByRole("button", { name: "Ubah kebutuhan Kain Katun Jan 2026" })).toBeTruthy();
});

test("shows the recommendation with 2 decimals, like the Work Order default, and keeps its status and need period", () => {
    permission.adjust = true;
    onEditNeed.mockClear();
    render(<Table />);
    expect(screen.getByTestId("recommendation").textContent).toBe("0,25Perlu beli");
    expect(screen.getByTestId("recommendation").textContent).toContain("Perlu beli");
    fireEvent.click(screen.getByRole("button", { name: "Ubah kebutuhan Kain Katun Jan 2026" }));
    expect(onEditNeed).toHaveBeenCalledWith(expect.objectContaining({ rm_slug: "kain-katun" }), expect.objectContaining({ month: 1, year: 2026 }));
});

test("locked needs and read-only users cannot edit", () => {
    permission.adjust = true;
    const view = render(<Table locked />);
    expect(screen.getByRole("button", { name: "Ubah kebutuhan Kain Katun Jan 2026" }).hasAttribute("disabled")).toBe(true);
    permission.adjust = false;
    view.rerender(<Table />);
    expect(screen.getByRole("button", { name: "Ubah kebutuhan Kain Katun Jan 2026" }).hasAttribute("disabled")).toBe(true);
    expect(screen.queryByRole("button", { name: "Buat Workorder" })).toBeNull();
});

test("shows one Safety Stock without recomputing recommendation", () => {
    render(<Table />);
    expect(screen.getByTestId("recipe_safety_stock_avg").textContent).toBe("10");
    expect(screen.queryByTestId("safety_stock_outlet")).toBeNull();
    expect(screen.queryByTestId("total_safety_stock")).toBeNull();
    expect(screen.getByTestId("recommendation").textContent).toBe("0,25Perlu beli");
});

describe("Work Order quantity, correction, and status columns", () => {
    const correction = { quantity: 250, reason: "Buffer", version: 1, updated_by: null, updated_at: null };
    beforeEach(() => { permission.adjust = true; permission.keys = new Set(); onReviewWorkOrder.mockClear(); });

    test("splits the Work Order quantity, the correction, and the status into three columns", () => {
        render(<Table workOrder={{ status: "DRAFT", quantity: 1200 }} correction={correction} />);
        expect(screen.getByRole("columnheader", { name: "Work Order" }).getAttribute("colspan")).toBe("3");
        expect(screen.getByRole("columnheader", { name: "Qty WO" })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "Koreksi" })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "Status WO" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Buka Workorder 1.200" })).toBeTruthy();
        expect(screen.getByTestId("recommendation_correction").textContent).toBe("250Buffer");
        expect(screen.getByTestId("work_order_review").textContent).toContain("Koreksi");
        // The correction moved out of the Material cell.
        expect(within(screen.getByTestId("rm_name")).queryByRole("status")).toBeNull();
    });

    test.each([
        { label: "Belum ada", workOrder: null, correction: null, strip: null },
        { label: "Pending", workOrder: { status: "DRAFT" as const, quantity: 10 }, correction: null, strip: null },
        { label: "Koreksi", workOrder: { status: "DRAFT" as const, quantity: 10 }, correction, strip: "destructive" },
        { label: "Approved", workOrder: { status: "APPROVED" as const, quantity: 10 }, correction, strip: "success" },
    ])("$label: status text and row color", ({ label, workOrder, correction: rowCorrection, strip }) => {
        render(<Table workOrder={workOrder} correction={rowCorrection} />);
        expect(within(screen.getByTestId("work_order_review")).getByText(label)).toBeTruthy();
        const first = screen.getByTestId("rm_name").className;
        const other = screen.getByTestId("moq").className;
        if (strip) {
            expect(first).toContain(`shadow-[inset_4px_0_0_var(--color-${strip})]`);
            expect(other).toContain(`bg-${strip}/5`);
            expect(other).not.toContain("shadow-[inset");
        } else {
            expect(first).not.toContain("shadow-[inset");
            expect(other).not.toMatch(/bg-(success|destructive)\/5/);
        }
    });

    test("the strip follows the first visible data column after reorder, hiding, and the select column", () => {
        const approved = { status: "APPROVED" as const, quantity: 10 };
        const strip = "shadow-[inset_4px_0_0_var(--color-success)]";
        const view = render(<Table workOrder={approved} columnOrder={["moq", "rm_name"]} withSelect />);
        expect(screen.getByTestId("moq").className).toContain(strip);
        expect(screen.getByTestId("rm_name").className).not.toContain(strip);
        expect(screen.getByTestId("select").className).not.toContain(strip);
        view.rerender(<Table workOrder={approved} columnVisibility={{ rm_name: false }} withSelect />);
        expect(screen.getByTestId("moq").className).toContain(strip);
    });

    test("a DRAFT opens the approval and correction dialog with the category permission", () => {
        permission.adjust = false;
        permission.keys = new Set(["purchase:po:local:candidate-correction"]);
        render(<Table workOrder={{ status: "DRAFT", quantity: 10 }} />);
        fireEvent.click(screen.getByRole("button", { name: "Approve atau koreksi Work Order Kain Katun" }));
        expect(onReviewWorkOrder).toHaveBeenCalledWith(expect.objectContaining({ rm_slug: "kain-katun" }));
    });

    test("a row without a Work Order offers the correction review and shows a correction as Koreksi", () => {
        permission.adjust = false;
        permission.keys = new Set(["purchase:po:local:candidate-correction"]);
        const view = render(<Table workOrder={null} />);
        expect(within(screen.getByTestId("work_order_review")).getByText("Belum ada")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Approve atau koreksi Work Order Kain Katun" }));
        expect(onReviewWorkOrder).toHaveBeenCalledWith(expect.objectContaining({ rm_slug: "kain-katun" }));
        view.rerender(<Table workOrder={null} correction={correction} />);
        expect(within(screen.getByTestId("work_order_review")).getByText("Koreksi")).toBeTruthy();
        expect(screen.getByTestId("moq").className).toContain("bg-destructive/5");
        // Without a Work Order only the correction key counts; the approve key alone shows nothing.
        permission.keys = new Set(["purchase:po:local:candidate-approve"]);
        view.rerender(<Table workOrder={null} />);
        expect(screen.queryByRole("button", { name: "Approve atau koreksi Work Order Kain Katun" })).toBeNull();
    });

    test("hides the action without a permission of the row category, without a category, when approved, or read-only", () => {
        permission.adjust = false;
        permission.keys = new Set(["purchase:po:import:candidate-approve"]);
        const name = "Approve atau koreksi Work Order Kain Katun";
        const view = render(<Table workOrder={{ status: "DRAFT", quantity: 10 }} />);
        expect(screen.queryByRole("button", { name })).toBeNull();
        permission.adjust = true;
        view.rerender(<Table workOrder={{ status: "DRAFT", quantity: 10 }} purchaseCategory={null} />);
        expect(screen.queryByRole("button", { name })).toBeNull();
        expect(screen.getByTestId("work_order_review").textContent).toContain("Supplier prioritas belum valid");
        view.rerender(<Table workOrder={{ status: "APPROVED", quantity: 10 }} />);
        expect(screen.queryByRole("button", { name })).toBeNull();
        view.rerender(<Table workOrder={{ status: "DRAFT", quantity: 10 }} readOnly />);
        expect(screen.queryByRole("button", { name })).toBeNull();
    });
});

function AnchorRoleTable({ row }: { row: ResponseForecastRmDTO }) {
    const columns = getRmRecommendationColumns({
        periods: [{ month: 1, year: 2026 }],
        fgForecastActive: true,
        group: "TESTER",
        onEditSafetyRatio: vi.fn(),
        onRunRow: vi.fn(),
        onResetRow: vi.fn(),
        onWorkOrder: vi.fn(),
        onEditHorizon: vi.fn(),
        onEditNeed,
    });
    const table = useReactTable({ data: [row], columns, getCoreRowModel: getCoreRowModel() });
    return (
        <table>
            <tbody>
                {table.getRowModel().rows.map((r) => (
                    <tr key={r.id}>
                        {r.getVisibleCells()
                            .filter((cell) => cell.column.id === "anchor_role")
                            .map((cell) => (
                                <td key={cell.id}>
                                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                </td>
                            ))}
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

test("renders anchor and member role labels via RM_ANCHOR_ROLE_LABELS", () => {
    const anchorRow: ResponseForecastRmDTO = {
        ...rowData,
        planning: {
            source: "FG_BOM",
            group: "TESTER",
            supplier_priority_valid: true,
            work_order_id: null,
            hidden_at: null,
            effective_horizon: 1,
            monthly: [],
            safety_stock: 0,
            total_need: 0,
            total_need_two_months: 0,
            recommendation_quantity: 0,
            anchor: {
                role: "ANCHOR",
                group_id: 1,
                group_name: "Grup Kertas",
                sheets: 100,
                packs: 1,
                paired_fg_stock: 0,
                coverage_months: 0,
                anchor_overridden: true,
                minimum_order_packs: null,
                minimum_order_stock_quantity: null,
            },
        },
    };
    const memberRow: ResponseForecastRmDTO = {
        ...anchorRow,
        planning: {
            ...anchorRow.planning!,
            anchor: {
                ...anchorRow.planning!.anchor!,
                role: "MEMBER",
                anchor_overridden: false,
            },
        },
    };

    const { rerender } = render(<AnchorRoleTable row={anchorRow} />);
    expect(screen.getByText("Anchor")).toBeTruthy();
    expect(screen.getByText("Anchor di-override")).toBeTruthy();

    rerender(<AnchorRoleTable row={memberRow} />);
    expect(screen.getByText("Member")).toBeTruthy();
    expect(screen.queryByText("Anchor di-override")).toBeNull();
});

test("TESTER-only columns: in FFO tab none exist, in TESTER tab they exist, member row shows coverage (A1.4 step 3)", () => {
    const testerRow: ResponseForecastRmDTO = {
        ...rowData,
        planning: {
            source: "FG_BOM",
            group: "TESTER",
            supplier_priority_valid: true,
            work_order_id: null,
            hidden_at: null,
            effective_horizon: 1,
            monthly: [{ month: 1, year: 2026, source_need: 100, override_need: null, effective_need: 100, locked: false }],
            safety_stock: 10,
            total_need: 100,
            total_need_two_months: 100,
            recommendation_quantity: 784.74,
            anchor: {
                role: "MEMBER",
                group_id: 1,
                group_name: "Kertas Absorb 0.6MM",
                sheets: 500,
                packs: 5,
                paired_fg_stock: 1200,
                coverage_months: 2.5,
                anchor_overridden: false,
                minimum_order_packs: null,
                minimum_order_stock_quantity: null,
                yield_per_anchor_unit: 144,
            },
        },
    };

    // In FFO tab: none of the 6 columns exist
    const ffoColumns = getRmRecommendationColumns({
        periods: [{ month: 1, year: 2026 }],
        fgForecastActive: true,
        group: "FFO",
        onEditSafetyRatio: vi.fn(),
        onRunRow: vi.fn(),
        onResetRow: vi.fn(),
        onWorkOrder: vi.fn(),
        onEditHorizon: vi.fn(),
        onEditNeed: vi.fn(),
    });
    const ffoIds = ffoColumns.map((c) => c.id);
    expect(ffoIds).not.toContain("anchor_group");
    expect(ffoIds).not.toContain("anchor_role");
    expect(ffoIds).not.toContain("anchor_sheets");
    expect(ffoIds).not.toContain("anchor_packs");
    expect(ffoIds).not.toContain("anchor_paired_fg_stock");
    expect(ffoIds).not.toContain("anchor_coverage_months");

    // In TESTER tab: all 6 columns exist
    const testerColumns = getRmRecommendationColumns({
        periods: [{ month: 1, year: 2026 }],
        fgForecastActive: true,
        group: "TESTER",
        onEditSafetyRatio: vi.fn(),
        onRunRow: vi.fn(),
        onResetRow: vi.fn(),
        onWorkOrder: vi.fn(),
        onEditHorizon: vi.fn(),
        onEditNeed: vi.fn(),
    });
    const testerIds = testerColumns.map((c) => c.id);
    expect(testerIds).toContain("anchor_group");
    expect(testerIds).toContain("anchor_role");
    expect(testerIds).toContain("anchor_sheets");
    expect(testerIds).toContain("anchor_packs");
    expect(testerIds).toContain("anchor_paired_fg_stock");
    expect(testerIds).toContain("anchor_coverage_months");

    // Render table with TESTER columns and check that member row shows coverage
    function TesterTable() {
        const table = useReactTable({ data: [testerRow], columns: testerColumns, getCoreRowModel: getCoreRowModel() });
        return <table><thead>{table.getHeaderGroups().map(group => <tr key={group.id}>{group.headers.map(header => <th key={header.id} colSpan={header.colSpan}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</th>)}</tr>)}</thead><tbody>{table.getRowModel().rows.map(r => <tr key={r.id}>{r.getVisibleCells().map(cell => <td key={cell.id} data-testid={cell.column.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody></table>;
    }

    render(<TesterTable />);
    expect(screen.getByRole("columnheader", { name: "Grup" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Peran" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Lembar" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Pack" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Stok FG pasangan" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Coverage (bln)" })).toBeTruthy();

    const coverageCell = screen.getByTestId("anchor_coverage_months");
    expect(coverageCell.textContent).toContain("2,5 bln");
    // Audit #15: the recommendation shows 2 decimals, the same value the Work Order dialog proposes.
    expect(screen.getByTestId("recommendation").textContent).toContain("784,74");
    // Audit #12/#15: a member shows its FG stock in pieces and labels its stock as FG stock.
    expect(screen.getByTestId("anchor_paired_fg_stock").textContent).toContain("pcs");
    expect(screen.getByTestId("net_stock").textContent).toContain("Stok FG");
    // A member shows its group yield (pcs per anchor unit); FFO has no such column.
    expect(ffoIds).not.toContain("anchor_yield");
    expect(screen.getByRole("columnheader", { name: "Yield (pcs/unit)" })).toBeTruthy();
    expect(screen.getByTestId("anchor_yield").textContent).toBe("144");
});

type AnchorInfo = NonNullable<NonNullable<ResponseForecastRmDTO["planning"]>["anchor"]>;

test("TESTER tab shows 'Minimum beli' on ANCHOR rows only, empty on MEMBER rows and null (AC13)", () => {
    const base: ResponseForecastRmDTO = {
        ...rowData,
        planning: {
            source: "FG_BOM",
            group: "TESTER",
            supplier_priority_valid: true,
            work_order_id: null,
            hidden_at: null,
            effective_horizon: 1,
            monthly: [],
            safety_stock: 0,
            total_need: 0,
            total_need_two_months: 0,
            recommendation_quantity: 0,
            anchor: {
                role: "ANCHOR",
                group_id: 1,
                group_name: "Grup Kertas",
                sheets: 100,
                packs: 1,
                paired_fg_stock: 0,
                coverage_months: 0,
                anchor_overridden: false,
                minimum_order_packs: 20,
                minimum_order_stock_quantity: 714.29,
            },
        },
    };
    const withAnchor = (patch: Partial<AnchorInfo>): ResponseForecastRmDTO => ({
        ...base,
        planning: { ...base.planning!, anchor: { ...base.planning!.anchor!, ...patch } },
    });
    const options = {
        periods: [{ month: 1, year: 2026 }],
        fgForecastActive: true,
        onEditSafetyRatio: vi.fn(),
        onRunRow: vi.fn(),
        onResetRow: vi.fn(),
        onWorkOrder: vi.fn(),
        onEditHorizon: vi.fn(),
        onEditNeed: vi.fn(),
    };

    expect(getRmRecommendationColumns({ ...options, group: "FFO" }).map((c) => c.id)).not.toContain("anchor_minimum_order");

    function MinimumTable({ row }: { row: ResponseForecastRmDTO }) {
        const columns = getRmRecommendationColumns({ ...options, group: "TESTER" });
        const table = useReactTable({ data: [row], columns, getCoreRowModel: getCoreRowModel() });
        return <table><thead>{table.getHeaderGroups().map(g => <tr key={g.id}>{g.headers.map(h => <th key={h.id} colSpan={h.colSpan}>{h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}</th>)}</tr>)}</thead><tbody>{table.getRowModel().rows.map(r => <tr key={r.id}>{r.getVisibleCells().map(cell => <td key={cell.id} data-testid={cell.column.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody></table>;
    }

    const { rerender } = render(<MinimumTable row={withAnchor({})} />);
    expect(screen.getByRole("columnheader", { name: "Minimum beli" })).toBeTruthy();
    expect(screen.getByTestId("anchor_minimum_order").textContent).toBe("20 pack · 714,29 satuan stok RM");

    rerender(<MinimumTable row={{ ...withAnchor({}), uom: "KG" }} />);
    expect(screen.getByTestId("anchor_minimum_order").textContent).toBe("20 pack · 714,29 KG");

    rerender(<MinimumTable row={withAnchor({ role: "MEMBER" })} />);
    expect(screen.getByTestId("anchor_minimum_order").textContent).toBe("");

    rerender(<MinimumTable row={withAnchor({ minimum_order_packs: null, minimum_order_stock_quantity: null })} />);
    expect(screen.getByTestId("anchor_minimum_order").textContent).toBe("");
});

describe("Open PO cell, Work Order PO gap marker", () => {
    const gaps = [{ month: 1, year: 2026, work_order_quantity: 100, po_quantity: 40 }];

    test("only the gap month has the marker and the gap in its accessible label", () => {
        const onOpenPoCell = vi.fn();
        render(<Table openPo={{ gaps, onOpenPoCell }} />);
        const cell = within(screen.getByTestId("open_po_monthly"));
        const gapButton = cell.getByRole("button", { name: /Open PO Kain Katun Jan 2026/ });
        expect(gapButton.getAttribute("aria-label")).toContain("PO 40 · WO 100 · selisih -60");
        expect(within(gapButton).getByText("≠ WO")).toBeTruthy();
        expect(gapButton.className).toContain("border-warning");
        expect(gapButton.hasAttribute("title")).toBe(false);

        const plainButton = cell.getByRole("button", { name: /Open PO Kain Katun Feb 2026/ });
        expect(plainButton.getAttribute("aria-label")).not.toContain("selisih");
        expect(within(plainButton).queryByText("≠ WO")).toBeNull();
        expect(cell.getAllByText("≠ WO")).toHaveLength(1);
    });

    test("the click still opens the Open PO target of the month", () => {
        const onOpenPoCell = vi.fn();
        render(<Table openPo={{ gaps, onOpenPoCell }} />);
        fireEvent.click(within(screen.getByTestId("open_po_monthly")).getByRole("button", { name: /Jan 2026/ }));
        expect(onOpenPoCell).toHaveBeenCalledTimes(1);
        expect(onOpenPoCell.mock.calls[0]![1]).toEqual({ month: 1, year: 2026 });
    });

    test("no gaps field means no marker", () => {
        render(<Table openPo={{ onOpenPoCell: vi.fn() }} />);
        expect(within(screen.getByTestId("open_po_monthly")).queryByText("≠ WO")).toBeNull();
    });
});

test("rm-stock BR9: Net Stock shows \"Belum SO bulan ini\" with the last balance only when the API sends one", () => {
    const options = {
        periods: [{ month: 11, year: 2026 }],
        fgForecastActive: true,
        onEditSafetyRatio: vi.fn(),
        onRunRow: vi.fn(),
        onResetRow: vi.fn(),
        onWorkOrder: vi.fn(),
        onEditHorizon: vi.fn(),
        onEditNeed: vi.fn(),
    };
    function StockTable({ row }: { row: ResponseForecastRmDTO }) {
        const columns = getRmRecommendationColumns({ ...options, group: "FFO" });
        const table = useReactTable({ data: [row], columns, getCoreRowModel: getCoreRowModel() });
        return <table><tbody>{table.getRowModel().rows.map(r => <tr key={r.id}>{r.getVisibleCells().map(cell => <td key={cell.id} data-testid={cell.column.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody></table>;
    }

    const { rerender } = render(<StockTable row={{ ...rowData, current_stock: 0, stock_last_balance: { period_month: "2026-10", qty: 3119 } }} />);
    const cell = screen.getByTestId("net_stock");
    expect(within(cell).getByText("Belum SO bulan ini")).toBeTruthy();
    expect(within(cell).getByText("Saldo terakhir Okt 2026: 3.119")).toBeTruthy();

    rerender(<StockTable row={{ ...rowData, stock_last_balance: null }} />);
    expect(within(screen.getByTestId("net_stock")).queryByText("Belum SO bulan ini")).toBeNull();
});
