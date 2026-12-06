/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseItemStockSalesImportListSchema } from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { OutletStockScreen } from "@/features/warehouse/item-stock/outlet/components/outlet-stock-screen";
import { validateOutletItemStockSearch } from "@/features/warehouse/item-stock/outlet/outlet-state";
import { PERMISSIONS } from "@/shared/permissions";
import { outlet } from "@/test/warehouse/item-stock/outlet/outlet-fixtures";
import { listRow } from "./outlet-sales-fixtures";

// The tab reads the import list through the feature hook. The table state hook of the outlet screen stays real.
const api = vi.hoisted(() => ({
    granted: new Set<string>(),
    queries: [] as unknown[],
    list: { data: undefined as unknown, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() },
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useNavigate: () => vi.fn(),
    useBlocker: () => ({ status: "idle", proceed: () => undefined, reset: () => undefined }),
    Link: (await import("@/test/warehouse/item-stock/card/link-mock")).MockLink,
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => api.granted.has(key),
        hasAny: (keys: string[]) => keys.some((key) => api.granted.has(key)),
        hasAll: (keys: string[]) => keys.every((key) => api.granted.has(key)),
        isSuperAdmin: false,
    }),
}));
vi.mock("@/features/warehouse/item-stock/outlet-sales/use.outlet-sales", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useOutletSalesImportList: (query: unknown) => { api.queries.push(query); return api.list; },
}));
vi.mock("@/features/warehouse/item-stock/outlet/use.outlet", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useOutletItemStockOptions: () => ({ data: [outlet, { slug: "otl-pi", code: "OTL-PI", name: "Outlet Pondok Indah" }], isLoading: false, isError: false }),
}));

// AC164 and AC176: the import of 2026-12-05 with 2 outlets, 2 rows, sales 5, return 0.
const ac176 = { ...listRow, outlet_count: 2, line_count: 2, sales_qty: 5, customer_return_qty: 0 };
const cancelledRow = { ...listRow, slug: "ipo-202612-00002", document_number: "IPO-202612-00002", status: "CANCELLED", sales_date: "2026-12-04" };
const page = (...items: unknown[]) => ResponseItemStockSalesImportListSchema.parse({ items, total: items.length, page: 1, take: 25 });
const renderTab = (overrides: object = {}, onSearchChange = vi.fn()) =>
    render(
        <QueryClientProvider client={new QueryClient()}>
            <OutletStockScreen search={{ ...validateOutletItemStockSearch({ tab: "sales-import" }), ...overrides }} onSearchChange={onSearchChange} />
        </QueryClientProvider>,
    );

beforeEach(() => {
    api.granted = new Set([PERMISSIONS.outlet.itemStockRead]);
    api.queries = [];
    api.list.data = page(ac176, cancelledRow);
    api.list.isLoading = false;
    api.list.isError = false;
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Stok Item Outlet, tab Impor Penjualan", () => {
    it("shows the third tab and makes it active for tab=sales-import", () => {
        renderTab();
        expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Daftar", "Transfer", "Impor Penjualan"]);
        expect(screen.getByRole("tab", { name: "Impor Penjualan" }).getAttribute("data-state")).toBe("active");
    });

    it("writes the tab into the URL with its own filters when the user opens it", () => {
        const onSearchChange = vi.fn();
        renderTab({ tab: "daftar" }, onSearchChange);
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Impor Penjualan" }));
        expect(onSearchChange).toHaveBeenCalledWith(expect.objectContaining({ tab: "sales-import", page: 1 }));
    });

    it("lists the values of the import: date, outlets, rows, totals, status, user, and posting time (AC176)", () => {
        renderTab();
        const row = screen.getByRole("row", { name: /IPO-202612-00001/ });
        const cells = within(row).getAllByRole("cell").map((cell) => cell.textContent);
        expect(cells.slice(0, 8)).toEqual(["IPO-202612-00001", "05 Des 2026", "2", "2", "5", "0", "Diposting", "admin@test.local"]);
        // 2026-12-07T03:00:00Z is 10:00 in WIB.
        expect(cells[8]).toContain("10.00");
        expect(screen.getByRole("link", { name: "IPO-202612-00001" }).getAttribute("href")).toBe("/outlet/item-stock/sales-import/ipo-202612-00001");
    });

    it("shows Dibatalkan for a cancelled import (AC172)", () => {
        renderTab();
        const row = screen.getByRole("row", { name: /IPO-202612-00002/ });
        expect(within(row).getByText("Dibatalkan")).toBeTruthy();
    });

    it("sends the filters of the URL to the list as the shared query", () => {
        renderTab({ sales_date_from: "2026-12-01", sales_date_to: "2026-12-05", status: "POSTED", outlet: "otl-tp" });
        expect(api.queries.at(-1)).toMatchObject({ status: "POSTED", outlet: "otl-tp", page: 1, take: 25 });
        expect((api.queries.at(-1) as { sales_date_from: Date }).sales_date_from.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    });

    it("shows the primary Impor Penjualan only with the import key (BR94)", () => {
        renderTab();
        expect(screen.queryByRole("link", { name: "Impor Penjualan" })).toBeNull();
        cleanup();
        api.granted = new Set([PERMISSIONS.outlet.itemStockRead, PERMISSIONS.outlet.itemStockSalesImport]);
        renderTab();
        expect(screen.getByRole("link", { name: "Impor Penjualan" }).getAttribute("href")).toBe("/outlet/item-stock/sales-import/new");
    });

    it.each([
        ["Pembaca outlet", [PERMISSIONS.outlet.itemStockRead], false],
        ["Admin penjualan outlet", [PERMISSIONS.outlet.itemStockRead, PERMISSIONS.outlet.itemStockSalesImport], true],
        ["Pengubah stok outlet", [PERMISSIONS.outlet.itemStockRead, PERMISSIONS.outlet.itemStockWrite], false],
    ])("Permission matrix, %s: opens the tab and shows the primary only when allowed", (_role, keys, canImport) => {
        api.granted = new Set(keys);
        renderTab();
        expect(screen.getByRole("row", { name: /IPO-202612-00001/ })).toBeTruthy();
        expect(screen.queryByRole("link", { name: "Impor Penjualan" }) !== null).toBe(canImport);
    });

    it("clears the sales date range from the URL and returns to page 1", () => {
        const onSearchChange = vi.fn();
        renderTab({ sales_date_from: "2026-12-01", sales_date_to: "2026-12-05", page: 3 }, onSearchChange);
        expect(screen.getByText("01 Des 2026 - 05 Des 2026")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Hapus rentang tanggal" }));
        expect(onSearchChange).toHaveBeenCalledWith({ sales_date_from: undefined, sales_date_to: undefined, page: 1 });
    });

    it("filters by status and writes the filter into the URL with the page back to 1", async () => {
        const onSearchChange = vi.fn();
        renderTab({ page: 3 }, onSearchChange);
        fireEvent.click(screen.getByRole("combobox", { name: "Status" }));
        fireEvent.click(await screen.findByRole("option", { name: "Dibatalkan" }));
        expect(onSearchChange).toHaveBeenCalledWith({ status: "CANCELLED", page: 1 });
    });

    it("filters by outlet and writes the filter into the URL with the page back to 1", async () => {
        const onSearchChange = vi.fn();
        renderTab({ page: 3 }, onSearchChange);
        fireEvent.click(screen.getByRole("combobox", { name: "Outlet" }));
        fireEvent.click(await screen.findByRole("option", { name: "Outlet Pondok Indah" }));
        expect(onSearchChange).toHaveBeenCalledWith({ outlet: "otl-pi", page: 1 });
    });

    it("shows the two empty states", () => {
        api.list.data = page();
        renderTab();
        expect(screen.getByText("Belum ada impor penjualan.")).toBeTruthy();
        cleanup();
        renderTab({ status: "CANCELLED" });
        expect(screen.getByText("Tidak ada impor yang cocok. Ubah filter.")).toBeTruthy();
    });

    it("shows the load error with Muat ulang", () => {
        api.list.data = undefined;
        api.list.isError = true;
        renderTab();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        expect(api.list.refetch).toHaveBeenCalled();
    });
});
