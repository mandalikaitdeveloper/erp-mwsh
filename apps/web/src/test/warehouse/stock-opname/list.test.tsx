/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import type { ResponseStockOpnameListItemDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";

const navigateMock = vi.fn();
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => navigateMock,
        Link: ({ to, params, children, ...props }: { to: string; params?: Record<string, string>; children: ReactNode }) => {
            const href = params?.slug ? to.replace("$slug", params.slug) : to;
            return (
                <a href={href} {...props}>
                    {children}
                </a>
            );
        },
    };
});

const perms = vi.hoisted(() => ({ held: new Set<string>(["warehouse:opname:read", "warehouse:opname:write"]) }));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => perms.held.has(key);
    return {
        usePermissions: () => ({
            has,
            hasAny: (keys: string[]) => keys.some(has),
            hasAll: (keys: string[]) => keys.every(has),
            isSuperAdmin: false,
        }),
    };
});

vi.mock("@/components/providers/page-title", () => ({
    usePageTitle: vi.fn(),
}));

const hookMocks = vi.hoisted(() => ({
    listState: {
        search: "",
        setSearch: vi.fn(),
        warehouse: undefined as string | undefined,
        setWarehouse: vi.fn(),
        status: undefined as string | undefined,
        setStatus: vi.fn(),
        stockPeriod: undefined as string | undefined,
        setStockPeriod: vi.fn(),
        sortBy: "updated_at",
        sortOrder: "desc" as "asc" | "desc",
        onSort: vi.fn(),
        setPage: vi.fn(),
        setPageSize: vi.fn(),
        resetFilters: vi.fn(),
        hasActiveFilters: false,
        queryParams: { page: 1, take: 25, sortBy: "updated_at" as const, sortOrder: "desc" as const },
    },
    queryResult: {
        data: [] as ResponseStockOpnameListItemDTO[],
        meta: { items: [] as ResponseStockOpnameListItemDTO[], total: 0, page: 1, take: 25 },
        isLoading: false,
        isFetching: false,
        isError: false,
        error: null as Error | null,
        refetch: vi.fn(),
    },
    warehouses: [
        {
            slug: "gfg-sby",
            name: "Gudang FG SBY",
            type: ["FINISH_GOODS"],
            stock_role: "STANDARD",
            opname_tolerance_pct: 2,
        },
    ],
}));

vi.mock("@/features/warehouse/stock-opname/use.stock-opname", () => ({
    useStockOpnameTableState: () => hookMocks.listState,
    useStockOpnameQuery: () => hookMocks.queryResult,
    useStockOpnamePjOptions: () => ({ data: [], isLoading: false }),
    useFormStockOpname: () => ({
        create: { mutateAsync: vi.fn(), isPending: false },
        update: { mutateAsync: vi.fn(), isPending: false },
        idempotencyKey: "11111111-1111-4111-8111-111111111111",
        resetIdempotencyKey: vi.fn(),
    }),
}));

vi.mock("@/features/warehouse/use.warehouse", () => ({
    useWarehouse: () => ({
        warehouses: { items: hookMocks.warehouses, total: hookMocks.warehouses.length, page: 1, take: 100 },
        isLoading: false,
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
    }),
}));

import { StockOpnameList } from "@/features/warehouse/stock-opname/components/list";

const ROW: ResponseStockOpnameListItemDTO = {
    slug: "so-202611-00001",
    document_number: "SO-202611-00001",
    status: "PLANNED",
    warehouse: { slug: "gfg-sby", name: "Gudang FG SBY", type: ["FINISH_GOODS"] },
    scheduled_on: "2026-11-28",
    stock_period: "2026-11",
    count_month: null,
    count_round: 1,
    tolerance_pct: 2,
    accuracy_pct: null,
    pj: { id: "acc-1", name: "Budi" },
    created_by: "admin@erp.local",
    started_at: null,
    finished_at: null,
    posted_at: null,
    cancelled_at: null,
    cancel_reason: null,
    updated_at: new Date("2026-11-22T10:00:00Z"),
};

function renderList() {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <JotaiProvider store={store}>
            <QueryClientProvider client={qc}>
                <StockOpnameList />
            </QueryClientProvider>
        </JotaiProvider>,
    );
}

beforeEach(() => {
    perms.held = new Set(["warehouse:opname:read", "warehouse:opname:write"]);
    hookMocks.listState.search = "";
    hookMocks.listState.hasActiveFilters = false;
    hookMocks.listState.setSearch.mockReset();
    hookMocks.listState.resetFilters.mockReset();
    hookMocks.queryResult.data = [ROW];
    hookMocks.queryResult.meta = { items: [ROW], total: 1, page: 1, take: 25 };
    hookMocks.queryResult.isLoading = false;
    hookMocks.queryResult.isError = false;
    hookMocks.warehouses = [
        { slug: "gfg-sby", name: "Gudang FG SBY", type: ["FINISH_GOODS"], stock_role: "STANDARD", opname_tolerance_pct: 2 },
    ];
});

afterEach(() => {
    cleanup();
});

describe("StockOpnameList", () => {
    it("renders document number link, status pill, and writes search filter to URL state", () => {
        renderList();
        const link = screen.getByRole("link", { name: "SO-202611-00001" });
        expect(link.getAttribute("href")).toBe("/warehouse/stock-opname/so-202611-00001");
        expect(screen.getByText("Direncanakan")).toBeDefined();

        const searchInput = screen.getByPlaceholderText("Cari nomor");
        fireEvent.change(searchInput, { target: { value: "SO-202611" } });
        expect(hookMocks.listState.setSearch).toHaveBeenCalledWith("SO-202611");
    });

    it("hides + Buat plan button without warehouse:opname:write", () => {
        perms.held = new Set(["warehouse:opname:read"]);
        renderList();
        expect(screen.queryByRole("button", { name: /buat plan/i })).toBeNull();
    });

    it("shows + Buat plan button with warehouse:opname:write", () => {
        renderList();
        expect(screen.getByRole("button", { name: /buat plan/i })).toBeDefined();
    });

    it("shows distinct empty states for no opname yet vs filtered empty (DS-G06)", () => {
        hookMocks.queryResult.data = [];
        hookMocks.queryResult.meta = { items: [], total: 0, page: 1, take: 25 };
        const { unmount } = renderList();
        expect(screen.getByText("Belum ada stock opname. Buat plan pertama.")).toBeDefined();
        unmount();

        hookMocks.listState.hasActiveFilters = true;
        renderList();
        expect(screen.getByText(/tidak ada stock opname yang cocok/i)).toBeDefined();
    });

    it("renders destructive Alert on list error and calls refetch on Coba lagi (FQ02)", () => {
        hookMocks.queryResult.isError = true;
        hookMocks.queryResult.refetch.mockReset();

        renderList();
        expect(screen.getByRole("alert")).toBeDefined();
        expect(screen.getByText("Gagal memuat daftar stock opname")).toBeDefined();

        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(hookMocks.queryResult.refetch).toHaveBeenCalledTimes(1);
    });

    it("shows Akurasi from accuracy_pct (en dash when null, formatted percent otherwise) and no Toleransi header", () => {
        const countedRow: ResponseStockOpnameListItemDTO = {
            ...ROW,
            slug: "so-202611-00002",
            document_number: "SO-202611-00002",
            status: "COUNTED",
            accuracy_pct: 66.67,
        };
        hookMocks.queryResult.data = [ROW, countedRow];
        hookMocks.queryResult.meta = { items: [ROW, countedRow], total: 2, page: 1, take: 25 };

        renderList();

        expect(screen.getByRole("columnheader", { name: "Akurasi" })).toBeDefined();
        expect(screen.queryByRole("columnheader", { name: "Toleransi" })).toBeNull();

        const rows = screen.getAllByRole("row");
        expect(rows.length).toBeGreaterThanOrEqual(3);
        expect(within(rows[1]).getByText("–")).toBeDefined();
        expect(within(rows[2]).getByText("66,67 %")).toBeDefined();
    });
});
