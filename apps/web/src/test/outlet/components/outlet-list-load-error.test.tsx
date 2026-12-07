// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const hooks = vi.hoisted(() => ({
    refetch: vi.fn(),
    query: { data: [] as unknown[], meta: { total: 0 }, isLoading: false, isFetching: false, isError: true },
}));

vi.mock("@tanstack/react-router", () => ({
    useRouter: () => ({ invalidate: vi.fn(() => Promise.resolve()) }),
    Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        perms: [],
        isSuperAdmin: false,
        has: () => false,
        hasAny: () => false,
        hasAll: () => false,
        hasScoped: () => false,
    }),
}));
vi.mock("@/features/outlet/use.outlet", () => ({
    useOutletQuery: () => ({ ...hooks.query, refetch: hooks.refetch }),
    useOutletTableState: () => ({
        queryParams: { page: 1, take: 25 },
        search: "alpha",
        setSearch: vi.fn(),
        typeFilter: undefined,
        setTypeFilter: vi.fn(),
        resetFilters: vi.fn(),
        sortBy: undefined,
        sortOrder: undefined,
        onSort: vi.fn(),
        isTrashMode: false,
        toggleTrashMode: vi.fn(),
        setPage: vi.fn(),
        setPageSize: vi.fn(),
    }),
    useOutletActions: () => ({
        remove: { mutate: vi.fn() },
        restore: { mutate: vi.fn() },
        clean: { mutate: vi.fn(), isPending: false },
    }),
}));
vi.mock("@/features/outlet/components/outlet-form-dialog", () => ({ OutletFormDialog: () => null }));

import { OutletList } from "@/features/outlet/components/index";

function renderList() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    return render(<OutletList />, { wrapper });
}

describe("Toko / Outlet list load error (BR3, D3 row 22)", () => {
    beforeEach(() => {
        hooks.query = { data: [], meta: { total: 0 }, isLoading: false, isFetching: false, isError: true };
    });
    afterEach(() => {
        cleanup();
        vi.clearAllMocks();
    });

    test("shows the outlet text and Coba Lagi in the table area, and no skeleton or table", () => {
        renderList();

        expect(screen.getByText("Gagal memuat data outlet. Silakan coba lagi.")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Coba Lagi" })).toBeTruthy();
        expect(document.querySelector("[data-slot='skeleton']")).toBeNull();
        expect(screen.queryByRole("table")).toBeNull();
    });

    test("Coba Lagi calls refetch of the outlet query", () => {
        renderList();

        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));

        expect(hooks.refetch).toHaveBeenCalledTimes(1);
    });

    test("keeps the page title and the search field with its text on screen", () => {
        renderList();

        expect(screen.getByRole("heading", { name: "Toko / Outlet" })).toBeTruthy();
        const search = screen.getByPlaceholderText("Cari nama atau kode outlet...");
        expect(search).toBeInstanceOf(HTMLInputElement);
        expect((search as HTMLInputElement).value).toBe("alpha");
    });

    test("the error comes before the loading branch: a failed refetch does not hide it behind the skeleton", () => {
        hooks.query = { ...hooks.query, isLoading: true, isFetching: true };

        renderList();

        expect(screen.getByText("Gagal memuat data outlet. Silakan coba lagi.")).toBeTruthy();
    });

    test("without an error and while loading, the table area shows the skeleton and no error text", () => {
        hooks.query = { ...hooks.query, isError: false, isLoading: true, isFetching: true };

        renderList();

        expect(screen.queryByText("Gagal memuat data outlet. Silakan coba lagi.")).toBeNull();
        expect(document.querySelector("[data-slot='skeleton']")).not.toBeNull();
        expect(screen.getByRole("heading", { name: "Toko / Outlet" })).toBeTruthy();
    });
});
