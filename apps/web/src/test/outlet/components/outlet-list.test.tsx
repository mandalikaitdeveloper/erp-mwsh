// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { OutletList } from "@/features/outlet/components/index";

const access = vi.hoisted(() => ({ perms: [] as string[] }));

vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        perms: access.perms,
        isSuperAdmin: false,
        has: (key: string) => access.perms.includes(key),
        hasAny: (keys: string[]) => keys.some((key) => access.perms.includes(key)),
        hasAll: (keys: string[]) => keys.every((key) => access.perms.includes(key)),
        hasScoped: (base: string) => access.perms.some((key) => key.startsWith(`${base}:`)),
    }),
}));
vi.mock("@/features/outlet/use.outlet", () => ({
    useOutletQuery: () => ({ data: [], meta: { total: 0 }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() }),
    useOutletTableState: () => ({
        queryParams: { page: 1, take: 25 },
        search: "",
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

function renderList() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    return render(<OutletList />, { wrapper });
}

describe("F4: Tambah Outlet needs outlet:create and a Warehouse read key", () => {
    beforeEach(() => {
        access.perms = [];
    });

    test("is hidden with outlet:create alone (the Gudang Pemasok Utama options need warehouse read)", () => {
        access.perms = ["outlet:create"];
        renderList();

        expect(screen.queryByRole("button", { name: /Tambah Outlet/ })).toBeNull();
    });

    test("is shown with outlet:create and warehouse:read", () => {
        access.perms = ["outlet:create", "warehouse:read"];
        renderList();

        expect(screen.getByRole("button", { name: /Tambah Outlet/ })).toBeDefined();
    });

    test("is shown with outlet:create and one warehouse:read:<slug> key", () => {
        access.perms = ["outlet:create", "warehouse:read:gfg-sby"];
        renderList();

        expect(screen.getByRole("button", { name: /Tambah Outlet/ })).toBeDefined();
    });

    test("is hidden with warehouse:read but without outlet:create", () => {
        access.perms = ["warehouse:read"];
        renderList();

        expect(screen.queryByRole("button", { name: /Tambah Outlet/ })).toBeNull();
    });
});
