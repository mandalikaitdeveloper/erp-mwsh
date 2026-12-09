// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { ReactNode } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { getRmRecommendationColumns } from "@/features/forecast/rm/components/recommendation-columns";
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
    item_id: "rm-1", sku: "RM-1", name: "RM 1", item_type: "RM",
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
        hidden_at: null, effective_horizon: 1, monthly: [], safety_stock: 10,
        total_need: 1, total_need_two_months: 1, recommendation_quantity: 1,
    },
});

function Table({ rows, approvalFailures }: { rows: ResponseForecastRmDTO[]; approvalFailures?: ReadonlyMap<number, string> }) {
    const columns = getRmRecommendationColumns({
        periods: [], fgForecastActive: true, onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn(),
        onWorkOrder: vi.fn(), onEditHorizon: vi.fn(), onEditNeed: vi.fn(), readOnly: false, approvalFailures,
    });
    const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel() });
    return <table><thead>{table.getHeaderGroups().map(group => <tr key={group.id}>{group.headers.map(header => <th key={header.id} colSpan={header.colSpan}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</th>)}</tr>)}</thead>
        <tbody>{table.getRowModel().rows.map(row => <tr key={row.id}>{row.getVisibleCells().map(cell => <td key={cell.id} data-testid={`${row.original.item_id}:${cell.column.id}`}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody></table>;
}

beforeEach(() => {
    permission.has.mockReset();
    permission.has.mockReturnValue(true);
});

// wo-single-approval AC24, AC25: approval uses the shared selection column, so the table has no approve column.
describe("Recommendation columns and bulk WO approval", () => {
    test("draws no separate approve checkbox column", () => {
        render(<Table rows={[withPlanning(base, "LOCAL")]} />);
        expect(screen.queryByRole("checkbox")).toBeNull();
        expect(screen.queryByTestId("rm-1:bulk_approve")).toBeNull();
    });

    test("shows the failure note of the last bulk call in Status WO", () => {
        render(<Table rows={[withPlanning(base, "LOCAL")]} approvalFailures={new Map([[7, "Work Order berubah"]])} />);
        expect(within(screen.getByTestId("rm-1:work_order_review")).getByRole("alert").textContent).toBe("Work Order berubah");
    });

    test("shows no note for a Work Order without a failure", () => {
        render(<Table rows={[withPlanning(base, "LOCAL")]} approvalFailures={new Map([[99, "Lain"]])} />);
        expect(within(screen.getByTestId("rm-1:work_order_review")).queryByRole("alert")).toBeNull();
    });
});
