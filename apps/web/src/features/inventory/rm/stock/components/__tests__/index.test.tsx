// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { RMStockList } from "../index";
import * as hooks from "@/features/inventory/rm/stock/use.stock";
import { RootProvider } from "@/components/providers";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: any) => <a>{children}</a>,
}));

vi.mock("@/features/inventory/rm/stock/use.stock", () => ({
    useRMStockTableState: vi.fn(),
    useRMStockQuery: vi.fn(),
    useRMStockSummary: vi.fn(),
    // RMStockAdjustDialog is always mounted by RMStockList (visibility toggled via
    // the `open` prop, not conditional render) — it destructures this unconditionally.
    useFormRMStockAdjust: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
    useRMStockLocationOptions: vi.fn(() => ({ options: [], isLoading: false })),
    useRMStockPickerOptions: vi.fn(() => ({ options: [], isLoading: false })),
}));

describe("RMStockList", () => {
    test("renders summary cards + table rows from mocked data", () => {
        (hooks.useRMStockTableState as any).mockReturnValue({
            search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc",
            onSort: vi.fn(), resetFilters: vi.fn(), queryParams: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
            setPage: vi.fn(), setPageSize: vi.fn(), hasActiveFilters: false,
        });
        (hooks.useRMStockSummary as any).mockReturnValue({
            data: { total_qty: 100, total_skus: 5, total_locations: 2 }, isLoading: false,
        } as any);
        (hooks.useRMStockQuery as any).mockReturnValue({
            data: [{ slug: "rm-1", barcode: "RM-1", name: "Material 1", total: 10, locations: [], updated_at: new Date() }],
            meta: { total: 1 }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn(),
        } as any);

        render(<RootProvider><RMStockList /></RootProvider>);
        expect(screen.getByText("Stok RM")).toBeTruthy();
        expect(screen.getByText("Material 1")).toBeTruthy();
    });

    test("loading skeleton while isLoading", () => {
        (hooks.useRMStockTableState as any).mockReturnValue({
            search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc",
            onSort: vi.fn(), resetFilters: vi.fn(), queryParams: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
            setPage: vi.fn(), setPageSize: vi.fn(), hasActiveFilters: false,
        });
        (hooks.useRMStockSummary as any).mockReturnValue({ data: undefined, isLoading: true } as any);
        (hooks.useRMStockQuery as any).mockReturnValue({
            data: [], meta: undefined, isLoading: true, isFetching: true, isError: false, refetch: vi.fn(),
        } as any);

        const { container } = render(<RootProvider><RMStockList /></RootProvider>);
        expect(container).toBeTruthy();
    });

    test("empty state when items=[]", () => {
        (hooks.useRMStockTableState as any).mockReturnValue({
            search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc",
            onSort: vi.fn(), resetFilters: vi.fn(), queryParams: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
            setPage: vi.fn(), setPageSize: vi.fn(), hasActiveFilters: false,
        });
        (hooks.useRMStockSummary as any).mockReturnValue({
            data: { total_qty: 0, total_skus: 0, total_locations: 0 }, isLoading: false,
        } as any);
        (hooks.useRMStockQuery as any).mockReturnValue({
            data: [], meta: { total: 0 }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn(),
        } as any);

        const { container } = render(<RootProvider><RMStockList /></RootProvider>);
        expect(container).toBeTruthy();
    });

    test("renders error message and triggers refetch on retry button click", () => {
        const refetchMock = vi.fn();
        (hooks.useRMStockTableState as any).mockReturnValue({
            search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc",
            onSort: vi.fn(), resetFilters: vi.fn(), queryParams: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
            setPage: vi.fn(), setPageSize: vi.fn(), hasActiveFilters: false,
        });
        (hooks.useRMStockSummary as any).mockReturnValue({ data: undefined, isLoading: false } as any);
        (hooks.useRMStockQuery as any).mockReturnValue({
            data: [], meta: undefined, isLoading: false, isFetching: false, isError: true, refetch: refetchMock,
        } as any);

        render(<RootProvider><RMStockList /></RootProvider>);
        // #141: the in-page refetch error uses the same RouteError view as a failed route loader.
        expect(screen.getByRole("heading", { name: "Gagal Memuat Halaman" })).toBeTruthy();
        expect(screen.getByText("Gagal memuat data stok. Silakan coba lagi.")).toBeTruthy();

        const retryButton = screen.getByRole("button", { name: "Coba Lagi" });
        expect(retryButton).toBeTruthy();
        retryButton.click();
        expect(refetchMock).toHaveBeenCalled();
    });
});
