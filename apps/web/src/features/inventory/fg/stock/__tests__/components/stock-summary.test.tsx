// @vitest-environment jsdom
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FGStockSummaryPage } from "@/features/inventory/fg/stock/components/stock-summary";
import * as stockHooks from "@/features/inventory/fg/stock/use.stock";
import type { ResponseFGStockSummaryDTO } from "@erp/shared/inventory/fg/stock/stock.schema";

vi.mock("@/features/inventory/fg/stock/use.stock", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/inventory/fg/stock/use.stock")>();
    return {
        ...actual,
        useFGStockSummaryQuery: vi.fn(),
        useFGStockSummaryTableState: vi.fn(),
    };
});
vi.mock("@/components/providers/page-title", () => ({
    usePageTitle: vi.fn(),
}));

describe("FGStockSummaryPage", () => {
    let queryClient: QueryClient;

    beforeEach(() => {
        queryClient = new QueryClient({
            defaultOptions: { queries: { retry: false } },
        });
        vi.clearAllMocks();

        const mockState = {
            queryParams: { page: 1, take: 25, sortBy: "code" as const, sortOrder: "asc" as const },
            search: "",
            setSearch: vi.fn(),
            setPage: vi.fn(),
            setPageSize: vi.fn(),
            onSort: vi.fn(),
            sortBy: "code",
            sortOrder: "asc",
        };
        vi.mocked(stockHooks.useFGStockSummaryTableState).mockReturnValue(
            mockState as unknown as ReturnType<typeof stockHooks.useFGStockSummaryTableState>,
        );
    });

    const renderComponent = () =>
        render(
            <QueryClientProvider client={queryClient}>
                <FGStockSummaryPage />
            </QueryClientProvider>,
        );

    it("renders table with data", async () => {
        const mockData: ResponseFGStockSummaryDTO = {
            code: "FG-01",
            name: "Barang A",
            slug: "fg-01",
            months: [
                { period_month: "2026-06", total_qty: 150, good_qty: 150, reject_qty: 0, physical_qty: 150, available_qty: 150 },
                { period_month: "2026-07", total_qty: 100, good_qty: 100, reject_qty: 0, physical_qty: 100, available_qty: 100 },
            ],
        };

        vi.mocked(stockHooks.useFGStockSummaryQuery).mockReturnValue({
            data: [mockData],
            meta: { total: 1, page: 1, take: 25 } as unknown as ReturnType<typeof stockHooks.useFGStockSummaryQuery>["meta"],
            isLoading: false,
            isFetching: false,
            isError: false,
            refetch: vi.fn() as unknown as ReturnType<typeof stockHooks.useFGStockSummaryQuery>["refetch"],
        });

        renderComponent();
        expect(screen.getByText("Summary Stok FG")).toBeTruthy();
        expect(screen.getByPlaceholderText(/Cari FG code/i)).toBeTruthy();

        await waitFor(() => {
            expect(screen.getByText("FG-01")).toBeTruthy();
            expect(screen.getByText("Barang A")).toBeTruthy();
            expect(screen.getByText("100")).toBeTruthy();
            expect(screen.getByText("150")).toBeTruthy();
        });
    });

    it("renders exactly two month headers from data with months 2026-06, 2026-07 (ascending)", async () => {
        const mockData: ResponseFGStockSummaryDTO = {
            code: "FG-01",
            name: "Barang A",
            slug: "fg-01",
            months: [
                { period_month: "2026-06", total_qty: 150, good_qty: 150, reject_qty: 0, physical_qty: 150, available_qty: 150 },
                { period_month: "2026-07", total_qty: 100, good_qty: 100, reject_qty: 0, physical_qty: 100, available_qty: 100 },
            ],
        };

        vi.mocked(stockHooks.useFGStockSummaryQuery).mockReturnValue({
            data: [mockData],
            meta: { total: 1, page: 1, take: 25 } as unknown as ReturnType<typeof stockHooks.useFGStockSummaryQuery>["meta"],
            isLoading: false,
            isFetching: false,
            isError: false,
            refetch: vi.fn() as unknown as ReturnType<typeof stockHooks.useFGStockSummaryQuery>["refetch"],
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
        const mockRows: ResponseFGStockSummaryDTO[] = [
            {
                code: "FG-01",
                name: "Barang A",
                slug: "fg-01",
                months: [
                    { period_month: "2026-06", total_qty: 150, good_qty: 150, reject_qty: 0, physical_qty: 150, available_qty: 150 },
                    { period_month: "2026-07", total_qty: 100, good_qty: 100, reject_qty: 0, physical_qty: 100, available_qty: 100 },
                ],
            },
            {
                code: "FG-02",
                name: "Barang B",
                slug: "fg-02",
                months: [
                    { period_month: "2026-07", total_qty: 80, good_qty: 80, reject_qty: 0, physical_qty: 80, available_qty: 80 },
                ],
            },
        ];

        vi.mocked(stockHooks.useFGStockSummaryQuery).mockReturnValue({
            data: mockRows,
            meta: { total: 2, page: 1, take: 25 } as unknown as ReturnType<typeof stockHooks.useFGStockSummaryQuery>["meta"],
            isLoading: false,
            isFetching: false,
            isError: false,
            refetch: vi.fn() as unknown as ReturnType<typeof stockHooks.useFGStockSummaryQuery>["refetch"],
        });

        renderComponent();

        await waitFor(() => {
            expect(screen.getByText("FG-01")).toBeTruthy();
            expect(screen.getByText("FG-02")).toBeTruthy();
        });

        const rows = screen.getAllByRole("row");
        const secondRowCells = within(rows[2]).getAllByRole("cell");
        expect(within(secondRowCells[1]).queryByText("Fisik")).toBeNull();
        expect(secondRowCells[1].textContent?.trim()).toBe("");
        expect(within(secondRowCells[2]).getByText("Fisik")).toBeTruthy();
        expect(within(secondRowCells[2]).getByText("80")).toBeTruthy();
    });

    it("renders loading state", () => {
        vi.mocked(stockHooks.useFGStockSummaryQuery).mockReturnValue({
            data: [],
            meta: undefined,
            isLoading: true,
            isFetching: true,
            isError: false,
            refetch: vi.fn() as unknown as ReturnType<typeof stockHooks.useFGStockSummaryQuery>["refetch"],
        });

        const { container } = renderComponent();
        expect(container.querySelector(".animate-pulse")).toBeTruthy();
    });

    it("renders error state and refetches on button click", () => {
        const refetch = vi.fn();
        vi.mocked(stockHooks.useFGStockSummaryQuery).mockReturnValue({
            data: [],
            meta: undefined,
            isLoading: false,
            isFetching: false,
            isError: true,
            refetch: refetch as unknown as ReturnType<typeof stockHooks.useFGStockSummaryQuery>["refetch"],
        });

        renderComponent();
        expect(screen.getByText("Gagal memuat data summary stok. Silakan coba lagi.")).toBeTruthy();
        const retryButton = screen.getByRole("button", { name: "Coba Lagi" });
        expect(retryButton).toBeTruthy();
        fireEvent.click(retryButton);
        expect(refetch).toHaveBeenCalledTimes(1);
    });
});
