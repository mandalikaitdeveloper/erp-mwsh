/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getDefaultStore } from "jotai";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import type { ReactNode } from "react";

const navigate = vi.fn();
const transferList = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => navigate,
        Link: ({ to, search, children }: { to: string; search?: Record<string, unknown>; children: ReactNode }) => (
            <a href={to} data-search={search ? JSON.stringify(search) : undefined}>{children}</a>
        ),
    };
});

vi.mock("@/features/warehouse/warehouse.service", () => ({
    detail: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    restore: vi.fn(),
    clean: vi.fn(),
}));

// `held` null = every key; a Set = exactly those keys (no wildcard, no system bypass).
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

const MASTER_KEYS = ["warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore"];

const sectionProps = vi.hoisted(() => ({ last: null as null | { slug: string } }));
const pageTitle = vi.hoisted(() => ({ last: null as string | null }));
vi.mock("@/components/providers/page-title", () => ({
    usePageTitle: (title: string) => {
        pageTitle.last = title;
    },
}));

vi.mock("@/features/warehouse/stock/tab/components/tab-section", () => ({
    WarehouseItemStockTabSection: (props: { slug: string }) => {
        sectionProps.last = props;
        return <div data-testid="stock-section">Stok</div>;
    },
}));

vi.mock("@/features/warehouse/transfer/transfer.service", () => ({ list: transferList, detail: vi.fn(), printData: vi.fn(), warehouseOptions: vi.fn(), itemOptions: vi.fn() }));

// The tab content is tested in warehouse-opname-section.test.tsx; here only the tab rules and the mount.
const opnameSectionMounts = vi.hoisted(() => vi.fn());
const opnameSectionProps = vi.hoisted(() => ({ last: null as null | { opnamePage: number } }));
vi.mock("@/features/warehouse/stock-opname/components/warehouse-opname-section", () => ({
    WarehouseOpnameSection: (props: { warehouse: { slug: string }; opnamePage: number }) => {
        opnameSectionMounts(props.warehouse.slug);
        opnameSectionProps.last = props;
        return <div data-testid="opname-section">Opname section</div>;
    },
}));

import * as warehouseService from "@/features/warehouse/warehouse.service";
import { PERMISSIONS } from "@/shared/permissions";
import { WarehouseDetail } from "@/features/warehouse/components/detail";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import type { QueryItemStockTabDTO } from "@erp/shared/warehouse/stock/tab/tab.schema";
import type { WarehouseDetailTab } from "@/features/warehouse/warehouse-detail-tabs";

const BASE_WAREHOUSE: ResponseWarehouseDTO = {
    slug: "gudang-pusat",
    name: "Gudang Pusat",
    type: ["FINISH_GOODS"],
    stock_role: "STANDARD",
    opname_tolerance_pct: 0,
    address: "Jl. Industri No. 1",
    latitude: -6.2088,
    longitude: 106.8456,
    updated_by: "admin@erp.local",
    created_at: new Date("2026-01-01"),
    updated_at: new Date("2026-01-02"),
    deleted_at: null,
    main_kind: null,
    outlets: [],
};

const STOCK_QUERY: QueryItemStockTabDTO = { include_zero: false, page: 1, take: 25, sortBy: "sku", sortOrder: "asc" };

const onTabChange = vi.fn();

const onOpnamePageChange = vi.fn();

function renderDetail(warehouse: ResponseWarehouseDTO, tab?: WarehouseDetailTab, opnamePage = 1) {
    vi.mocked(warehouseService.detail).mockResolvedValue(warehouse);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    return render(
        <Wrapper>
            <WarehouseDetail
                slug={warehouse.slug}
                query={STOCK_QUERY}
                navigate={vi.fn()}
                tab={tab}
                onTabChange={onTabChange}
                opnamePage={opnamePage}
                onOpnamePageChange={onOpnamePageChange}
            />
        </Wrapper>,
    );
}

beforeEach(() => {
    vi.mocked(warehouseService.detail).mockReset();
    perms.held = null;
    sectionProps.last = null;
    opnameSectionMounts.mockReset();
    opnameSectionProps.last = null;
    onOpnamePageChange.mockReset();
    onTabChange.mockReset();
    transferList.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, take: 10, query: {}, group_counts: { draft: 0, preparing: 0, pending_approval: 0, ready_to_send: 0, in_transit: 0, completed: 0, cancelled: 0 } });
});

afterEach(() => {
    cleanup();
});

describe("WarehouseDetail", () => {
    it("sets the breadcrumb title to the Warehouse name (QA Q9)", async () => {
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByRole("heading", { level: 1, name: "Gudang Pusat" })).toBeDefined();
        expect(pageTitle.last).toBe("Detail Gudang — Gudang Pusat");
    });

    it("renders the header key facts and one tab per section, Stok first", async () => {
        renderDetail({ ...BASE_WAREHOUSE, opname_tolerance_pct: 2 });
        expect(await screen.findByRole("heading", { level: 1, name: "Gudang Pusat" })).toBeDefined();
        expect(screen.getByText("gudang-pusat")).toBeDefined();
        expect(screen.getByText("Aktif")).toBeDefined();
        expect(screen.getByText("Peran Stok")).toBeDefined();
        expect(screen.getByText("Standard")).toBeDefined();
        expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Stok", "Transfer Stok", "Stock Opname", "Jaringan Pasokan", "Informasi"]);
        expect(screen.getByRole("tab", { name: "Stok" }).getAttribute("aria-selected")).toBe("true");
        expect(screen.getByTestId("stock-section")).toBeDefined();
    });

    it("asks the route to change the tab when the user selects one", async () => {
        renderDetail(BASE_WAREHOUSE);
        const tab = await screen.findByRole("tab", { name: "Informasi" });
        fireEvent.mouseDown(tab);
        expect(onTabChange).toHaveBeenCalledWith("info");
    });

    it("falls back to the first visible tab when the URL tab is hidden", async () => {
        renderDetail({ ...BASE_WAREHOUSE, stock_role: "QC_INCOMING" }, "transfer");
        expect(await screen.findByTestId("stock-section")).toBeDefined();
        expect(screen.queryByRole("tab", { name: "Transfer Stok" })).toBeNull();
    });

    it("shows location and record history on the Informasi tab", async () => {
        renderDetail(BASE_WAREHOUSE, "info");
        expect(await screen.findByText("Jl. Industri No. 1")).toBeDefined();
        expect(screen.getByText("-6.2088, 106.8456")).toBeDefined();
        expect(screen.getByText("admin@erp.local")).toBeDefined();
    });

    it("AC23: Hapus of a main Warehouse answers 409 WAREHOUSE_MAIN_LOCKED with the toast Pindahkan gudang utama dulu", async () => {
        const store = getDefaultStore();
        store.set(errorAtom, { message: "", details: [] });
        vi.mocked(warehouseService.softDelete).mockRejectedValue(new ApiClientError(409, "Konflik", { code: "WAREHOUSE_MAIN_LOCKED", message: "Konflik" }));
        renderDetail({ ...BASE_WAREHOUSE, main_kind: "FINISH_GOODS" });

        fireEvent.click(await screen.findByRole("button", { name: "Hapus" }));
        const dialog = await screen.findByRole("dialog", { name: "Hapus gudang Gudang Pusat?" });
        fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Pindahkan gudang utama dulu"));
        expect(navigate).not.toHaveBeenCalled();
    });

    it("shows the empty outlet group on the Jaringan Pasokan tab", async () => {
        renderDetail(BASE_WAREHOUSE, "network");
        expect(await screen.findByText("Gudang ini belum menyuplai outlet.")).toBeDefined();
    });

    it("links Buat Transfer Stok with the Warehouse as the source", async () => {
        renderDetail(BASE_WAREHOUSE, "transfer");
        expect(await screen.findByRole("link", { name: "Buat Transfer Stok" })).toBeDefined();
        expect(screen.getByRole("link", { name: "Buat Transfer Stok" }).getAttribute("href")).toBe("/warehouse/transfer/new");
        expect(screen.getByRole("link", { name: "Buat Transfer Stok" }).getAttribute("data-search")).toBe('{"source":"gudang-pusat"}');
    });

    it("renders supplied outlets when present", async () => {
        renderDetail({
            ...BASE_WAREHOUSE,
            outlets: [
                {
                    slug: "outlet-menteng",
                    code: "OUT-001",
                    name: "Outlet Menteng",
                    type: "RETAIL",
                    priority: 1,
                    deleted_at: null,
                },
            ],
        }, "network");
        expect(await screen.findByText("Outlet Menteng")).toBeDefined();
        expect(screen.getByText("Prioritas 1")).toBeDefined();
    });

    it("orders the Jaringan Pasokan tab upstream to downstream: suppliers, this Warehouse, then Warehouses and outlets", async () => {
        renderDetail({
            ...BASE_WAREHOUSE,
            supplied_from: [{ slug: "warehouse-source", name: "Gudang Sumber", type: ["FINISH_GOODS"] }],
            supplies_to: [{ slug: "warehouse-destination", name: "Gudang Tujuan", type: ["FINISH_GOODS"] }],
        }, "network");

        const upstream = await screen.findByRole("heading", { name: "Dipasok dari (1)" });
        expect(screen.getByText("Gudang Sumber")).toBeDefined();
        expect(screen.getByText("Gudang Tujuan")).toBeDefined();
        const downstream = screen.getByRole("heading", { name: "Gudang yang Dipasok (1)" });
        const outlets = screen.getByRole("heading", { name: "Outlet yang Disuplai (0)" });
        expect(upstream.compareDocumentPosition(downstream) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(downstream.compareDocumentPosition(outlets) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(screen.queryByTestId("stock-section")).toBeNull();
    });

    it("shows the Stok section with the item stock tab for the Warehouse when the user holds warehouse:stock:read (AC10, BR32)", async () => {
        renderDetail({ ...BASE_WAREHOUSE, type: ["FINISH_GOODS", "RAW_MATERIAL"] });
        expect(await screen.findByTestId("stock-section")).toBeDefined();
        expect(sectionProps.last).toMatchObject({ slug: "gudang-pusat" });
    });

    it("hides the Stok section without warehouse:stock:read (AC11)", async () => {
        perms.held = new Set(["warehouse:read"]);
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByRole("heading", { level: 1, name: "Gudang Pusat" })).toBeDefined();
        expect(screen.queryByTestId("stock-section")).toBeNull();
    });

    it("hides the Stok section for a trashed Warehouse", async () => {
        renderDetail({ ...BASE_WAREHOUSE, deleted_at: new Date("2026-01-03") });
        expect(await screen.findByRole("button", { name: /pulihkan/i })).toBeDefined();
        expect(screen.queryByTestId("stock-section")).toBeNull();
    });

    it("shows Pulihkan instead of Ubah and Hapus when trashed", async () => {
        renderDetail({ ...BASE_WAREHOUSE, deleted_at: new Date("2026-01-03") });
        expect(await screen.findByRole("button", { name: /pulihkan/i })).toBeDefined();
        expect(screen.queryByRole("button", { name: /^ubah$/i })).toBeNull();
        expect(screen.getByText("Di Sampah")).toBeDefined();
        expect(screen.queryByText("Transfer Stok")).toBeNull();
        expect(transferList).not.toHaveBeenCalled();
    });

    it("hides transfer section for QC_INCOMING warehouse", async () => {
        renderDetail({ ...BASE_WAREHOUSE, stock_role: "QC_INCOMING" });
        expect(await screen.findByRole("heading", { level: 1, name: "Gudang Pusat" })).toBeDefined();
        expect(screen.queryByText("Transfer Stok")).toBeNull();
        expect(transferList).not.toHaveBeenCalled();
    });

    it("keeps only the outlet group on Jaringan Pasokan for QC_INCOMING and trashed Warehouses", async () => {
        const { unmount } = renderDetail({ ...BASE_WAREHOUSE, stock_role: "QC_INCOMING" }, "network");
        expect(await screen.findByRole("heading", { name: "Outlet yang Disuplai (0)" })).toBeDefined();
        expect(screen.queryByRole("heading", { name: /Dipasok dari/ })).toBeNull();
        unmount();

        renderDetail({ ...BASE_WAREHOUSE, deleted_at: new Date("2026-01-03") }, "network");
        expect(await screen.findByRole("heading", { name: "Outlet yang Disuplai (0)" })).toBeDefined();
        expect(screen.queryByRole("heading", { name: /Gudang yang Dipasok/ })).toBeNull();
    });

    it("does not show or fetch transfers for warehouse readers without transfer permission", async () => {
        perms.held = new Set([PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.restore]);
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByRole("heading", { level: 1, name: "Gudang Pusat" })).toBeDefined();
        expect(screen.queryByText("Transfer Stok")).toBeNull();
        expect(transferList).not.toHaveBeenCalled();
    });

    it("shows transfer section to readers and create action only to writers", async () => {
        perms.held = new Set([PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.transferRead]);
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByText("Transfer Stok")).toBeDefined();
        expect(await screen.findByText("Belum ada transfer keluar dari gudang ini.")).toBeDefined();
        expect(screen.queryByRole("link", { name: "Buat Transfer Stok" })).toBeNull();
        expect(transferList).toHaveBeenCalledTimes(2);
        expect(transferList).toHaveBeenCalledWith({ source_warehouse: BASE_WAREHOUSE.slug, page: 1, take: 10, sortBy: "created_at", sortOrder: "desc" });
        expect(transferList).toHaveBeenCalledWith({ destination_warehouse: BASE_WAREHOUSE.slug, page: 1, take: 10, sortBy: "created_at", sortOrder: "desc" });
    });

    it("renders outgoing transfer row and empty incoming tab", async () => {
        transferList.mockImplementation(async (query: { source_warehouse?: string }) => ({
            items: query.source_warehouse ? [{ slug: "trf-001", document_number: "TRF-2026-001", entity_type: "FG", status: "IN_TRANSIT", created_at: new Date("2026-01-02"), destination_warehouse: { name: "Gudang Tujuan" } }] : [],
            total: query.source_warehouse ? 1 : 0,
            page: 1, take: 10, query: {}, group_counts: { draft: 0, preparing: 0, pending_approval: 0, ready_to_send: 0, in_transit: 0, completed: 0, cancelled: 0 },
        }));
        renderDetail(BASE_WAREHOUSE, "transfer");
        expect(await screen.findByRole("link", { name: "TRF-2026-001" })).toBeDefined();
        expect(screen.getByText("Gudang Tujuan")).toBeDefined();
        expect(screen.getByText("Dalam Perjalanan")).toBeDefined();
        fireEvent.mouseDown(screen.getByRole("tab", { name: /Masuk/ }));
        expect(await screen.findByText("Belum ada transfer masuk ke gudang ini.")).toBeDefined();
    });

    it("opens the tab Stock Opname with its section for a holder of warehouse:opname:read (AC29)", async () => {
        perms.held = new Set([PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.opnameRead]);
        renderDetail(BASE_WAREHOUSE, "opname");
        expect(await screen.findByTestId("opname-section")).toBeDefined();
        expect(screen.getByRole("tab", { name: "Stock Opname" }).getAttribute("aria-selected")).toBe("true");
        expect(opnameSectionMounts).toHaveBeenCalledWith(BASE_WAREHOUSE.slug);
    });

    it("F2 passes the history page from the URL to the tab Stock Opname (FD04)", async () => {
        perms.held = new Set([PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.opnameRead]);
        renderDetail(BASE_WAREHOUSE, "opname", 3);
        expect(await screen.findByTestId("opname-section")).toBeDefined();
        expect(opnameSectionProps.last?.opnamePage).toBe(3);
    });

    it("hides the tab Stock Opname for a Warehouse in the trash (AC29)", async () => {
        renderDetail({ ...BASE_WAREHOUSE, deleted_at: new Date("2026-01-03") });
        expect(await screen.findByRole("tab", { name: "Jaringan Pasokan" })).toBeDefined();
        expect(screen.queryByRole("tab", { name: "Stock Opname" })).toBeNull();
    });

    it("shows the tab Stock Opname and hides Transfer Stok for a QC_INCOMING Warehouse (AC63, AC64)", async () => {
        renderDetail({ ...BASE_WAREHOUSE, stock_role: "QC_INCOMING" });
        expect(await screen.findByRole("tab", { name: "Jaringan Pasokan" })).toBeDefined();
        expect(screen.getByRole("tab", { name: "Stock Opname" })).toBeDefined();
        expect(screen.queryByRole("tab", { name: "Transfer Stok" })).toBeNull();
    });

    it("hides the tab Stock Opname without warehouse:opname:read and does not mount its section (AC29)", async () => {
        perms.held = new Set([PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.stockRead, PERMISSIONS.warehouse.transferRead]);
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByRole("tab", { name: "Jaringan Pasokan" })).toBeDefined();
        expect(screen.queryByRole("tab", { name: "Stock Opname" })).toBeNull();
        expect(opnameSectionMounts).not.toHaveBeenCalled();
    });

    it("hides Ubah and Hapus with only Warehouse keys and every master key (AC7, AC9)", async () => {
        perms.held = new Set(["warehouse:read:gudang-pusat", "warehouse:stock:read", ...MASTER_KEYS]);
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByRole("heading", { level: 1, name: "Gudang Pusat" })).toBeDefined();
        expect(screen.queryByRole("button", { name: /^ubah$/i })).toBeNull();
        expect(screen.queryByRole("button", { name: /hapus/i })).toBeNull();
    });

    it("hides Pulihkan of a trashed Warehouse with only Warehouse keys and every master key (AC8)", async () => {
        perms.held = new Set(["warehouse:read:gudang-pusat", ...MASTER_KEYS]);
        renderDetail({ ...BASE_WAREHOUSE, deleted_at: new Date("2026-01-03") });
        expect(await screen.findByRole("heading", { level: 1, name: "Gudang Pusat" })).toBeDefined();
        expect(screen.queryByRole("button", { name: /pulihkan/i })).toBeNull();
    });

    it("shows Hapus in the header and one Ubah per section on Informasi with the keys (AC4)", async () => {
        perms.held = new Set(["warehouse:read", "warehouse:opname:tolerance", ...MASTER_KEYS]);
        renderDetail(BASE_WAREHOUSE, "info");
        expect(await screen.findByRole("heading", { level: 1, name: "Gudang Pusat" })).toBeDefined();
        expect(screen.getByRole("button", { name: /hapus/i })).toBeDefined();
        expect(screen.getAllByRole("button", { name: "Ubah" })).toHaveLength(2);
    });

    it("shows Pulihkan of a trashed Warehouse with warehouse:read and the key (AC8)", async () => {
        perms.held = new Set(["warehouse:read", "warehouse:restore"]);
        renderDetail({ ...BASE_WAREHOUSE, deleted_at: new Date("2026-01-03") });
        expect(await screen.findByRole("button", { name: /pulihkan/i })).toBeDefined();
    });

    it("hides Ubah without warehouse:read even with warehouse:update", async () => {
        perms.held = new Set(["warehouse:update", "warehouse:delete"]);
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByRole("heading", { level: 1, name: "Gudang Pusat" })).toBeDefined();
        expect(screen.queryByRole("button", { name: /^ubah$/i })).toBeNull();
    });

    it("shows Toleransi SO line for STANDARD Warehouse with default 0 % and hides it for QC_INCOMING (AC34)", async () => {
        renderDetail({ ...BASE_WAREHOUSE, opname_tolerance_pct: 0 });
        expect(await screen.findByText("Toleransi SO")).toBeDefined();
        expect(screen.getByText(/^0\s*%$/)).toBeDefined();

        cleanup();
        renderDetail({ ...BASE_WAREHOUSE, stock_role: "QC_INCOMING", type: ["RAW_MATERIAL"], opname_tolerance_pct: 0 });
        expect(await screen.findByRole("heading", { level: 1, name: "Gudang Pusat" })).toBeDefined();
        expect(screen.queryByText("Toleransi SO")).toBeNull();
    });

    it("hides the Ubah of Stock Opname without warehouse:opname:tolerance even with warehouse:opname:approve (AC33)", async () => {
        perms.held = new Set(["warehouse:read", "warehouse:opname:read", "warehouse:opname:approve"]);
        renderDetail({ ...BASE_WAREHOUSE, opname_tolerance_pct: 2 }, "info");
        const stock = await screen.findByRole("region", { name: "Stock Opname" });
        expect(within(stock).queryByRole("button", { name: "Ubah" })).toBeNull();
        expect(screen.queryByRole("button", { name: /ubah toleransi/i })).toBeNull();
    });

    it("opens the tolerance dialog from the Stock Opname section on Informasi with the plan-copy hint (AC5)", async () => {
        perms.held = new Set(["warehouse:read", "warehouse:opname:tolerance"]);
        renderDetail({ ...BASE_WAREHOUSE, opname_tolerance_pct: 2.5 }, "info");
        const stock = await screen.findByRole("region", { name: "Stock Opname" });
        fireEvent.click(within(stock).getByRole("button", { name: "Ubah" }));
        expect(await screen.findByText("Plan yang sudah dibuat tetap memakai toleransi lamanya.")).toBeDefined();
    });
});
