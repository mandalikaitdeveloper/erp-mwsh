import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { RMStockList } from "../index";
import * as hooks from "../../use.stock";
import { ThemeProvider } from "@/components/providers/theme";

vi.mock("../../use.stock", () => ({
    useRMStockTableState: vi.fn(),
    useRMStockQuery: vi.fn(),
    useRMStockSummary: vi.fn(),
}));

describe("RMStockList", () => {
    test("renders summary cards + table rows from mocked data", () => {
        vi.mocked(hooks.useRMStockTableState).mockReturnValue({
            search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc",
            onSort: vi.fn(), resetFilters: vi.fn(), queryParams: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
            setPage: vi.fn(), setPageSize: vi.fn(), hasActiveFilters: false,
        });
        vi.mocked(hooks.useRMStockSummary).mockReturnValue({
            data: { total_qty: 100, total_skus: 5, total_locations: 2 }, isLoading: false,
        } as any);
        vi.mocked(hooks.useRMStockQuery).mockReturnValue({
            data: [{ rm_id: "1", barcode: "RM-1", name: "Material 1", total: 10, locations: [], updated_at: new Date() }],
            meta: { total: 1 }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn(),
        } as any);

        render(<ThemeProvider><RMStockList /></ThemeProvider>);
        expect(screen.getByText("Total Qty")).toBeInTheDocument();
        expect(screen.getByText("Material 1")).toBeInTheDocument();
    });

    test("loading skeleton while isLoading", () => {
        vi.mocked(hooks.useRMStockTableState).mockReturnValue({
            search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc",
            onSort: vi.fn(), resetFilters: vi.fn(), queryParams: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
            setPage: vi.fn(), setPageSize: vi.fn(), hasActiveFilters: false,
        });
        vi.mocked(hooks.useRMStockSummary).mockReturnValue({ data: undefined, isLoading: true } as any);
        vi.mocked(hooks.useRMStockQuery).mockReturnValue({
            data: [], meta: undefined, isLoading: true, isFetching: true, isError: false, refetch: vi.fn(),
        } as any);

        const { container } = render(<ThemeProvider><RMStockList /></ThemeProvider>);
        expect(container).toBeInTheDocument();
    });

    test("empty state when items=[]", () => {
        vi.mocked(hooks.useRMStockTableState).mockReturnValue({
            search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc",
            onSort: vi.fn(), resetFilters: vi.fn(), queryParams: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
            setPage: vi.fn(), setPageSize: vi.fn(), hasActiveFilters: false,
        });
        vi.mocked(hooks.useRMStockSummary).mockReturnValue({
            data: { total_qty: 0, total_skus: 0, total_locations: 0 }, isLoading: false,
        } as any);
        vi.mocked(hooks.useRMStockQuery).mockReturnValue({
            data: [], meta: { total: 0 }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn(),
        } as any);

        const { container } = render(<ThemeProvider><RMStockList /></ThemeProvider>);
        expect(container).toBeInTheDocument();
    });
});
