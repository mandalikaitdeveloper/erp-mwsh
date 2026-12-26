// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { WorkOrderHistoryDialog } from "@/features/forecast/rm/components/work-order-history-dialog";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

const apiFetchMock = vi.mocked(apiFetch);

const mockRow: ResponseForecastRmDTO = {
    item_id: "rm-test",
    sku: "RM-001",
    name: "RM Test Material",
    item_type: "RM",
    z_value: 1.65,
    lead_time: 14,
    moq: 100,
    current_stock: 50,
    need_produce: 20,
    total_forecast: 100,
    safety_stock: 10,
    total_demand: 110,
    add_ss_ratio: 0,
    safety_percentage: 0,
    mape: 12.34,
    sales_history: [],
    monthly_data: [],
    safety_stock_summary: null,
    recipe_safety_stock_avg: 20,
    effective_safety_stock: 20,
    total_need: 100,
    total_need_horizon_effective: 1,
    net_stock: 20,
    open_po_quantity: 0,
    open_po_monthly: [],
    available_stock: 30,
    recommendation_quantity: 110,
    total_need_horizon: null,
    recommendation_correction: null,
    work_order_id: 10,
    work_order_version: 1,
    work_order_status: "DRAFT",
    work_order_quantity: 110,
    planning: undefined,
};

const renderDialog = (row = mockRow, onOpenChange = vi.fn()) =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <WorkOrderHistoryDialog row={row} month={7} year={2026} onOpenChange={onOpenChange} />
        </QueryClientProvider>,
    );

describe("WorkOrderHistoryDialog", () => {
    beforeEach(() => apiFetchMock.mockReset());

    test("renders timeline items with correct badges and content", async () => {
        apiFetchMock.mockResolvedValue({
            items: [
                {
                    id: "hist-1",
                    work_order_id: 10,
                    type: "QUANTITY_UPDATED",
                    before: { quantity: 100, status: "APPROVED", version: 1 },
                    after: { quantity: 120, status: "DRAFT", version: 2 },
                    reason: "Permintaan pasar naik",
                    created_by: "planner@test.com",
                    created_at: "2026-07-05T10:00:00.000Z",
                },
                {
                    id: "hist-2",
                    work_order_id: 10,
                    type: "APPROVED",
                    before: { quantity: 100, status: "DRAFT", version: 1 },
                    after: { quantity: 100, status: "APPROVED", version: 1, approved_by: "manager@test.com" },
                    reason: null,
                    created_by: "manager@test.com",
                    created_at: "2026-07-04T12:00:00.000Z",
                },
                {
                    id: "hist-3",
                    work_order_id: 10,
                    type: "PO_ALLOCATED",
                    before: null,
                    after: { po_slug: "PO-2026-001", allocated_qty: 120 },
                    reason: null,
                    created_by: "purchaser@test.com",
                    created_at: "2026-07-06T08:00:00.000Z",
                },
            ],
            total: 3,
            page: 1,
            take: 20,
            query: { month: 7, year: 2026 },
        } as never);

        renderDialog();

        await waitFor(() => expect(screen.getByText("Kuantitas Diubah")).toBeTruthy());
        expect(screen.getByText("Disetujui")).toBeTruthy();
        expect(screen.getByText("Alokasi PO")).toBeTruthy();
        expect(screen.getByText(/Status kembali ke DRAFT/)).toBeTruthy();
        expect(screen.getByText(/Permintaan pasar naik/)).toBeTruthy();
        expect(screen.getByText("PO-2026-001")).toBeTruthy();
    });

    test("a PRIORITY_UPDATED row shows the badge and the line with the two values (P1-R5-F3, ui.md:143)", async () => {
        apiFetchMock.mockResolvedValue({
            items: [{
                id: "hist-p",
                work_order_id: 10,
                type: "PRIORITY_UPDATED",
                before: { priority: "PRIORITY" },
                after: { priority: "NON_PRIORITY" },
                reason: null,
                created_by: "ppic@test.com",
                created_at: "2026-07-07T08:00:00.000Z",
            }],
            total: 1, page: 1, take: 20, query: { month: 7, year: 2026 },
        } as never);

        renderDialog();

        await waitFor(() => expect(screen.getByText("Priority Diubah")).toBeTruthy());
        expect(screen.getByText("Priority: Priority → Non-Priority")).toBeTruthy();
        // The raw code of an unknown type is not shown.
        expect(screen.queryByText("PRIORITY_UPDATED")).toBeNull();
    });

    test("AC17: the title area names the item by SKU and name", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query: { month: 7, year: 2026 } } as never);

        renderDialog();

        expect(screen.getByText(/Riwayat Work Order — RM Test Material/)).toBeTruthy();
        expect(screen.getByText(/SKU RM-001 · Periode/)).toBeTruthy();
        await waitFor(() => expect(screen.getByText("Belum ada riwayat perubahan untuk periode ini.")).toBeTruthy());
    });

    test("renders empty state when there is no history", async () => {
        apiFetchMock.mockResolvedValue({
            items: [],
            total: 0,
            page: 1,
            take: 20,
            query: { month: 7, year: 2026 },
        } as never);

        renderDialog();

        await waitFor(() =>
            expect(screen.getByText("Belum ada riwayat perubahan untuk periode ini.")).toBeTruthy(),
        );
    });

    test("renders pagination when total items exceed page size", async () => {
        apiFetchMock.mockResolvedValue({
            items: [
                {
                    id: "hist-1",
                    work_order_id: 10,
                    type: "RESET",
                    before: { quantity: 100, status: "APPROVED", version: 1 },
                    after: { status: "DRAFT", version: 2 },
                    reason: "Reset tahun baru",
                    created_by: "admin@test.com",
                    created_at: "2026-07-01T00:00:00.000Z",
                },
            ],
            total: 45,
            page: 1,
            take: 20,
            query: { month: 7, year: 2026 },
        } as never);

        renderDialog();

        await waitFor(() =>
            expect(screen.getByText("Halaman 1 dari 3")).toBeTruthy(),
        );
        expect(screen.getByRole("button", { name: "Berikutnya" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Sebelumnya" })).toHaveProperty("disabled", true);
    });
});
