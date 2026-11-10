// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { useState, type ReactNode } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import * as candidatesService from "@/features/purchase/po/candidates/candidates.service";
import { notificationAtom } from "@/shared/store";
import { getRmRecommendationColumns } from "@/features/forecast/rm/components/recommendation-columns";
import { useRecommendationBulkApprove } from "@/features/forecast/rm/use.recommendation-bulk";
import { BulkApproveBar } from "@/features/purchase/po/candidates/components/bulk-approve";
import type { PermissionKey } from "@/shared/permissions";
import { bulkApproveResponse, bulkApproveResult } from "@/test/purchase/po/fixtures";

// Integration through the real hook (s3-F2): only the service below it is mocked (FQ03).
vi.mock("@/features/purchase/po/candidates/candidates.service");
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: (keys: PermissionKey[]) => keys.length > 0, hasAll: () => true }),
}));
const apiFetchMock = vi.mocked(candidatesService.approveCandidateWorkOrderBulk);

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
const rowOf = (id: number, patch: Partial<ResponseForecastRmDTO> = {}): ResponseForecastRmDTO => ({
    ...base, rm_slug: `rm-${id}`, rm_code: `RM-${id}`, rm_name: `RM ${id}`, work_order_id: id, work_order_version: 1, ...patch,
    planning: {
        source: "FG_BOM", group: null, supplier_priority_valid: true, purchase_category: "LOCAL", work_order_id: id,
        hidden_at: null, effective_horizon: 1, monthly: [], safety_stock: 10, safety_stock_outlet: 0, total_safety_stock: 10,
        total_need: 1, total_need_two_months: 1, recommendation_quantity: 1,
    },
});

// The screen's rows come from a refetch: the test swaps them after the call, like the invalidated list query does.
let currentRows: ResponseForecastRmDTO[] = [];
function Screen({ viewKey = "2026-8" }: { viewKey?: string }) {
    const [rows] = useState(() => currentRows);
    const bulkApprove = useRecommendationBulkApprove(currentRows.length > 0 ? currentRows : rows, viewKey);
    const columns = getRmRecommendationColumns({
        periods: [], fgForecastActive: true, onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn(),
        onWorkOrder: vi.fn(), onEditHorizon: vi.fn(), onEditNeed: vi.fn(), readOnly: false, bulk: bulkApprove.columnState,
    });
    const table = useReactTable({ data: currentRows, columns, getCoreRowModel: getCoreRowModel() });
    return <div>
        <BulkApproveBar selection={bulkApprove.selection} isPending={bulkApprove.isPending} onApprove={() => void bulkApprove.approve()} onClear={bulkApprove.clear} />
        <table><thead>{table.getHeaderGroups().map(group => <tr key={group.id}>{group.headers.map(header => <th key={header.id}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</th>)}</tr>)}</thead>
            <tbody>{table.getRowModel().rows.map(row => <tr key={row.id}>{row.getVisibleCells().map(cell => <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody></table>
    </div>;
}

function mount() {
    const jotai = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={jotai}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    return { jotai, view: render(<Screen />, { wrapper }), wrapper };
}

beforeEach(() => apiFetchMock.mockReset());

describe("Recommendation bulk approve through the real hook (s3-F2, AC25)", () => {
    test("2 approved + 1 failed: toast, selection after refetch, and the failed-row message", async () => {
        currentRows = [rowOf(1), rowOf(2), rowOf(3)];
        apiFetchMock.mockResolvedValueOnce(bulkApproveResponse([bulkApproveResult(1, true), bulkApproveResult(2, true), bulkApproveResult(3, false)]));
        const { jotai, view } = mount();
        fireEvent.click(screen.getByRole("checkbox", { name: "Pilih semua Work Order untuk approve" }));
        fireEvent.click(screen.getByRole("button", { name: "Approve terpilih (3)" }));
        await waitFor(() => expect(apiFetchMock.mock.calls).toEqual([["LOCAL", { rows: [1, 2, 3].map((id) => ({ work_order_id: id, expected_version: 1 })) }]]));
        await waitFor(() => expect(jotai.get(notificationAtom).message).toBe("2 disetujui, 1 gagal"));
        // Refetch: the approved rows are APPROVED now, the failed row is still DRAFT but at a newer version.
        currentRows = [rowOf(1, { work_order_status: "APPROVED" }), rowOf(2, { work_order_status: "APPROVED" }), rowOf(3, { work_order_version: 5 })];
        view.rerender(<Screen />);
        // Row 3 changed version: it leaves the selection with a note, and the user ticks it again (fe r2 F1).
        expect((await screen.findByRole("alert")).textContent).toBe("Work Order berubah. Pilih lagi untuk approve");
        expect(screen.queryByRole("button", { name: /Approve terpilih/ })).toBeNull();
        expect(screen.getByRole("checkbox", { name: "Pilih RM 3 untuk approve" }).getAttribute("aria-checked")).toBe("false");
        expect(screen.queryByRole("checkbox", { name: "Pilih RM 1 untuk approve" })).toBeNull();
        expect(screen.queryByRole("checkbox", { name: "Pilih RM 2 untuk approve" })).toBeNull();
        // Ticked again, the row is sent with the version the user now sees.
        fireEvent.click(screen.getByRole("checkbox", { name: "Pilih RM 3 untuk approve" }));
        apiFetchMock.mockResolvedValueOnce(bulkApproveResponse([bulkApproveResult(3, true)]));
        fireEvent.click(screen.getByRole("button", { name: "Approve terpilih (1)" }));
        await waitFor(() => expect(apiFetchMock.mock.calls[1]).toEqual(["LOCAL", { rows: [{ work_order_id: 3, expected_version: 5 }] }]));
    });
});
