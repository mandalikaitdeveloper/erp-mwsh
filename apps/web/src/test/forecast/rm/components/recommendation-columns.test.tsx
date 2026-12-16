// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import type { ReactNode } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { getRmRecommendationColumns } from "@/features/forecast/rm/components/recommendation-columns";
import { simulateTabOrderFocus } from "../../keyboard";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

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
    modelSource?: "RM_ENGINE" | "FG_BOM";
    correction?: ResponseForecastRmDTO["recommendation_correction"];
    workOrder?: { status: "DRAFT" | "APPROVED"; quantity: number } | null;
    purchaseCategory?: "FRAGRANCE" | "IMPORT" | "LOCAL" | null;
    columnOrder?: string[];
    columnVisibility?: Record<string, boolean>;
    withSelect?: boolean;
    group?: string;
    openPo?: { gaps?: ResponseForecastRmDTO["work_order_po_gaps"]; onOpenPoCell?: () => void };
};
function Table({ group, modelSource, locked = false, readOnly = false, correction = null, workOrder = null, purchaseCategory = "LOCAL", columnOrder, columnVisibility, withSelect = false, openPo }: TableProps) {
    const row: ResponseForecastRmDTO = {
        ...rowData,
        recommendation_correction: correction,
        monthly_data: modelSource ? [{
            month: 1, year: 2026, model_used: "HOLT_WINTERS", status: "DRAFT", trend: "STABLE", base_forecast: 0.5,
            final_forecast: 0.5, is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0,
            system_ratio: 0, actual_sales: null, need_buy: false,
        }] : rowData.monthly_data,
        open_po_monthly: openPo ? [{ month: 1, year: 2026, quantity: 40 }, { month: 2, year: 2026, quantity: 5 }] : [],
        work_order_po_gaps: openPo?.gaps,
        work_order_status: workOrder?.status ?? null,
        work_order_quantity: workOrder?.quantity ?? null,
        work_order_id: workOrder ? 7 : null,
        work_order_version: workOrder ? 2 : null,
        planning: { source: modelSource ?? "FG_BOM", group: null, supplier_priority_valid: true, purchase_category: purchaseCategory, work_order_id: workOrder ? 7 : null, hidden_at: null, effective_horizon: 1, monthly: [{ month: 1, year: 2026, source_need: 0.5, override_need: 0.25, effective_need: 0.25, locked }], safety_stock: 10, total_need: 0.25, total_need_two_months: 0.25, recommendation_quantity: 0.25 },
    };
    const columns = getRmRecommendationColumns({
        periods: [{ month: 1, year: 2026 }],
        fgForecastActive: !modelSource,
        showModel: Boolean(modelSource),
        onEditSafetyRatio: vi.fn(),
        onRunRow: vi.fn(),
        onResetRow: vi.fn(),
        onWorkOrder: vi.fn(),
        onEditHorizon: vi.fn(),
        onEditNeed,
        onReviewWorkOrder,
        readOnly,
        ...(group ? { group } : {}),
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

const ANCHOR_COLUMN_IDS = ["anchor_group", "anchor_yield"];
// Removed from the TESTER tab by the user decision 2026-11-12.
const REMOVED_ANCHOR_COLUMN_IDS = ["anchor_role", "anchor_sheets", "anchor_packs", "anchor_paired_fg_stock", "anchor_minimum_order", "anchor_coverage_months"];

test("TESTER-only columns: the TESTER tab shows Grup and Yield only, the FFO tab shows neither", () => {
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
                minimum_order_packs: 20,
                minimum_order_stock_quantity: 714.29,
                yield_per_anchor_unit: 144,
            },
        },
    };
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

    const ffoIds = getRmRecommendationColumns({ ...options, group: "FFO" }).map((c) => c.id);
    for (const id of [...ANCHOR_COLUMN_IDS, ...REMOVED_ANCHOR_COLUMN_IDS]) expect(ffoIds).not.toContain(id);

    const testerColumns = getRmRecommendationColumns({ ...options, group: "TESTER" });
    const testerIds = testerColumns.map((c) => c.id);
    for (const id of ANCHOR_COLUMN_IDS) expect(testerIds).toContain(id);
    for (const id of REMOVED_ANCHOR_COLUMN_IDS) expect(testerIds).not.toContain(id);

    function TesterTable() {
        const table = useReactTable({ data: [testerRow], columns: testerColumns, getCoreRowModel: getCoreRowModel() });
        return <table><thead>{table.getHeaderGroups().map(group => <tr key={group.id}>{group.headers.map(header => <th key={header.id} colSpan={header.colSpan}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</th>)}</tr>)}</thead><tbody>{table.getRowModel().rows.map(r => <tr key={r.id}>{r.getVisibleCells().map(cell => <td key={cell.id} data-testid={cell.column.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody></table>;
    }

    render(<TesterTable />);
    expect(screen.getByRole("columnheader", { name: "Grup" })).toBeTruthy();
    expect(screen.getByTestId("anchor_group").textContent).toBe("Kertas Absorb 0.6MM");
    // A member shows its group yield (pcs per anchor unit).
    expect(screen.getByRole("columnheader", { name: "Yield (pcs/unit)" })).toBeTruthy();
    expect(screen.getByTestId("anchor_yield").textContent).toBe("144");
    for (const name of ["Peran", "Lembar", "Pack", "Stok FG pasangan", "Minimum beli", "Coverage (bln)"]) {
        expect(screen.queryByRole("columnheader", { name })).toBeNull();
    }
    // Audit #15: the recommendation shows 2 decimals, the same value the Work Order dialog proposes.
    expect(screen.getByTestId("recommendation").textContent).toContain("784,74");
    // Audit #12/#15: a member labels its stock as FG stock.
    expect(screen.getByTestId("net_stock").textContent).toContain("Stok FG");
});

describe("anchor-group BR19: Rekomendasi Base and Final Rekomendasi in the TESTER tab", () => {
    const planning = (anchor: NonNullable<NonNullable<ResponseForecastRmDTO["planning"]>["anchor"]>, recommendation: number): ResponseForecastRmDTO["planning"] => ({
        source: "FG_BOM", group: "TESTER", supplier_priority_valid: true, work_order_id: null, hidden_at: null, effective_horizon: 1,
        monthly: [{ month: 1, year: 2026, source_need: 100, override_need: null, effective_need: 100, locked: false }],
        safety_stock: 10, total_need: 100, total_need_two_months: 100, recommendation_quantity: recommendation, anchor,
    });
    const anchorBase = {
        group_id: 1, group_name: "Kertas Absorb 0.6MM", sheets: 0, packs: 0, paired_fg_stock: null, coverage_months: null,
        anchor_overridden: false, minimum_order_packs: null, minimum_order_stock_quantity: null,
    };
    const member: ResponseForecastRmDTO = {
        ...rowData, rm_slug: "ktp", rm_name: "KTP", recommendation_quantity: 86_768,
        planning: planning({ ...anchorBase, role: "MEMBER", yield_per_anchor_unit: 232, base_recommendation_quantity: 86_565, recommendation_sheets: 374 }, 86_768),
    };
    const anchor: ResponseForecastRmDTO = {
        ...rowData, rm_slug: "ka", rm_name: "KA", recommendation_quantity: 746.25,
        planning: planning({ ...anchorBase, role: "ANCHOR", yield_per_anchor_unit: null, base_recommendation_quantity: null, recommendation_sheets: null }, 746.25),
    };
    const options = {
        periods: [{ month: 1, year: 2026 }], fgForecastActive: true, onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn(),
        onWorkOrder: vi.fn(), onEditHorizon: vi.fn(), onEditNeed: vi.fn(),
    };
    function GroupTable({ group, rows }: { group: string; rows: ResponseForecastRmDTO[] }) {
        const columns = getRmRecommendationColumns({ ...options, group });
        const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel() });
        return <table><thead>{table.getHeaderGroups().map(headerGroup => <tr key={headerGroup.id}>{headerGroup.headers.map(header => <th key={header.id} colSpan={header.colSpan}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</th>)}</tr>)}</thead><tbody>{table.getRowModel().rows.map(r => <tr key={r.id} data-testid={`row-${r.original.rm_slug}`}>{r.getVisibleCells().map(cell => <td key={cell.id} data-testid={cell.column.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody></table>;
    }

    test("labels the columns, shows the Base of a member, and a dash on the anchor row", () => {
        render(<GroupTable group="TESTER" rows={[anchor, member]} />);
        const ids = getRmRecommendationColumns({ ...options, group: "TESTER" }).map((column) => column.id);
        expect(ids.indexOf("recommendation_base")).toBe(ids.indexOf("recommendation") - 1);
        expect(screen.getByRole("columnheader", { name: /Rekomendasi Base/ })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: /Final Rekomendasi/ })).toBeTruthy();
        const memberRow = within(screen.getByTestId("row-ktp"));
        expect(memberRow.getByTestId("recommendation_base").textContent).toBe("86.565");
        expect(memberRow.getByTestId("recommendation").textContent).toContain("86.768");
        const anchorRow = within(screen.getByTestId("row-ka"));
        expect(anchorRow.getByTestId("recommendation_base").textContent).toBe("—");
        expect(anchorRow.getByTestId("recommendation").textContent).toContain("746,25");
        expect(anchorRow.getByTestId("recommendation").querySelector('[data-slot="tooltip-trigger"]')).toBeNull();
    });

    test("a hover on the member Final shows the calculation from server values", async () => {
        // Radix positions the tooltip with ResizeObserver, which jsdom lacks.
        vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
        render(<GroupTable group="TESTER" rows={[member]} />);
        const trigger = within(screen.getByTestId("recommendation")).getByRole("button", { name: /Rincian Final Rekomendasi KTP/ });
        fireEvent.pointerMove(trigger, { pointerType: "mouse" });
        fireEvent.pointerEnter(trigger, { pointerType: "mouse" });

        const tooltip = await screen.findByRole("tooltip");
        expect(within(tooltip).getByText("Rekomendasi Base 86.565 ÷ Yield 232")).toBeTruthy();
        expect(within(tooltip).getByText("Dibulatkan ke atas: 374 lembar")).toBeTruthy();
        expect(within(tooltip).getByText("374 × 232 = 86.768")).toBeTruthy();
        vi.unstubAllGlobals();
    });

    test("CODE branch r1 F1: a decimal yield shows its stored precision and the 2-decimal rounding", async () => {
        vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
        const decimal: ResponseForecastRmDTO = {
            ...member, recommendation_quantity: 1.24,
            planning: planning({ ...anchorBase, role: "MEMBER", yield_per_anchor_unit: 1.234567, base_recommendation_quantity: 1, recommendation_sheets: 1 }, 1.24),
        };
        render(<GroupTable group="TESTER" rows={[decimal]} />);
        const trigger = within(screen.getByTestId("recommendation")).getByRole("button", { name: /Rincian Final Rekomendasi KTP/ });
        fireEvent.pointerMove(trigger, { pointerType: "mouse" });
        fireEvent.pointerEnter(trigger, { pointerType: "mouse" });

        const tooltip = await screen.findByRole("tooltip");
        expect(within(tooltip).getByText("Rekomendasi Base 1 ÷ Yield 1,234567")).toBeTruthy();
        expect(within(tooltip).getByText("1 × 1,234567, dibulatkan ke atas ke 2 desimal = 1,24")).toBeTruthy();
        vi.unstubAllGlobals();
    });

    test("other tabs keep the label Rekomendasi and have no Base column", () => {
        render(<GroupTable group="FFO" rows={[rowData]} />);
        expect(getRmRecommendationColumns({ ...options, group: "FFO" }).map((column) => column.id)).not.toContain("recommendation_base");
        expect(screen.queryByRole("columnheader", { name: /Final Rekomendasi/ })).toBeNull();
        expect(screen.getByRole("columnheader", { name: /^Rekomendasi/ })).toBeTruthy();
    });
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

test("rm-stock BR9: Net Stock shows \"Belum SO bulan ini\" with the last balance only without available paired FG stock", () => {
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

    rerender(<StockTable row={{ ...rowData, current_stock: 746, paired_fg_stock: { fg_code: "BUK-L", rm_stock: 0, fg_stock: 746 }, stock_last_balance: { period_month: "2026-10", qty: 500 } }} />);
    expect(within(screen.getByTestId("net_stock")).queryByText("Belum SO bulan ini")).toBeNull();
    expect(within(screen.getByTestId("net_stock")).queryByText("Saldo terakhir Okt 2026: 500")).toBeNull();

    rerender(<StockTable row={{ ...rowData, current_stock: 0, paired_fg_stock: { fg_code: "BUK-L", rm_stock: 0, fg_stock: 0 }, stock_last_balance: { period_month: "2026-10", qty: 500 } }} />);
    expect(within(screen.getByTestId("net_stock")).getByText("Belum SO bulan ini")).toBeTruthy();
    expect(within(screen.getByTestId("net_stock")).getByText("Saldo terakhir Okt 2026: 500")).toBeTruthy();

    rerender(<StockTable row={{ ...rowData, stock_last_balance: null }} />);
    expect(within(screen.getByTestId("net_stock")).queryByText("Belum SO bulan ini")).toBeNull();
});

test("shows the Recommendation model only for an RM engine source", () => {
    const { rerender } = render(<Table modelSource="RM_ENGINE" />);
    expect(screen.getAllByText("Model · Holt-Winters")).toHaveLength(1);
    rerender(<Table modelSource="FG_BOM" />);
    expect(screen.queryByText("Model · Holt-Winters")).toBeNull();
});

const T2_SENTENCES = [
    "Aturan ini berlaku saat FG Forecast aktif untuk FG Model biasa, yaitu FG selain FG Others yang tidak dihitung sebagai anggota grup anchor.",
    "Bagian safety M1 adalah Base M1 dikali jumlah % Safety sistem dan % Safety manual, minimal 0, pada bulan pertama run.",
    "Tanpa baris Safety Stock FC, bagian ini 0.",
    "Kebutuhan M1 bahan memakai Final M1 FG dikurangi bagian itu, minimal 0.",
    "Bagian itu, dibulatkan ke unit FG, menjadi safety FG.",
    "Pada bulan lain, safety FG memakai Safety Stock FC bulan itu.",
    "Kasus lain memakai aturan yang sudah ada.",
    "Bahan anchor juga menambah sisa safety anggota grup setelah cakupan stok dan suplai, dalam satuan stok.",
]

async function expectSafetyHint(group?: string) {
    permission.adjust = true;
    render(<Table group={group} />);
    const trigger = screen.getByRole("button", { name: "Lihat formula Safety Stock" });
    await simulateTabOrderFocus(trigger);
    const tooltip = await screen.findByRole("tooltip");
    const text = tooltip.textContent ?? "";
    expect(within(tooltip).getByText("FG Forecast aktif: Kontribusi resep = Σ (safety FG × resep BOM)")).toBeTruthy();
    for (const sentence of T2_SENTENCES) expect(text).toContain(sentence);
    expect(text).toContain("Nilai berasal dari backend.");
    expect(text).not.toContain("tidak ditambahkan lagi");
    expect(text).not.toContain("tidak menambahkannya lagi");
    await act(async () => { trigger.blur(); });
}

test("AC13 T2: the Recommendation Safety Stock hint is in the tab order and states the Model rule in full sentences", async () => {
    await expectSafetyHint();
});

test("AC13 T2 entry: the columns /forecast/rm uses with a group open the same Safety Stock hint", async () => {
    await expectSafetyHint("FFO");
});

describe("Di QC (lot-release BR4, BR21)", () => {
    const HINT = "Di QC = HOLD + GOOD di gudang QC (saldo terakhir sampai bulan ini)";
    function QcTable({ month, year, group = "FFO", row }: { month: number; year: number; group?: string; row: Partial<ResponseForecastRmDTO> & { recommendation: number } }) {
        const { recommendation, ...fields } = row;
        const columns = getRmRecommendationColumns({
            periods: [{ month, year }], fgForecastActive: true, group,
            onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn(), onWorkOrder: vi.fn(), onEditHorizon: vi.fn(), onEditNeed: vi.fn(),
        });
        const planning: ResponseForecastRmDTO["planning"] = {
            source: "FG_BOM", group: null, supplier_priority_valid: true, purchase_category: "LOCAL", work_order_id: null, hidden_at: null, effective_horizon: 1,
            monthly: [{ month, year, source_need: 2000, override_need: null, effective_need: 2000, locked: false }],
            safety_stock: 0, total_need: 2000, total_need_two_months: 2000, recommendation_quantity: recommendation,
        };
        const table = useReactTable({ data: [{ ...rowData, safety_stock: 0, open_po_quantity: 0, ...fields, planning }], columns, getCoreRowModel: getCoreRowModel() });
        return <table><thead>{table.getHeaderGroups().map(line => <tr key={line.id}>{line.headers.map(header => <th key={header.id}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</th>)}</tr>)}</thead><tbody>{table.getRowModel().rows.map(line => <tr key={line.id}>{line.getVisibleCells().map(cell => <td key={cell.id} data-testid={cell.column.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody></table>;
    }
    const textOf = (id: string) => screen.getByTestId(id).textContent;

    test("AC4 a lot in Gudang QC shows 997, and the recommendation stays 1.003 after its Penyerahan", () => {
        const { rerender } = render(<QcTable month={12} year={2026} row={{ current_stock: 0, net_stock: 0, in_qc_quantity: 997, recommendation: 1003 }} />);
        expect(textOf("in_qc")).toBe("997");
        expect(textOf("recommendation")).toContain("1.003");
        rerender(<QcTable month={12} year={2026} row={{ current_stock: 997, net_stock: 997, in_qc_quantity: 0, recommendation: 1003 }} />);
        expect(textOf("in_qc")).toBe("0");
        expect(textOf("net_stock")).toContain("997");
        expect(textOf("recommendation")).toContain("1.003");
    });

    test("AC25 a month without a posting shows the last balance, and the hint says so", async () => {
        render(<QcTable month={1} year={2027} row={{ in_qc_quantity: 997, recommendation: 1003 }} />);
        expect(textOf("in_qc")).toBe("997");
        const trigger = screen.getByRole("button", { name: "Lihat formula Di QC" });
        await simulateTabOrderFocus(trigger);
        expect(within(await screen.findByRole("tooltip")).getByText(HINT)).toBeTruthy();
        await act(async () => { trigger.blur(); });
    });

    test("AC27 a Kertas Tester shows only the 100 for the FG warehouse", () => {
        render(<QcTable month={12} year={2026} group="KERTAS_TESTER" row={{ in_qc_quantity: 100, recommendation: 1900 }} />);
        expect(textOf("in_qc")).toBe("100");
    });
});
