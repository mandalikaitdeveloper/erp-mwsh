// @vitest-environment jsdom
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RMStockSummaryPage } from "@/features/inventory/rm/stock/components/stock-summary";
import * as stockHooks from "@/features/inventory/rm/stock/use.stock";
import type { ResponseRMStockSummaryDTO } from "@erp/shared/inventory/rm/stock/stock.schema";

vi.mock("@/features/inventory/rm/stock/use.stock", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/inventory/rm/stock/use.stock")>();
    return {
        ...actual,
        useRMStockSummaryQuery: vi.fn(),
        useRMStockSummaryTableState: vi.fn(),
    };
});
vi.mock("@/components/providers/page-title", () => ({
    usePageTitle: vi.fn(),
}));

describe("RMStockSummaryPage", () => {
    let queryClient: QueryClient;

    beforeEach(() => {
        queryClient = new QueryClient({
            defaultOptions: { queries: { retry: false } },
        });
        vi.clearAllMocks();

        const mockState = {
            queryParams: { page: 1, take: 25, sortBy: "barcode" as const, sortOrder: "asc" as const },
            search: "",
            setSearch: vi.fn(),
            setPage: vi.fn(),
            setPageSize: vi.fn(),
            onSort: vi.fn(),
            sortBy: "barcode",
            sortOrder: "asc",
        };
        vi.mocked(stockHooks.useRMStockSummaryTableState).mockReturnValue(
            mockState as unknown as ReturnType<typeof stockHooks.useRMStockSummaryTableState>,
        );
    });

    const renderComponent = () =>
        render(
            <QueryClientProvider client={queryClient}>
                <RMStockSummaryPage />
            </QueryClientProvider>,
        );

    it("renders table with data", async () => {
        const mockData: ResponseRMStockSummaryDTO = {
            barcode: "RM-01",
            name: "Bahan B",
            slug: "rm-01",
            months: [
                { period_month: "2026-06", total_qty: 250, good_qty: 250, hold_qty: 0, reject_qty: 0, physical_qty: 250, available_qty: 250 },
                { period_month: "2026-07", total_qty: 200, good_qty: 200, hold_qty: 0, reject_qty: 0, physical_qty: 200, available_qty: 200 },
            ],
        };

        vi.mocked(stockHooks.useRMStockSummaryQuery).mockReturnValue({
            data: [mockData],
            meta: { total: 1, page: 1, take: 25 } as unknown as ReturnType<typeof stockHooks.useRMStockSummaryQuery>["meta"],
            isLoading: false,
            isFetching: false,
            isError: false,
            refetch: vi.fn() as unknown as ReturnType<typeof stockHooks.useRMStockSummaryQuery>["refetch"],
        });

        renderComponent();
        expect(screen.getByText("Summary Stok RM")).toBeTruthy();
        expect(screen.getByPlaceholderText(/Cari RM barcode/i)).toBeTruthy();

        await waitFor(() => {
            expect(screen.getByText("RM-01")).toBeTruthy();
            expect(screen.getByText("Bahan B")).toBeTruthy();
            expect(screen.getByText("200")).toBeTruthy();
            expect(screen.getByText("250")).toBeTruthy();
        });
    });

    it("renders exactly two month headers from data with months 2026-06, 2026-07 (ascending)", async () => {
        const mockData: ResponseRMStockSummaryDTO = {
            barcode: "RM-01",
            name: "Bahan B",
            slug: "rm-01",
            months: [
                { period_month: "2026-06", total_qty: 250, good_qty: 250, hold_qty: 0, reject_qty: 0, physical_qty: 250, available_qty: 250 },
                { period_month: "2026-07", total_qty: 200, good_qty: 200, hold_qty: 0, reject_qty: 0, physical_qty: 200, available_qty: 200 },
            ],
        };

        vi.mocked(stockHooks.useRMStockSummaryQuery).mockReturnValue({
            data: [mockData],
            meta: { total: 1, page: 1, take: 25 } as unknown as ReturnType<typeof stockHooks.useRMStockSummaryQuery>["meta"],
            isLoading: false,
            isFetching: false,
            isError: false,
            refetch: vi.fn() as unknown as ReturnType<typeof stockHooks.useRMStockSummaryQuery>["refetch"],
        });

        renderComponent();

        await waitFor(() => {
            expect(screen.getByRole("columnheader", { name: "Jun 2026" })).toBeTruthy();
            expect(screen.getByRole("columnheader", { name: "Jul 2026" })).toBeTruthy();
        });

        const headers = screen.getAllByRole("columnheader");
        const headerTexts = headers.map((h) => h.textContent?.trim());
        expect(headerTexts).toEqual(["Code", "Jun 2026", "Jul 2026"]);
    });

    it("renders empty cell when a row has no entry for a period month", async () => {
        const mockRows: ResponseRMStockSummaryDTO[] = [
            {
                barcode: "RM-01",
                name: "Bahan B",
                slug: "rm-01",
                months: [
                    { period_month: "2026-06", total_qty: 250, good_qty: 250, hold_qty: 0, reject_qty: 0, physical_qty: 250, available_qty: 250 },
                    { period_month: "2026-07", total_qty: 200, good_qty: 200, hold_qty: 0, reject_qty: 0, physical_qty: 200, available_qty: 200 },
                ],
            },
            {
                barcode: "RM-02",
                name: "Bahan C",
                slug: "rm-02",
                months: [
                    { period_month: "2026-07", total_qty: 120, good_qty: 120, hold_qty: 0, reject_qty: 0, physical_qty: 120, available_qty: 120 },
                ],
            },
        ];

        vi.mocked(stockHooks.useRMStockSummaryQuery).mockReturnValue({
            data: mockRows,
            meta: { total: 2, page: 1, take: 25 } as unknown as ReturnType<typeof stockHooks.useRMStockSummaryQuery>["meta"],
            isLoading: false,
            isFetching: false,
            isError: false,
            refetch: vi.fn() as unknown as ReturnType<typeof stockHooks.useRMStockSummaryQuery>["refetch"],
        });

        renderComponent();

        await waitFor(() => {
            expect(screen.getByText("RM-01")).toBeTruthy();
            expect(screen.getByText("RM-02")).toBeTruthy();
        });

        const rows = screen.getAllByRole("row");
        const secondRowCells = within(rows[2]).getAllByRole("cell");
        expect(within(secondRowCells[1]).queryByText("Fisik")).toBeNull();
        expect(secondRowCells[1].textContent?.trim()).toBe("");
        expect(within(secondRowCells[2]).getByText("Fisik")).toBeTruthy();
        expect(within(secondRowCells[2]).getByText("120")).toBeTruthy();
    });

    it("renders loading state", () => {
        vi.mocked(stockHooks.useRMStockSummaryQuery).mockReturnValue({
            data: [],
            meta: undefined,
            isLoading: true,
            isFetching: true,
            isError: false,
            refetch: vi.fn() as unknown as ReturnType<typeof stockHooks.useRMStockSummaryQuery>["refetch"],
        });

        const { container } = renderComponent();
        expect(container.querySelector(".animate-pulse")).toBeTruthy();
    });

    it("renders error state and refetches on button click", () => {
        const refetch = vi.fn();
        vi.mocked(stockHooks.useRMStockSummaryQuery).mockReturnValue({
            data: [],
            meta: undefined,
            isLoading: false,
            isFetching: false,
            isError: true,
            refetch: refetch as unknown as ReturnType<typeof stockHooks.useRMStockSummaryQuery>["refetch"],
        });

        renderComponent();
        expect(screen.getByText("Gagal memuat data summary stok. Silakan coba lagi.")).toBeTruthy();
        const retryButton = screen.getByRole("button", { name: "Coba Lagi" });
        expect(retryButton).toBeTruthy();
        fireEvent.click(retryButton);
        expect(refetch).toHaveBeenCalledTimes(1);
    });
});
