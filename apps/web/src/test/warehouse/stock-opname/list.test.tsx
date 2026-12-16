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
    idlePlanOutcome: () => ({ status: "idle", isSaving: false, resending: false, canResend: false, attempt: null, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn(), checkData: vi.fn(), resend: vi.fn(), submit: vi.fn() }),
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
        view: undefined as "my_tasks" | undefined,
        setView: vi.fn(),
        queryParams: { page: 1, take: 25, sortBy: "updated_at" as const, sortOrder: "desc" as const },
    },
    queryResult: {
        data: [] as ResponseStockOpnameListItemDTO[],
        meta: {
            items: [] as ResponseStockOpnameListItemDTO[],
            total: 0,
            page: 1,
            take: 25,
            view_counts: undefined as { my_tasks?: number } | undefined,
        },
        isLoading: false,
        isFetching: false,
        isError: false,
        error: null as Error | null,
        refetch: vi.fn(),
    },
    qcWarehouses: [] as unknown[],
    qcError: false,
    warehouseRefetch: vi.fn(),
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
    useActionCreateStockOpnamePlan: () => hookMocks.idlePlanOutcome(),
    useActionUpdateStockOpnamePlan: () => hookMocks.idlePlanOutcome(),
}));

vi.mock("@/features/warehouse/use.warehouse", () => ({
    useWarehouse: (params?: { stock_role?: string }) => ({
        warehouses: params?.stock_role === "QC_INCOMING"
            ? { items: hookMocks.qcWarehouses, total: hookMocks.qcWarehouses.length, page: 1, take: 100 }
            : { items: hookMocks.warehouses, total: hookMocks.warehouses.length, page: 1, take: 100 },
        isLoading: false,
        isError: params?.stock_role === "QC_INCOMING" && hookMocks.qcError,
        isFetching: false,
        refetch: hookMocks.warehouseRefetch,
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

const START_STEP: NonNullable<ResponseStockOpnameListItemDTO["next_steps"]>[number] = {
    code: "START",
    label: "Mulai hitung",
    peran: "PJ",
    pj_name: "Budi",
    warehouse: { slug: "gfg-sby", name: "Gudang FG SBY" },
    can_act: true,
    reason: null,
};

const MY_TASK_ROW: ResponseStockOpnameListItemDTO = {
    ...ROW,
    slug: "so-202611-00003",
    document_number: "SO-202611-00003",
    status: "WAITING_APPROVAL",
    next_steps: [
        {
            code: "DECIDE",
            label: "Setujui atau kembalikan",
            peran: "Kepala Gudang",
            warehouse: { slug: "gfg-sby", name: "Gudang FG SBY" },
            can_act: true,
            reason: null,
        },
    ],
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
    // The Gudang filter is a cmdk combobox: jsdom lacks these two browser APIs.
    if (typeof globalThis.ResizeObserver === "undefined") {
        globalThis.ResizeObserver = class {
            observe() {}
            unobserve() {}
            disconnect() {}
        };
    }
    if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
    perms.held = new Set(["warehouse:opname:read", "warehouse:opname:write"]);
    hookMocks.listState.search = "";
    hookMocks.listState.hasActiveFilters = false;
    hookMocks.listState.view = undefined;
    hookMocks.listState.setView.mockReset();
    hookMocks.listState.setSearch.mockReset();
    hookMocks.listState.resetFilters.mockReset();
    navigateMock.mockReset();
    hookMocks.queryResult.data = [ROW];
    hookMocks.queryResult.meta = { items: [ROW], total: 1, page: 1, take: 25, view_counts: undefined };
    hookMocks.queryResult.isLoading = false;
    hookMocks.queryResult.isError = false;
    hookMocks.warehouses = [
        { slug: "gfg-sby", name: "Gudang FG SBY", type: ["FINISH_GOODS"], stock_role: "STANDARD", opname_tolerance_pct: 2 },
    ];
    hookMocks.qcWarehouses = [];
    hookMocks.qcError = false;
    hookMocks.warehouseRefetch.mockReset();
});

afterEach(() => {
    cleanup();
});

describe("StockOpnameList filter Gudang at the QC Warehouse (AC63)", () => {
    it("offers Gudang QC next to the STANDARD Warehouses", async () => {
        hookMocks.qcWarehouses = [
            { slug: "gudang-qc", name: "Gudang QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", opname_tolerance_pct: 2 },
        ];
        renderList();
        fireEvent.click(screen.getByRole("combobox", { name: "Gudang" }));
        expect(await screen.findByRole("option", { name: /Gudang FG SBY/ })).toBeTruthy();
        expect(await screen.findByRole("option", { name: /Gudang QC/ })).toBeTruthy();
    });

    it("shows the Warehouse lookup error with a retry when the QC lookup failed (FD10)", () => {
        hookMocks.qcError = true;
        renderList();
        expect(screen.getByText("Daftar gudang gagal dimuat. Gudang QC mungkin tidak tampil. Coba lagi.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(hookMocks.warehouseRefetch).toHaveBeenCalledTimes(1);
    });

    it("shows no lookup error when both lookups succeed", () => {
        renderList();
        expect(screen.queryByText(/Daftar gudang gagal dimuat/)).toBeNull();
    });

    it("offers no Gudang QC when none exists", async () => {
        renderList();
        fireEvent.click(screen.getByRole("combobox", { name: "Gudang" }));
        expect(await screen.findByRole("option", { name: /Gudang FG SBY/ })).toBeTruthy();
        expect(screen.queryByRole("option", { name: /Gudang QC/ })).toBeNull();
    });
});

describe("StockOpnameList", () => {
    it("marks a LEGACY row with the shared pill and its month", () => {
        const legacy = { ...ROW, stock_domain: "LEGACY" as const, stock_period: "2026-11" };
        hookMocks.queryResult.data = [legacy];
        hookMocks.queryResult.meta.items = [legacy];
        renderList();
        const badge = screen.getByText("Stok lama");
        expect(badge.className).toContain("rounded-full");
        expect(screen.getAllByRole("row")[1].querySelector('[data-column-id="stock_period"]')?.textContent).toBe("November 2026");
    });

    it("marks no badge on an ITEM row and shows a dash for its missing period", () => {
        const item = { ...ROW, stock_domain: "ITEM" as const, stock_period: null };
        hookMocks.queryResult.data = [item];
        hookMocks.queryResult.meta.items = [item];
        renderList();
        expect(screen.queryByText("Stok lama")).toBeNull();
        expect(screen.getAllByRole("row")[1].querySelector('[data-column-id="stock_period"]')?.textContent).toBe("–");
    });

    it("renders document number link, status pill, and writes search filter to URL state", () => {
        renderList();
        const link = screen.getByRole("link", { name: "SO-202611-00001" });
        expect(link.getAttribute("href")).toBe("/warehouse/stock-opname/so-202611-00001");
        expect(screen.getByText("Direncanakan")).toBeDefined();

        const searchInput = screen.getByPlaceholderText("Cari nomor");
        fireEvent.change(searchInput, { target: { value: "SO-202611" } });
        expect(hookMocks.listState.setSearch).toHaveBeenCalledWith("SO-202611");
    });

    it("hides Rencanakan Opname button without warehouse:opname:write", () => {
        perms.held = new Set(["warehouse:opname:read"]);
        renderList();
        expect(screen.queryByRole("button", { name: "Rencanakan Opname" })).toBeNull();
    });

    it("shows Rencanakan Opname button with warehouse:opname:write (ui.md, button label)", () => {
        renderList();
        expect(screen.getByRole("button", { name: "Rencanakan Opname" })).toBeDefined();
    });

    it("AC26 shows the tab Perlu Tindakan Saya with its count above the filters and the Langkah Berikutnya column", () => {
        hookMocks.queryResult.data = [MY_TASK_ROW];
        hookMocks.queryResult.meta = { items: [MY_TASK_ROW], total: 1, page: 1, take: 25, view_counts: { my_tasks: 1 } };
        renderList();

        const tabs = screen.getAllByRole("tab");
        expect(tabs.map((tab) => tab.textContent)).toEqual(["Perlu Tindakan Saya (1)", "Semua (1)"]);
        const tablist = screen.getByRole("tablist");
        const searchInput = screen.getByPlaceholderText("Cari nomor");
        expect(tablist.compareDocumentPosition(searchInput) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "Langkah Berikutnya" })).toBeDefined();
        expect(screen.getByText("Setujui atau kembalikan")).toBeDefined();
    });

    it("AC26 the tab Perlu Tindakan Saya sets view=my_tasks and Semua removes it", () => {
        hookMocks.listState.view = "my_tasks";
        renderList();
        expect(screen.getByRole("tab", { name: /Perlu Tindakan Saya/ }).getAttribute("aria-selected")).toBe("true");
        expect(screen.getByRole("tab", { name: "Semua" }).getAttribute("aria-selected")).toBe("false");

        fireEvent.click(screen.getByRole("tab", { name: "Semua" }));
        expect(hookMocks.listState.setView).toHaveBeenLastCalledWith(undefined);

        fireEvent.click(screen.getByRole("tab", { name: /Perlu Tindakan Saya/ }));
        expect(hookMocks.listState.setView).toHaveBeenLastCalledWith("my_tasks");
    });

    it("N7 a URL without view selects Semua and the list never navigates by itself", () => {
        hookMocks.queryResult.meta = { items: [ROW], total: 1, page: 1, take: 25, view_counts: { my_tasks: 1 } };
        renderList();
        expect(screen.getByRole("tab", { name: "Semua (1)" }).getAttribute("aria-selected")).toBe("true");
        expect(navigateMock).not.toHaveBeenCalled();
    });

    it("AC27 a PLANNED opname with the S1 step renders Mulai hitung in the Langkah Berikutnya column", () => {
        const planned: ResponseStockOpnameListItemDTO = { ...ROW, next_steps: [START_STEP] };
        hookMocks.queryResult.data = [planned];
        hookMocks.queryResult.meta = { items: [planned], total: 1, page: 1, take: 25, view_counts: undefined };
        renderList();
        expect(screen.getByText("Mulai hitung")).toBeDefined();
    });

    it("AC27 an empty my_tasks page renders its own empty text, not the no-opname text", () => {
        hookMocks.listState.view = "my_tasks";
        hookMocks.queryResult.data = [];
        hookMocks.queryResult.meta = { items: [], total: 0, page: 1, take: 25, view_counts: undefined };
        renderList();
        expect(screen.getByText("Tidak ada stock opname yang menunggu tindakan Anda.")).toBeDefined();
        expect(screen.queryByText("Belum ada stock opname. Rencanakan opname pertama.")).toBeNull();
    });

    it("shows distinct empty states for no opname yet vs filtered empty (DS-G06)", () => {
        hookMocks.queryResult.data = [];
        hookMocks.queryResult.meta = { items: [], total: 0, page: 1, take: 25, view_counts: undefined };
        const { unmount } = renderList();
        expect(screen.getByText("Belum ada stock opname. Rencanakan opname pertama.")).toBeDefined();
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
        hookMocks.queryResult.meta = { items: [ROW, countedRow], total: 2, page: 1, take: 25, view_counts: undefined };

        renderList();

        expect(screen.getByRole("columnheader", { name: "Akurasi" })).toBeDefined();
        expect(screen.queryByRole("columnheader", { name: "Toleransi" })).toBeNull();

        const rows = screen.getAllByRole("row");
        expect(rows.length).toBeGreaterThanOrEqual(3);
        // The column Langkah Berikutnya also shows "–", so the check reads the Akurasi cell only.
        expect(rows[1].querySelector('[data-column-id="accuracy_pct"]')?.textContent).toBe("–");
        expect(within(rows[2]).getByText("66,67 %")).toBeDefined();
    });
});
