// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import type { ReactNode } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { RM_DISPLAY_ORDER, groupWorkOrderColumns, getRmRecommendationColumns } from "@/features/forecast/rm/components/recommendation-columns";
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
    openPo?: { gaps?: ResponseForecastRmDTO["work_order_po_gaps"]; unbought?: ResponseForecastRmDTO["work_order_unbought"]; onOpenPoCell?: () => void };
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
        work_order_unbought: openPo?.unbought,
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
    expect(onEditNeed).toHaveBeenCalledWith(expect.objectContaining({ item_id: "kain-katun" }), expect.objectContaining({ month: 1, year: 2026 }));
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

    test("splits the Priority, the Work Order quantity, the correction, and the status into four columns (AC3)", () => {
        render(<Table workOrder={{ status: "DRAFT", quantity: 1200 }} correction={correction} />);
        expect(screen.getByRole("columnheader", { name: "Work Order" }).getAttribute("colspan")).toBe("4");
        expect(screen.getByRole("columnheader", { name: "Priority" })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "Qty WO" })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "Koreksi" })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "Status WO" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Buka Workorder 1.200" })).toBeTruthy();
        expect(screen.getByTestId("recommendation_correction").textContent).toBe("250Buffer");
        expect(screen.getByTestId("work_order_review").textContent).toContain("Koreksi");
        // The correction moved out of the Material cell.
        expect(within(screen.getByTestId("sku")).queryByRole("status")).toBeNull();
    });

    test.each([
        { label: "Belum ada", workOrder: null, correction: null, strip: null },
        { label: "Pending", workOrder: { status: "DRAFT" as const, quantity: 10 }, correction: null, strip: null },
        { label: "Koreksi", workOrder: { status: "DRAFT" as const, quantity: 10 }, correction, strip: "destructive" },
        { label: "Approved", workOrder: { status: "APPROVED" as const, quantity: 10 }, correction, strip: "success" },
    ])("$label: status text and row color", ({ label, workOrder, correction: rowCorrection, strip }) => {
        render(<Table workOrder={workOrder} correction={rowCorrection} />);
        expect(within(screen.getByTestId("work_order_review")).getByText(label)).toBeTruthy();
        const first = screen.getByTestId("sku").className;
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
        const view = render(<Table workOrder={approved} columnOrder={["moq", "sku"]} withSelect />);
        expect(screen.getByTestId("moq").className).toContain(strip);
        expect(screen.getByTestId("sku").className).not.toContain(strip);
        expect(screen.getByTestId("select").className).not.toContain(strip);
        view.rerender(<Table workOrder={approved} columnVisibility={{ sku: false, name: false }} withSelect />);
        expect(screen.getByTestId("moq").className).toContain(strip);
    });

    test("a DRAFT opens the approval and correction dialog with the category permission", () => {
        permission.adjust = false;
        permission.keys = new Set(["purchase:po:local:candidate-correction"]);
        render(<Table workOrder={{ status: "DRAFT", quantity: 10 }} />);
        fireEvent.click(screen.getByRole("button", { name: "Approve atau koreksi Work Order Kain Katun" }));
        expect(onReviewWorkOrder).toHaveBeenCalledWith(expect.objectContaining({ item_id: "kain-katun" }));
    });

    test("a row without a Work Order offers the correction review and shows a correction as Koreksi", () => {
        permission.adjust = false;
        permission.keys = new Set(["purchase:po:local:candidate-correction"]);
        const view = render(<Table workOrder={null} />);
        expect(within(screen.getByTestId("work_order_review")).getByText("Belum ada")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Approve atau koreksi Work Order Kain Katun" }));
        expect(onReviewWorkOrder).toHaveBeenCalledWith(expect.objectContaining({ item_id: "kain-katun" }));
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

// BR12 (S3b-1): the anchor group feature is gone. The tests of the anchor columns, the Base column, and the
// member Final tooltip are removed (L234); this block proves the TESTER tab has the plain columns of every tab.
const REMOVED_ANCHOR_COLUMN_IDS = ["anchor_group", "anchor_yield", "recommendation_base", "anchor_role", "anchor_sheets", "anchor_packs", "anchor_paired_fg_stock", "anchor_minimum_order", "anchor_coverage_months"];

describe("Kertas Tester tab columns (BR12, AC14, AC16)", () => {
    const options = {
        periods: [{ month: 1, year: 2026 }], fgForecastActive: true, onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn(),
        onWorkOrder: vi.fn(), onEditHorizon: vi.fn(), onEditNeed: vi.fn(),
    };
    test("responsive grids keep monthly series intact and release Work Order as one group among the default pins", () => {
        const columns = groupWorkOrderColumns(getRmRecommendationColumns({ ...options, responsive:true, group:"FFO" }))
            .sort((a,b) => RM_DISPLAY_ORDER.indexOf(a.id!) - RM_DISPLAY_ORDER.indexOf(b.id!));
        const ids = columns.map(column => column.id);
        expect(ids.slice(0,6)).toEqual(["sku","name","net_stock","forecast-values","total_need","recommendation"]);
        expect(ids.slice(-2)).toEqual(["workorder","actions"]);
        expect(ids).not.toContain("work_order_priority");
        expect(ids).not.toContain("work_order_review");
        expect(ids).not.toContain("recommendation_correction");
        for (const id of ["forecast-values","sales-history","open_po_monthly"]) {
            expect(ids.filter(value => value === id)).toHaveLength(1);
        }
        for (const column of [...columns.slice(0,2),...columns.slice(-2)]) {
            const releasable = column.id === "workorder";
            expect(column.enablePinning !== false).toBe(releasable);
            expect(column.enableHiding).toBe(false);
        }
    });
    function GroupTable({ group, rows }: { group: string; rows: ResponseForecastRmDTO[] }) {
        const columns = getRmRecommendationColumns({ ...options, group });
        const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel() });
        return <table><thead>{table.getHeaderGroups().map(headerGroup => <tr key={headerGroup.id}>{headerGroup.headers.map(header => <th key={header.id} colSpan={header.colSpan}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</th>)}</tr>)}</thead>
            <tbody>{table.getRowModel().rows.map(r => <tr key={r.id}>{r.getVisibleCells().map(cell => <td key={cell.id} data-testid={cell.column.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody></table>;
    }

    test("TESTER has the same columns as FFO and no anchor, pack, yield, or Base column", () => {
        const testerIds = getRmRecommendationColumns({ ...options, group: "TESTER" }).map((column) => column.id);
        expect(testerIds).toEqual(getRmRecommendationColumns({ ...options, group: "FFO" }).map((column) => column.id));
        for (const id of REMOVED_ANCHOR_COLUMN_IDS) expect(testerIds).not.toContain(id);
    });

    test("TESTER labels the column Rekomendasi and shows the plain quantity of a KT FG item", () => {
        const ktRow: ResponseForecastRmDTO = { ...rowData, item_id: "kt", sku: "KTP-GOR", name: "Tester GOR", item_type: "FG", recommendation_quantity: 86_768 };
        const planning: ResponseForecastRmDTO["planning"] = { source: "FG_BOM", group: "TESTER", supplier_priority_valid: true, purchase_category: null, work_order_id: null, hidden_at: null, effective_horizon: 1, monthly: [{ month: 1, year: 2026, source_need: 100, override_need: null, effective_need: 100, locked: false }], safety_stock: 10, total_need: 100, total_need_two_months: 100, recommendation_quantity: 86_768 };
        render(<GroupTable group="TESTER" rows={[{ ...ktRow, planning }]} />);
        expect(screen.getByRole("columnheader", { name: /^Rekomendasi/ })).toBeTruthy();
        expect(screen.queryByRole("columnheader", { name: /Final Rekomendasi|Rekomendasi Base/ })).toBeNull();
        expect(screen.getByTestId("recommendation").textContent).toContain("86.768");
        expect(within(screen.getByTestId("recommendation")).queryByRole("button")).toBeNull();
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

describe("Open PO cell, WO belum dibelikan chip (PU2 BR25, BR26)", () => {
    const unbought = [{ month: 12, year: 2026, work_order_quantity: 10000, po_quantity: 0 }];

    test("AC39: the chip sits before the month entries and its aria-label holds the tooltip text", () => {
        render(<Table openPo={{ unbought, onOpenPoCell: vi.fn() }} />);
        const cell = screen.getByTestId("open_po_monthly");
        const chip = within(cell).getByText("WO belum dibelikan");
        const text = "Desember 2026 · WO 10.000 · PO 0 · Selisih 10.000";
        expect(chip.closest("[aria-label]")?.getAttribute("aria-label")).toContain(text);
        const firstMonth = within(cell).getByRole("button", { name: /Open PO Kain Katun Jan 2026/ });
        expect(chip.compareDocumentPosition(firstMonth) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(within(cell).getAllByText("WO belum dibelikan")).toHaveLength(1);
    });

    test("AC39: the tooltip reads the month, WO, PO, and Selisih", async () => {
        render(<Table openPo={{ unbought, onOpenPoCell: vi.fn() }} />);
        const chip = within(screen.getByTestId("open_po_monthly")).getByText("WO belum dibelikan");
        await act(async () => { fireEvent.focus(chip.closest("[tabindex]") ?? chip); });
        expect((await screen.findAllByText("Desember 2026 · WO 10.000 · PO 0 · Selisih 10.000")).length).toBeGreaterThan(0);
    });

    test("AC42: the tooltip shows the ordered quantity and the remaining difference", () => {
        render(<Table openPo={{ unbought: [{ month: 12, year: 2026, work_order_quantity: 3000, po_quantity: 500 }], onOpenPoCell: vi.fn() }} />);
        const chip = within(screen.getByTestId("open_po_monthly")).getByText("WO belum dibelikan");
        expect(chip.closest("[aria-label]")?.getAttribute("aria-label")).toContain("Desember 2026 · WO 3.000 · PO 500 · Selisih 2.500");
    });

    test("several entries list oldest first in the aria-label", () => {
        render(<Table openPo={{
            unbought: [
                { month: 1, year: 2027, work_order_quantity: 20, po_quantity: 5 },
                { month: 11, year: 2026, work_order_quantity: 10, po_quantity: 0 },
            ],
            onOpenPoCell: vi.fn(),
        }} />);
        const label = within(screen.getByTestId("open_po_monthly")).getByText("WO belum dibelikan").closest("[aria-label]")?.getAttribute("aria-label") ?? "";
        expect(label.indexOf("November 2026")).toBeGreaterThanOrEqual(0);
        expect(label.indexOf("November 2026")).toBeLessThan(label.indexOf("Januari 2027"));
    });

    test("no chip with a missing or empty work_order_unbought", () => {
        const view = render(<Table openPo={{ onOpenPoCell: vi.fn() }} />);
        expect(screen.queryByText("WO belum dibelikan")).toBeNull();
        view.unmount();
        render(<Table openPo={{ unbought: [], onOpenPoCell: vi.fn() }} />);
        expect(screen.queryByText("WO belum dibelikan")).toBeNull();
    });

    test("AC43: the ≠ WO mark of a month entry stays and works beside the chip", () => {
        const onOpenPoCell = vi.fn();
        render(<Table openPo={{ gaps: [{ month: 1, year: 2026, work_order_quantity: 100, po_quantity: 40 }], unbought, onOpenPoCell }} />);
        const cell = within(screen.getByTestId("open_po_monthly"));
        expect(cell.getAllByText("≠ WO")).toHaveLength(1);
        expect(cell.getByText("WO belum dibelikan")).toBeTruthy();
        fireEvent.click(cell.getByRole("button", { name: /Open PO Kain Katun Jan 2026/ }));
        expect(onOpenPoCell).toHaveBeenCalledTimes(1);
    });
});

test("BR8: Net Stock shows one live Stok value, with no Belum SO mark and no earlier balance", () => {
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
        return <table><thead>{table.getHeaderGroups().map(g => <tr key={g.id}>{g.headers.map(h => <th key={h.id} colSpan={h.colSpan}>{h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}</th>)}</tr>)}</thead>
            <tbody>{table.getRowModel().rows.map(r => <tr key={r.id}>{r.getVisibleCells().map(cell => <td key={cell.id} data-testid={cell.column.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody></table>;
    }

    render(<StockTable row={{ ...rowData, current_stock: 73 }} />);
    const cell = within(screen.getByTestId("net_stock"));
    expect(cell.getByText("Stok: 73")).toBeTruthy();
    expect(cell.queryByText(/Belum SO/)).toBeNull();
    expect(cell.queryByText(/Saldo terakhir/)).toBeNull();
    expect(screen.queryByTestId("in_qc")).toBeNull();
    expect(screen.queryByRole("columnheader", { name: /Di QC/ })).toBeNull();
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

test("DS-N04: the archived need cell keeps its aria-label and has no title tooltip", () => {
    render(<Table readOnly />);
    const cell = screen.getByLabelText("Kebutuhan arsip Kain Katun Jan 2026");
    expect(cell.hasAttribute("title")).toBe(false);
});
