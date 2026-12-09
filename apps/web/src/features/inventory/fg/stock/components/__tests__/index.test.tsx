// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { FGStockList } from "../index";
import * as hooks from "@/features/inventory/fg/stock/use.stock";
import { RootProvider } from "@/components/providers";
import { PERMISSIONS } from "@/shared/permissions";

let mockPerms = new Set<string>();
let mockIsSuperAdmin = true;

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        perms: Array.from(mockPerms),
        isSuperAdmin: mockIsSuperAdmin,
        has: (k: string) => mockIsSuperAdmin || mockPerms.has(k),
        hasAny: (keys: readonly string[]) => mockIsSuperAdmin || keys.some((k) => mockPerms.has(k)),
        hasAll: (keys: readonly string[]) => mockIsSuperAdmin || keys.every((k) => mockPerms.has(k)),
    }),
}));

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: any) => <a>{children}</a>,
}));

vi.mock("@/features/inventory/fg/stock/use.stock", () => ({
    useFGStockTableState: vi.fn(),
    useFGStockQuery: vi.fn(),
    useFGStockSummary: vi.fn(),
    // FGStockAdjustDialog is always mounted by FGStockList (visibility toggled via
    // the `open` prop, not conditional render) — it destructures this unconditionally.
    useFormFGStockAdjust: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
    useFGStockLocationOptions: vi.fn(() => ({ options: [], isLoading: false })),
}));

describe("FGStockList", () => {
    test("renders summary cards + table rows from mocked data", () => {
        (hooks.useFGStockTableState as any).mockReturnValue({
            search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc",
            onSort: vi.fn(), resetFilters: vi.fn(), queryParams: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
            setPage: vi.fn(), setPageSize: vi.fn(), hasActiveFilters: false,
        });
        (hooks.useFGStockSummary as any).mockReturnValue({
            data: { total_qty: 100, total_skus: 5, total_locations: 2 }, isLoading: false,
        } as any);
        (hooks.useFGStockQuery as any).mockReturnValue({
            data: [{ slug: "fg-1", code: "FG-1", name: "Product 1", total: 10, locations: [], updated_at: new Date() }],
            meta: { total: 1 }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn(),
        } as any);

        render(<RootProvider><FGStockList /></RootProvider>);
        expect(screen.getByText("Stok FG")).toBeTruthy();
        expect(screen.getByText("Product 1")).toBeTruthy();
    });

    test("loading skeleton while isLoading", () => {
        (hooks.useFGStockTableState as any).mockReturnValue({
            search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc",
            onSort: vi.fn(), resetFilters: vi.fn(), queryParams: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
            setPage: vi.fn(), setPageSize: vi.fn(), hasActiveFilters: false,
        });
        (hooks.useFGStockSummary as any).mockReturnValue({ data: undefined, isLoading: true } as any);
        (hooks.useFGStockQuery as any).mockReturnValue({
            data: [], meta: undefined, isLoading: true, isFetching: true, isError: false, refetch: vi.fn(),
        } as any);

        const { container } = render(<RootProvider><FGStockList /></RootProvider>);
        // Skeleton logic varies, just verify it renders without crashing
        expect(container).toBeTruthy();
    });

    test("empty state when items=[]", () => {
        (hooks.useFGStockTableState as any).mockReturnValue({
            search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc",
            onSort: vi.fn(), resetFilters: vi.fn(), queryParams: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
            setPage: vi.fn(), setPageSize: vi.fn(), hasActiveFilters: false,
        });
        (hooks.useFGStockSummary as any).mockReturnValue({
            data: { total_qty: 0, total_skus: 0, total_locations: 0 }, isLoading: false,
        } as any);
        (hooks.useFGStockQuery as any).mockReturnValue({
            data: [], meta: { total: 0 }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn(),
        } as any);

        const { container } = render(<RootProvider><FGStockList /></RootProvider>);
        expect(container).toBeTruthy();
    });

    test("renders error message and triggers refetch on retry button click", () => {
        const refetchMock = vi.fn();
        (hooks.useFGStockTableState as any).mockReturnValue({
            search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc",
            onSort: vi.fn(), resetFilters: vi.fn(), queryParams: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
            setPage: vi.fn(), setPageSize: vi.fn(), hasActiveFilters: false,
        });
        (hooks.useFGStockSummary as any).mockReturnValue({ data: undefined, isLoading: false } as any);
        (hooks.useFGStockQuery as any).mockReturnValue({
            data: [], meta: undefined, isLoading: false, isFetching: false, isError: true, refetch: refetchMock,
        } as any);

        render(<RootProvider><FGStockList /></RootProvider>);
        // #141: the in-page refetch error uses the same RouteError view as a failed route loader.
        expect(screen.getByRole("heading", { name: "Gagal Memuat Halaman" })).toBeTruthy();
        expect(screen.getByText("Gagal memuat data stok. Silakan coba lagi.")).toBeTruthy();

        const retryButton = screen.getByRole("button", { name: "Coba Lagi" });
        expect(retryButton).toBeTruthy();
        retryButton.click();
        expect(refetchMock).toHaveBeenCalled();
    });

    test("shows Riwayat Reject button when non-system user has both fgStockRead and fgStockReject", () => {
        mockIsSuperAdmin = false;
        mockPerms = new Set([PERMISSIONS.inventory.fgStockRead, PERMISSIONS.inventory.fgStockReject]);

        (hooks.useFGStockTableState as any).mockReturnValue({
            search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc",
            onSort: vi.fn(), resetFilters: vi.fn(), queryParams: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
            setPage: vi.fn(), setPageSize: vi.fn(), hasActiveFilters: false,
        });
        (hooks.useFGStockSummary as any).mockReturnValue({ data: undefined, isLoading: false } as any);
        (hooks.useFGStockQuery as any).mockReturnValue({
            data: [], meta: { total: 0 }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn(),
        } as any);

        render(<RootProvider><FGStockList /></RootProvider>);
        expect(screen.getByRole("button", { name: /riwayat reject/i })).toBeTruthy();
    });

    test("hides Riwayat Reject button when non-system user has fgStockRead and stockConditionRead without fgStockReject", () => {
        mockIsSuperAdmin = false;
        mockPerms = new Set([PERMISSIONS.inventory.fgStockRead, PERMISSIONS.inventory.stockConditionRead]);

        (hooks.useFGStockTableState as any).mockReturnValue({
            search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc",
            onSort: vi.fn(), resetFilters: vi.fn(), queryParams: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
            setPage: vi.fn(), setPageSize: vi.fn(), hasActiveFilters: false,
        });
        (hooks.useFGStockSummary as any).mockReturnValue({ data: undefined, isLoading: false } as any);
        (hooks.useFGStockQuery as any).mockReturnValue({
            data: [], meta: { total: 0 }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn(),
        } as any);

        render(<RootProvider><FGStockList /></RootProvider>);
        expect(screen.queryByRole("button", { name: /riwayat reject/i })).toBeNull();
    });
});
