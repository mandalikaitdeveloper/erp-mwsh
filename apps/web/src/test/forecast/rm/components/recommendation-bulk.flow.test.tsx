// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { RowSelectionState } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/table/data";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { useState, type ReactNode } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import * as candidatesService from "@/features/purchase/po/candidates/candidates.service";
import { notificationAtom } from "@/shared/store";
import { getRmRecommendationColumns } from "@/features/forecast/rm/components/recommendation-columns";
import { useRecommendationBulkApprove } from "@/features/forecast/rm/use.recommendation-bulk";
import { RecommendationBulkApproveDialog } from "@/features/forecast/rm/components/recommendation-bulk-approve-dialog";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { PermissionKey } from "@/shared/permissions";
import { bulkApproveResponse, bulkApproveResult } from "@/test/purchase/po/fixtures";

// Integration through the real hook (s3-F2): only the service below it is mocked (FQ03).
vi.mock("@/features/purchase/po/candidates/candidates.service");
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
const permission = vi.hoisted(() => ({ has: vi.fn<(key: PermissionKey) => boolean>() }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: permission.has, hasAny: (keys: PermissionKey[]) => keys.some(permission.has), hasAll: () => true }),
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
const rowOf = (id: number, patch: Partial<ResponseForecastRmDTO> = {}, category: PurchaseOrderCategoryDTO = "LOCAL"): ResponseForecastRmDTO => ({
    ...base, rm_slug: `rm-${id}`, rm_code: `RM-${id}`, rm_name: `RM ${id}`, work_order_id: id, work_order_version: 1,
    planning: {
        source: "FG_BOM", group: null, supplier_priority_valid: true, purchase_category: category, work_order_id: id,
        hidden_at: null, effective_horizon: 1, monthly: [], safety_stock: 10, safety_stock_outlet: 0, total_safety_stock: 10,
        total_need: 1, total_need_two_months: 1, recommendation_quantity: 1,
    },
    ...patch,
});

function Screen({ rows, viewKey = "2026-8", initialSelection = {} }: {
    rows: ResponseForecastRmDTO[]; viewKey?: string; initialSelection?: RowSelectionState;
}) {
    const [selection, setSelection] = useState(initialSelection);
    const selected = rows.filter((row) => selection[row.rm_slug]);
    const approval = useRecommendationBulkApprove(selected, {
        viewKey, period: { month: 8, year: 2026 }, selectedCount: Object.values(selection).filter(Boolean).length,
    });
    const columns = getRmRecommendationColumns({
        periods: [], fgForecastActive: true, onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn(),
        onWorkOrder: vi.fn(), onEditHorizon: vi.fn(), onEditNeed: vi.fn(), approvalFailures: approval.failures,
    });
    return <>
        <RecommendationBulkApproveDialog key={viewKey} approval={approval}
            onKeep={(ids) => setSelection(Object.fromEntries(ids.map((id) => [id, true])))} />
        <DataTable columns={columns} data={rows} page={1} pageSize={25} total={rows.length}
            onPageChange={vi.fn()} onPageSizeChange={vi.fn()} persistState={false}
            getRowId={(row) => row.rm_slug} enableMultiSelect rowSelection={selection} onRowSelectionChange={setSelection} />
    </>;
}

function mount(rows: ResponseForecastRmDTO[], initialSelection?: RowSelectionState) {
    const jotai = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={jotai}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    return { jotai, view: render(<Screen rows={rows} initialSelection={initialSelection} />, { wrapper }) };
}

const dialog = () => screen.getByRole("dialog", { name: "Konfirmasi approve Work Order" });
const rowCheckbox = (name: string) => within(screen.getByRole("row", { name: new RegExp(name) })).getByRole("checkbox");

beforeEach(() => {
    apiFetchMock.mockReset();
    permission.has.mockReset().mockReturnValue(true);
});

describe("Recommendation bulk approve through the shared row selection", () => {
    test("requires the user to trim five selected materials to the four eligible WO before approval", () => {
        const rows = [rowOf(1), rowOf(2), rowOf(3, { work_order_status: null }), rowOf(4), rowOf(5)];
        mount(rows);
        fireEvent.click(screen.getByRole("checkbox", { name: "Select all" }));
        expect(screen.getByText("RM 3 · Belum ada Work Order")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Approve WO" }).hasAttribute("disabled")).toBe(true);
        expect(screen.queryByRole("button", { name: "Approve 4 WO" })).toBeNull();
        expect(rowCheckbox("RM 3").getAttribute("aria-checked")).toBe("true");

        fireEvent.click(screen.getByRole("button", { name: "Sisakan 4 WO" }));
        expect(rowCheckbox("RM 3").getAttribute("aria-checked")).toBe("false");
        expect(screen.getAllByRole("checkbox", { name: "Select row", checked: true })).toHaveLength(4);
        fireEvent.click(screen.getByRole("button", { name: "Approve 4 WO" }));
        expect(within(dialog()).getByRole("list", { name: "WO yang akan disetujui" }).children).toHaveLength(4);
        expect(within(dialog()).getByRole("button", { name: "Setujui 4 WO" })).toBeTruthy();
        expect(apiFetchMock.mock.calls).toEqual([]);
    });

    test("explains excluded rows and trims selection to the chosen category before confirming", async () => {
        permission.has.mockImplementation((key) => key !== "purchase:po:fragrance:candidate-approve");
        const locked = rowOf(7);
        locked.planning?.monthly.push({ month: 8, year: 2026, source_need: 1, override_need: null, effective_need: 1, locked: true });
        const rows = [
            rowOf(1), rowOf(2, {}, "IMPORT"), rowOf(3, { work_order_status: "APPROVED" }),
            rowOf(4, {}, "FRAGRANCE"), rowOf(5, { work_order_status: null }),
            rowOf(6, { recommendation_correction: { quantity: 4, reason: "Buffer", version: 1, updated_by: null, updated_at: null } }),
            locked,
        ];
        mount(rows, { "off-page": true });
        fireEvent.click(screen.getByRole("checkbox", { name: "Select all" }));
        const notice = screen.getByRole("group", { name: "Sesuaikan pilihan WO" });
        expect(apiFetchMock.mock.calls).toEqual([]);
        expect(screen.getByRole("button", { name: "Approve WO" }).hasAttribute("disabled")).toBe(true);
        expect(within(notice).getByText(/RM 3 · Work Order sudah disetujui/)).toBeTruthy();
        expect(within(notice).getByText(/RM 4 · Anda tidak memiliki izin/)).toBeTruthy();
        expect(within(notice).getByText(/RM 5 · Belum ada Work Order/)).toBeTruthy();
        expect(within(notice).getByText(/RM 6 · Work Order masih dalam koreksi/)).toBeTruthy();
        expect(within(notice).getByText(/RM 7 · Periode WO sudah difinalisasi/)).toBeTruthy();
        expect(within(notice).getByText(/1 RM dipilih dari halaman lain/)).toBeTruthy();
        expect(within(notice).getByText("Pilih satu kategori pembelian per pengajuan.")).toBeTruthy();

        fireEvent.click(within(notice).getByRole("button", { name: "Sisakan 1 WO Impor" }));
        expect(screen.getAllByRole("checkbox", { name: "Select row", checked: true })).toHaveLength(1);
        fireEvent.click(screen.getByRole("button", { name: "Approve 1 WO" }));
        const reviewList = within(dialog()).getByRole("list", { name: "WO yang akan disetujui" });
        expect(within(reviewList).getAllByRole("listitem")).toHaveLength(1);
        expect(within(reviewList).getByText(/WO #2 · RM-2 · Qty 10/)).toBeTruthy();
        apiFetchMock.mockResolvedValueOnce(bulkApproveResponse([bulkApproveResult(2, true)]));
        fireEvent.click(within(dialog()).getByRole("button", { name: "Setujui 1 WO" }));
        await waitFor(() => expect(apiFetchMock.mock.calls).toEqual([["IMPORT", { rows: [{ work_order_id: 2, expected_version: 1 }] }]]));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(rowCheckbox("RM 2").getAttribute("aria-checked")).toBe("true");
        expect(screen.getByRole("button", { name: "Approve WO" }).hasAttribute("disabled")).toBe(true);
    });

    test("refuses to send a changed Work Order until the user reviews its latest quantity", async () => {
        const { view } = mount([rowOf(1)]);
        fireEvent.click(rowCheckbox("RM 1"));
        fireEvent.click(screen.getByRole("button", { name: "Approve 1 WO" }));
        view.rerender(<Screen rows={[rowOf(1, { work_order_version: 5, work_order_quantity: 25 })]} />);
        expect(within(dialog()).getByRole("alert").textContent).toContain("data WO berubah");
        expect(within(dialog()).getByRole("button", { name: "Setujui 1 WO" }).hasAttribute("disabled")).toBe(true);
        expect(apiFetchMock.mock.calls).toEqual([]);
        fireEvent.click(within(dialog()).getByRole("button", { name: "Batal" }));
        fireEvent.click(screen.getByRole("button", { name: "Approve 1 WO" }));
        expect(within(dialog()).getByText(/Qty 25/)).toBeTruthy();
        apiFetchMock.mockResolvedValueOnce(bulkApproveResponse([bulkApproveResult(1, true)]));
        fireEvent.click(within(dialog()).getByRole("button", { name: "Setujui 1 WO" }));
        await waitFor(() => expect(apiFetchMock.mock.calls).toEqual([["LOCAL", { rows: [{ work_order_id: 1, expected_version: 5 }] }]]));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    test("keeps report selection available without the category approval permission", () => {
        permission.has.mockImplementation((key) => !key.endsWith(":candidate-approve"));
        mount([rowOf(1)]);
        fireEvent.click(rowCheckbox("RM 1"));
        expect(rowCheckbox("RM 1").getAttribute("aria-checked")).toBe("true");
        expect(screen.queryByRole("button", { name: /^Approve/ })).toBeNull();
    });

    test("previews at most 100 WO from the shared selection and explains the limit", () => {
        const rows = Array.from({ length: 101 }, (_, index) => rowOf(index + 1));
        mount(rows, Object.fromEntries(rows.map((row) => [row.rm_slug, true])));
        expect(screen.getByText("Maksimal 100 WO per pengajuan.")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Approve WO" }).hasAttribute("disabled")).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Sisakan 100 WO" }));
        fireEvent.click(screen.getByRole("button", { name: "Approve 100 WO" }));
        const reviewList = within(dialog()).getByRole("list", { name: "WO yang akan disetujui" });
        expect(within(reviewList).getAllByRole("listitem")).toHaveLength(100);
        expect(apiFetchMock.mock.calls).toEqual([]);
    });

    test("keeps the selected RM for reports and shows the failure beside Status WO", async () => {
        const { jotai } = mount([rowOf(1), rowOf(2), rowOf(3)]);
        apiFetchMock.mockResolvedValueOnce(bulkApproveResponse([bulkApproveResult(1, true), bulkApproveResult(2, true), bulkApproveResult(3, false)]));
        fireEvent.click(screen.getByRole("checkbox", { name: "Select all" }));
        fireEvent.click(screen.getByRole("button", { name: "Approve 3 WO" }));
        const confirm = within(dialog()).getByRole("button", { name: "Setujui 3 WO" });
        fireEvent.click(confirm);
        fireEvent.click(confirm);
        await waitFor(() => expect(jotai.get(notificationAtom).message).toBe("2 disetujui, 1 gagal"));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(apiFetchMock).toHaveBeenCalledTimes(1);
        const failedRow = screen.getByRole("row", { name: /RM 3/ });
        expect(within(failedRow).getByRole("alert").textContent).toBe(bulkApproveResult(3, false).message);
        expect(rowCheckbox("RM 3").getAttribute("aria-checked")).toBe("true");
        fireEvent.click(screen.getByRole("button", { name: "Sisakan 1 WO" }));
        fireEvent.click(screen.getByRole("button", { name: "Approve 1 WO" }));
        expect(within(dialog()).getByText(/WO #3/)).toBeTruthy();
        expect(within(dialog()).queryByText(/WO #1|WO #2/)).toBeNull();
    });
});
