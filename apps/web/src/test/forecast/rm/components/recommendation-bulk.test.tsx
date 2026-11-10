// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { ReactNode } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { getRmRecommendationColumns } from "@/features/forecast/rm/components/recommendation-columns";
import type { BulkApproveColumnState } from "@/features/purchase/po/candidates/candidates.bulk";
import { EMPTY_BULK_SELECTION, toggleBulkRow } from "@/features/purchase/po/candidates/candidates.bulk";
import { recommendationBulkCandidate } from "@/features/forecast/rm/recommendation-state";
import type { PermissionKey } from "@/shared/permissions";

vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));

const permission = vi.hoisted(() => ({ has: vi.fn<(key: string) => boolean>(() => true) }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: permission.has,
        hasAny: (keys: PermissionKey[]) => keys.some(permission.has),
        hasAll: (keys: PermissionKey[]) => keys.every(permission.has),
    }),
}));

const base: ResponseForecastRmDTO = {
    rm_slug: "rm-1", rm_code: "RM-1", rm_name: "RM 1",
    z_value: 1.65, lead_time: 14, moq: 0, current_stock: 50, need_produce: 20,
    total_forecast: 100, safety_stock: 10, total_demand: 110, add_ss_ratio: 0, safety_percentage: 0, mape: 12,
    sales_history: [], monthly_data: [], safety_stock_summary: null, recipe_safety_stock_avg: 55, effective_safety_stock: 10,
    total_need: 100, total_need_horizon_effective: 1, net_stock: 40, open_po_quantity: 15, open_po_monthly: [],
    available_stock: 55, recommendation_quantity: 45, total_need_horizon: null,
    work_order_status: "DRAFT", work_order_quantity: 10, work_order_id: 7, work_order_version: 2,
    recommendation_correction: null,
};
const withPlanning = (row: ResponseForecastRmDTO, category: "LOCAL" | "IMPORT" | null): ResponseForecastRmDTO => ({
    ...row,
    planning: {
        source: "FG_BOM", group: null, supplier_priority_valid: true, purchase_category: category, work_order_id: row.work_order_id ?? null,
        hidden_at: null, effective_horizon: 1, monthly: [], safety_stock: 10, safety_stock_outlet: 0, total_safety_stock: 10,
        total_need: 1, total_need_two_months: 1, recommendation_quantity: 1,
    },
});

function Table({ rows, bulk, readOnly = false }: { rows: ResponseForecastRmDTO[]; bulk?: BulkApproveColumnState; readOnly?: boolean }) {
    const columns = getRmRecommendationColumns({
        periods: [], fgForecastActive: true, onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn(),
        onWorkOrder: vi.fn(), onEditHorizon: vi.fn(), onEditNeed: vi.fn(), readOnly, bulk,
    });
    const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel() });
    return <table><thead>{table.getHeaderGroups().map(group => <tr key={group.id}>{group.headers.map(header => <th key={header.id} colSpan={header.colSpan}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</th>)}</tr>)}</thead>
        <tbody>{table.getRowModel().rows.map(row => <tr key={row.id}>{row.getVisibleCells().map(cell => <td key={cell.id} data-testid={`${row.original.rm_slug}:${cell.column.id}`}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody></table>;
}

const stateOf = (rows: ResponseForecastRmDTO[], selected: ResponseForecastRmDTO[] = [], failures = new Map<number, string>()): BulkApproveColumnState => ({
    selection: selected.reduce((selection, row) => toggleBulkRow(selection, recommendationBulkCandidate(row)!), EMPTY_BULK_SELECTION),
    failures,
    viewCandidates: rows.flatMap((row) => recommendationBulkCandidate(row) ?? []),
    isPending: false,
    onToggle: vi.fn(), onSelectAll: vi.fn(), onDeselect: vi.fn(),
});

beforeEach(() => {
    permission.has.mockReset();
    permission.has.mockReturnValue(true);
});

describe("Recommendation bulk approve checkboxes (AC24, AC25)", () => {
    test("only Pending rows with a purchase category get a checkbox", () => {
        const pending = withPlanning(base, "LOCAL");
        const approved = withPlanning({ ...base, rm_slug: "rm-2", rm_name: "RM 2", work_order_status: "APPROVED", work_order_id: 8 }, "LOCAL");
        const none = withPlanning({ ...base, rm_slug: "rm-3", rm_name: "RM 3", work_order_status: null, work_order_id: null, work_order_version: null }, "LOCAL");
        const noCategory = withPlanning({ ...base, rm_slug: "rm-4", rm_name: "RM 4", work_order_id: 9 }, null);
        const rows = [pending, approved, none, noCategory];
        render(<Table rows={rows} bulk={stateOf(rows)} />);
        expect(screen.getByRole("checkbox", { name: "Pilih RM 1 untuk approve" })).toBeTruthy();
        for (const name of ["RM 2", "RM 3", "RM 4"]) expect(screen.queryByRole("checkbox", { name: `Pilih ${name} untuk approve` })).toBeNull();
    });

    test("ticking a row reports the candidate with the Work Order id and version", () => {
        const row = withPlanning(base, "LOCAL");
        const state = stateOf([row]);
        render(<Table rows={[row]} bulk={state} />);
        fireEvent.click(screen.getByRole("checkbox", { name: "Pilih RM 1 untuk approve" }));
        expect(state.onToggle).toHaveBeenCalledWith({ key: "rm-1", workOrderId: 7, version: 2, category: "LOCAL" });
    });

    test("a row of another category is disabled while a selection exists", () => {
        const local = withPlanning(base, "LOCAL");
        const imported = withPlanning({ ...base, rm_slug: "rm-2", rm_name: "RM 2", work_order_id: 8 }, "IMPORT");
        render(<Table rows={[local, imported]} bulk={stateOf([local, imported], [local])} />);
        expect(screen.getByRole("checkbox", { name: "Pilih RM 1 untuk approve" }).hasAttribute("disabled")).toBe(false);
        expect(screen.getByRole("checkbox", { name: "Pilih RM 2 untuk approve" }).hasAttribute("disabled")).toBe(true);
    });

    test("a failed row keeps its checkbox ticked and shows its note", () => {
        const row = withPlanning(base, "LOCAL");
        render(<Table rows={[row]} bulk={stateOf([row], [row], new Map([[7, "Work Order harus DRAFT untuk di-approve"]]))} />);
        const cell = screen.getByTestId("rm-1:bulk_approve");
        expect(within(cell).getByRole("checkbox").getAttribute("aria-checked")).toBe("true");
        expect(within(cell).getByRole("alert").textContent).toBe("Work Order harus DRAFT untuk di-approve");
    });

    test("without the candidate-approve key of the row category there is no checkbox", () => {
        permission.has.mockImplementation((key) => key !== "purchase:po:local:candidate-approve");
        const row = withPlanning(base, "LOCAL");
        render(<Table rows={[row]} bulk={stateOf([row])} />);
        expect(screen.queryByRole("checkbox")).toBeNull();
    });

    test("no bulk state or a read-only table draws no approve column", () => {
        const row = withPlanning(base, "LOCAL");
        const view = render(<Table rows={[row]} />);
        expect(screen.queryByTestId("rm-1:bulk_approve")).toBeNull();
        view.rerender(<Table rows={[row]} bulk={stateOf([row])} readOnly />);
        expect(screen.queryByTestId("rm-1:bulk_approve")).toBeNull();
    });

    test("'Pilih semua' reports the Pending rows of the view in view order", () => {
        const first = withPlanning(base, "LOCAL");
        const second = withPlanning({ ...base, rm_slug: "rm-2", rm_name: "RM 2", work_order_id: 8 }, "LOCAL");
        const state = stateOf([first, second]);
        render(<Table rows={[first, second]} bulk={state} />);
        fireEvent.click(screen.getByRole("checkbox", { name: "Pilih semua Work Order untuk approve" }));
        expect(state.onSelectAll).toHaveBeenCalledWith([
            { key: "rm-1", workOrderId: 7, version: 2, category: "LOCAL" },
            { key: "rm-2", workOrderId: 8, version: 2, category: "LOCAL" },
        ]);
    });
});
