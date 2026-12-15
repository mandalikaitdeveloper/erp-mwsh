/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";

const navigateMock = vi.fn();
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => navigateMock,
        Link: ({ to, params, children }: { to: string; params?: Record<string, string>; children: ReactNode }) => (
            <a href={params?.slug ? `${to}/${params.slug}` : to}>{children}</a>
        ),
    };
});

// Layer below the feature hooks: the hooks run for real, so the request params are the ones the UI sends.
const stockOpnameService = vi.hoisted(() => ({
    list: vi.fn(),
    detail: vi.fn(),
    pjOptions: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
}));
vi.mock("@/features/warehouse/stock-opname/stock-opname.service", () => stockOpnameService);

vi.mock("@/features/warehouse/warehouse.service", () => ({
    list: vi.fn().mockResolvedValue({
        items: [
            { slug: "gfg-sby", name: "Gudang FG SBY", type: ["FINISH_GOODS"], stock_role: "STANDARD", opname_tolerance_pct: 2 },
        ],
        total: 1,
        page: 1,
        take: 100,
    }),
}));

// `held` null = every key; a Set = exactly those keys.
const perms = vi.hoisted(() => ({ held: null as Set<string> | null }));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => perms.held === null || perms.held.has(key);
    return {
        usePermissions: () => ({
            has,
            hasAny: (keys: string[]) => keys.some(has),
            hasAll: (keys: string[]) => keys.every(has),
        }),
    };
});

import { PERMISSIONS } from "@/shared/permissions";
import { WarehouseOpnameSection } from "@/features/warehouse/stock-opname/components/warehouse-opname-section";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

const WAREHOUSE: ResponseWarehouseDTO = {
    slug: "gfg-sby",
    name: "Gudang FG SBY",
    type: ["FINISH_GOODS"],
    stock_role: "STANDARD",
    opname_tolerance_pct: 2,
    address: "Jl. Industri No. 1",
    latitude: -7.2575,
    longitude: 112.7521,
    updated_by: "admin@erp.local",
    created_at: new Date("2026-01-01"),
    updated_at: new Date("2026-01-02"),
    deleted_at: null,
    main_kind: null,
    outlets: [],
};

// A row as the list sends it; `next_steps` is the list form (only the steps the actor can take).
function listRow(overrides: Record<string, unknown> = {}) {
    return {
        slug: "so-202611-00001",
        document_number: "SO-202611-00001",
        status: "WAITING_APPROVAL",
        warehouse: { slug: "gfg-sby", name: "Gudang FG SBY", type: ["FINISH_GOODS"] },
        scheduled_on: "2026-11-28",
        stock_period: "2026-11",
        count_month: null,
        count_round: 1,
        tolerance_pct: 2,
        pj: { id: "acc-1", name: "Budi Santoso" },
        created_by: "admin@erp.local",
        started_at: null,
        finished_at: null,
        posted_at: null,
        cancelled_at: null,
        cancel_reason: null,
        updated_at: new Date("2026-11-28T10:00:00Z"),
        accuracy_pct: null,
        ...overrides,
    };
}

const ACTIVE_ROW = listRow();
const HISTORY_ROW = listRow({
    slug: "so-202610-00003",
    document_number: "SO-202610-00003",
    status: "POSTED",
    scheduled_on: "2026-10-12",
    stock_period: "2026-10",
    posted_at: new Date("2026-10-13T08:00:00Z"),
});

// The detail carries every open step (N3); the Kepala Gudang approval is open here.
const ACTIVE_DETAIL = {
    ...ACTIVE_ROW,
    summary: { item_count: 0, counted_count: 0, outside_count: null, accuracy_pct: null },
    decisions: [],
    next_steps: [
        {
            code: "DECIDE",
            label: "Approval",
            peran: "Kepala Gudang",
            warehouse: { slug: "gfg-sby", name: "Gudang FG SBY" },
            can_act: false,
            reason: "NO_PERMISSION",
        },
    ],
};

function listResponse(items: unknown[]) {
    return { items, total: items.length, page: 1, take: 10, query: {}, view_counts: { my_tasks: 0 } };
}

// A history page with more rows than one page (TAKE 10), so the pager shows.
function pagedListResponse(page: number, total: number, items: unknown[]) {
    return { items, total, page, take: 10, query: {}, view_counts: { my_tasks: 0 } };
}

const opnamePageChange = vi.fn();

function renderSection(opnamePage = 1) {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <JotaiProvider store={store}>
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        </JotaiProvider>
    );
    return render(
        <Wrapper>
            <WarehouseOpnameSection warehouse={WAREHOUSE} opnamePage={opnamePage} onOpnamePageChange={opnamePageChange} />
        </Wrapper>,
    );
}

function activeSectionOf() {
    const activeHeading = screen.getByRole("heading", { name: "Opname aktif" });
    const activeSection = activeHeading.closest("section");
    if (!activeSection) throw new Error("section Opname aktif missing");
    return activeSection;
}

beforeEach(() => {
    if (typeof globalThis.ResizeObserver === "undefined") {
        globalThis.ResizeObserver = class {
            observe() {}
            unobserve() {}
            disconnect() {}
        };
    }
    if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
        Element.prototype.scrollIntoView = () => {};
    }
    perms.held = new Set([PERMISSIONS.warehouse.opnameRead]);
    stockOpnameService.list.mockReset().mockImplementation(async (params: { view?: string }) =>
        params.view === "active" ? listResponse([ACTIVE_ROW]) : listResponse([ACTIVE_ROW, HISTORY_ROW]),
    );
    stockOpnameService.detail.mockReset().mockResolvedValue(ACTIVE_DETAIL);
    stockOpnameService.pjOptions.mockReset().mockResolvedValue([]);
    navigateMock.mockReset();
    opnamePageChange.mockReset();
});

afterEach(() => {
    cleanup();
});

describe("WarehouseOpnameSection at the QC Warehouse (AC63, N8)", () => {
    const QC_WAREHOUSE: ResponseWarehouseDTO = { ...WAREHOUSE, slug: "gudang-qc", name: "Gudang QC", stock_role: "QC_INCOMING" };

    function renderQc(warehouse: ResponseWarehouseDTO) {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        return render(
            <JotaiProvider store={createStore()}>
                <QueryClientProvider client={qc}>
                    <WarehouseOpnameSection warehouse={warehouse} opnamePage={1} onOpnamePageChange={opnamePageChange} />
                </QueryClientProvider>
            </JotaiProvider>,
        );
    }

    it("shows the history and the plan button, and reads the opnames of the QC Warehouse", async () => {
        perms.held = new Set([PERMISSIONS.warehouse.opnameRead, PERMISSIONS.warehouse.opnameWrite]);
        renderQc(QC_WAREHOUSE);
        expect(await screen.findByRole("heading", { name: "Riwayat Stock Opname" })).toBeDefined();
        expect(screen.getByRole("button", { name: /Rencanakan Opname/ })).toBeDefined();
        expect(await screen.findByRole("link", { name: "SO-202610-00003" })).toBeDefined();
        expect(stockOpnameService.list.mock.calls[0]).toEqual([{ warehouse: "gudang-qc", view: "active", take: 1 }]);
    });

    it("shows nothing without warehouse:opname:read", () => {
        perms.held = new Set();
        const { container } = renderQc(QC_WAREHOUSE);
        expect(container.textContent).toBe("");
    });

    it("shows nothing for a QC Warehouse in the trash", () => {
        const { container } = renderQc({ ...QC_WAREHOUSE, deleted_at: new Date("2026-02-01") });
        expect(container.textContent).toBe("");
    });
});

describe("WarehouseOpnameSection stock period of an ITEM opname", () => {
    it("shows a dash in the period column of an ITEM opname without a period (S4-F5)", async () => {
        const itemRow = listRow({ slug: "so-202612-00001", document_number: "SO-202612-00001", status: "POSTED", stock_domain: "ITEM", stock_period: null, scheduled_on: "2026-12-04", posted_at: new Date("2026-12-04T08:00:00Z") });
        stockOpnameService.list.mockReset().mockImplementation(async (params: { view?: string }) =>
            params.view === "active" ? listResponse([]) : listResponse([itemRow, HISTORY_ROW]),
        );
        renderSection();
        const itemCells = within((await screen.findByRole("link", { name: "SO-202612-00001" })).closest("tr")!).getAllByRole("cell").map((cell) => cell.textContent);
        expect(itemCells[3]).toBe("–");
        const legacyCells = within(screen.getByRole("link", { name: "SO-202610-00003" }).closest("tr")!).getAllByRole("cell").map((cell) => cell.textContent);
        expect(legacyCells[3]).toBe("Oktober 2026");
    });
});

describe("WarehouseOpnameSection (tab Stock Opname, AC29)", () => {
    it("shows the active opname first with its card Menunggu, then the history (AC29)", async () => {
        renderSection();
        // The history read returns the active opname too (GET ?warehouse=<slug>), so the checks stay inside its section.
        const activeHeading = await screen.findByRole("heading", { name: "Opname aktif" });
        const activeSection = activeHeading.closest("section");
        if (!activeSection) throw new Error("section Opname aktif missing");
        expect(within(activeSection).getByRole("link", { name: "SO-202611-00001" })).toBeDefined();
        expect(within(activeSection).getByText("Menunggu approval")).toBeDefined();
        expect(await within(activeSection).findByRole("heading", { name: "Menunggu" })).toBeDefined();
        expect(await within(activeSection).findByText("Menunggu: Approval oleh Kepala Gudang · Gudang FG SBY")).toBeDefined();

        const historyHeading = screen.getByRole("heading", { name: "Riwayat Stock Opname" });
        expect(activeSection.compareDocumentPosition(historyHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("reads the active opname with view=active&take=1, its full detail, and the paged history of the Warehouse (AC29, A5)", async () => {
        renderSection();
        expect(await screen.findByRole("link", { name: "SO-202610-00003" })).toBeDefined();
        expect(stockOpnameService.list.mock.calls).toEqual([
            [{ warehouse: "gfg-sby", view: "active", take: 1 }],
            [{ warehouse: "gfg-sby", page: 1, take: 10, sortBy: "scheduled_on", sortOrder: "desc" }],
        ]);
        expect(stockOpnameService.detail.mock.calls).toEqual([["so-202611-00001"]]);
    });

    it("shows the history rows with status, schedule, period, PJ, and posting date (AC29)", async () => {
        renderSection();
        const link = await screen.findByRole("link", { name: "SO-202610-00003" });
        const row = link.closest("tr");
        if (!row) throw new Error("history row missing");
        const cells = within(row).getAllByRole("cell").map((cell) => cell.textContent);
        expect(cells).toEqual(["SO-202610-00003", "Diposting", "12 Okt 2026", "Oktober 2026", "Budi Santoso", "13 Okt 2026"]);
    });

    it("shows Rencanakan Opname to a holder of warehouse:opname:write and opens the plan dialog with the Warehouse fixed (N9, AC29)", async () => {
        perms.held = new Set([PERMISSIONS.warehouse.opnameRead, PERMISSIONS.warehouse.opnameWrite]);
        renderSection();
        fireEvent.click(await screen.findByRole("button", { name: "Rencanakan Opname" }));

        expect(await screen.findByRole("dialog")).toBeDefined();
        expect(screen.getByText("Buat plan stock opname")).toBeDefined();
        const warehouse = screen.getByRole("combobox", { name: /gudang/i }) as HTMLButtonElement;
        expect(warehouse.disabled).toBe(true);
        expect(warehouse.textContent).toContain("Gudang FG SBY");
    });

    it("hides Rencanakan Opname without warehouse:opname:write and keeps the history (AC29)", async () => {
        renderSection();
        expect(await screen.findByRole("link", { name: "SO-202610-00003" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Rencanakan Opname" })).toBeNull();
    });

    it("shows the empty text when the Warehouse has no opname (ui.md → States)", async () => {
        stockOpnameService.list.mockReset().mockResolvedValue(listResponse([]));
        renderSection();
        expect(await screen.findByText("Belum ada stock opname di gudang ini.")).toBeDefined();
        expect(screen.queryByRole("heading", { name: "Opname aktif" })).toBeNull();
    });

    it("F6 shows the generic error and Coba Lagi when the active opname read fails, and keeps the history", async () => {
        stockOpnameService.list.mockReset().mockImplementation(async (params: { view?: string }) => {
            if (params.view === "active") throw new Error("Request gagal (500)");
            return listResponse([HISTORY_ROW]);
        });
        renderSection();
        expect(await screen.findByText("Data stock opname gagal dimuat. Periksa koneksi, lalu coba lagi.")).toBeDefined();
        expect(screen.getByRole("button", { name: "Coba Lagi" })).toBeDefined();
        expect(screen.queryByRole("heading", { name: "Opname aktif" })).toBeNull();
        expect(await screen.findByRole("link", { name: "SO-202610-00003" })).toBeDefined();
    });

    it("F6 reads the active opname again when Coba Lagi is pressed", async () => {
        let activeReads = 0;
        stockOpnameService.list.mockReset().mockImplementation(async (params: { view?: string }) => {
            if (params.view !== "active") return listResponse([ACTIVE_ROW, HISTORY_ROW]);
            activeReads += 1;
            if (activeReads === 1) throw new Error("Request gagal (500)");
            return listResponse([ACTIVE_ROW]);
        });
        renderSection();
        fireEvent.click(await screen.findByRole("button", { name: "Coba Lagi" }));
        expect(await screen.findByRole("heading", { name: "Opname aktif" })).toBeDefined();
        expect(activeReads).toBe(2);
    });

    it("F1 shows the generic error and Coba Lagi when the active opname detail read fails, and hides the card", async () => {
        stockOpnameService.detail.mockReset().mockRejectedValue(new Error("Request gagal (500)"));
        renderSection();
        expect(await within(await waitForActiveSection()).findByText("Data stock opname gagal dimuat. Periksa koneksi, lalu coba lagi.")).toBeDefined();
        const activeSection = activeSectionOf();
        expect(within(activeSection).getByRole("button", { name: "Coba Lagi" })).toBeDefined();
        expect(within(activeSection).queryByRole("heading", { name: "Menunggu" })).toBeNull();
        expect(await screen.findByRole("link", { name: "SO-202610-00003" })).toBeDefined();
    });

    it("F1 reads the active opname detail again when Coba Lagi is pressed in the card", async () => {
        stockOpnameService.detail.mockReset().mockRejectedValueOnce(new Error("Request gagal (500)")).mockResolvedValue(ACTIVE_DETAIL);
        renderSection();
        fireEvent.click(await within(await waitForActiveSection()).findByRole("button", { name: "Coba Lagi" }));
        expect(await within(activeSectionOf()).findByRole("heading", { name: "Menunggu" })).toBeDefined();
        expect(stockOpnameService.detail.mock.calls).toEqual([["so-202611-00001"], ["so-202611-00001"]]);
    });

    it("F2 reads the history page from opnamePage and sends it to the list (AC29, FD04)", async () => {
        stockOpnameService.list.mockReset().mockImplementation(async (params: { view?: string; page?: number }) =>
            params.view === "active" ? listResponse([ACTIVE_ROW]) : pagedListResponse(params.page ?? 1, 25, [HISTORY_ROW]),
        );
        renderSection(2);
        expect(await screen.findByText("Halaman 2 dari 3")).toBeDefined();
        expect(stockOpnameService.list).toHaveBeenCalledWith(expect.objectContaining({ warehouse: "gfg-sby", page: 2 }));
    });

    it("F2 writes opname_page=2 through onOpnamePageChange when Berikutnya is pressed on page 1", async () => {
        stockOpnameService.list.mockReset().mockImplementation(async (params: { view?: string; page?: number }) =>
            params.view === "active" ? listResponse([ACTIVE_ROW]) : pagedListResponse(params.page ?? 1, 25, [HISTORY_ROW]),
        );
        renderSection(1);
        fireEvent.click(await screen.findByRole("button", { name: "Berikutnya" }));
        expect(opnamePageChange.mock.calls).toEqual([[2]]);
    });
});

async function waitForActiveSection() {
    await screen.findByRole("heading", { name: "Opname aktif" });
    return activeSectionOf();
}
