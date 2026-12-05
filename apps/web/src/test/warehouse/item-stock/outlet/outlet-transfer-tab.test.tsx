/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OutletStockScreen } from "@/features/warehouse/item-stock/outlet/components/outlet-stock-screen";
import { validateOutletItemStockSearch } from "@/features/warehouse/item-stock/outlet/outlet-state";
import { PERMISSIONS } from "@/shared/permissions";
import { outlet } from "./outlet-fixtures";
import { returnRow, shipmentFixture } from "./outlet-transfer-fixtures";

// The tab reads the transfer list through the feature hook. The table state hook of the outlet screen stays real.
const api = vi.hoisted(() => ({
    granted: new Set<string>(),
    queries: [] as unknown[],
    list: { data: undefined as unknown, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() },
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useNavigate: () => vi.fn(),
    useBlocker: () => ({ status: "idle", proceed: () => undefined, reset: () => undefined }),
    Link: (await import("../card/link-mock")).MockLink,
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => api.granted.has(key),
        hasAny: (keys: string[]) => keys.some((key) => api.granted.has(key)),
        hasAll: (keys: string[]) => keys.every((key) => api.granted.has(key)),
        isSuperAdmin: false,
    }),
}));
vi.mock("@/features/warehouse/transfer/use.transfer", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useTransferList: (query: unknown) => { api.queries.push(query); return api.list; },
}));
vi.mock("@/features/warehouse/item-stock/outlet/use.outlet", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useOutletItemStockOptions: () => ({ data: [outlet, { slug: "otl-pi", code: "OTL-PI", name: "Outlet Pondok Indah" }], isLoading: false, isError: false }),
}));

const page = (...items: unknown[]) => ({ items, total: items.length, page: 1, take: 25, group_counts: { draft: 0, preparing: 0, pending_approval: 0, ready_to_send: 0, in_transit: 0, completed: 0, cancelled: 0 } });
// The screen holds the write hooks of the Daftar panels, which need a QueryClient even while the tab Transfer shows.
const renderTab = (overrides: object = {}, onSearchChange = vi.fn()) =>
    render(
        <QueryClientProvider client={new QueryClient()}>
            <OutletStockScreen search={{ ...validateOutletItemStockSearch({ tab: "transfer" }), ...overrides }} onSearchChange={onSearchChange} />
        </QueryClientProvider>,
    );

beforeEach(() => {
    api.granted = new Set([PERMISSIONS.outlet.itemStockRead]);
    api.queries = [];
    api.list.data = page(shipmentFixture(), returnRow);
    api.list.isLoading = false;
    api.list.isError = false;
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Stok Item Outlet, tab Transfer", () => {
    it("shows the tab Transfer and sends the outlet filters to the transfer list (AC147, AC150)", () => {
        renderTab({ outlet: "otl-tp", direction: "RETURN" });
        expect(screen.getByRole("tab", { name: "Transfer" }).getAttribute("data-state")).toBe("active");
        expect(api.queries.at(-1)).toMatchObject({ outlet: "otl-tp", direction: "RETURN", page: 1, take: 25, has_outlet_end: true });
    });

    it("lists the document number, the direction, the Gudang, the outlet, the status, and the date", () => {
        renderTab();
        const kiriman = screen.getByRole("row", { name: /TRF-2612-0007/ });
        const cells = within(kiriman).getAllByRole("cell").map((cell) => cell.textContent);
        expect(cells.slice(0, 5)).toEqual(["TRF-2612-0007", "Kiriman", "Pusat SBY", "Outlet Tunjungan Plaza", "Dalam Perjalanan"]);
        expect(within(screen.getByRole("row", { name: /TRF-2612-0008/ })).getByText("Retur")).toBeTruthy();
        expect(screen.getByRole("link", { name: "TRF-2612-0007" }).getAttribute("href")).toBe("/outlet/item-stock/transfer/trf-0007");
    });

    it("shows Buat Retur as the one primary action only with the transfer key", () => {
        renderTab();
        expect(screen.queryByRole("link", { name: "Buat Retur" })).toBeNull();
        cleanup();
        api.granted = new Set([PERMISSIONS.outlet.itemStockRead, PERMISSIONS.outlet.itemStockTransfer]);
        renderTab();
        expect(screen.getByRole("link", { name: "Buat Retur" }).getAttribute("href")).toBe("/outlet/item-stock/transfer/new");
    });

    it("filters by direction and writes the filter into the URL with the page back to 1", async () => {
        const onSearchChange = vi.fn();
        renderTab({ page: 3 }, onSearchChange);
        fireEvent.click(screen.getByRole("combobox", { name: "Arah" }));
        fireEvent.click(await screen.findByRole("option", { name: "Retur" }));
        expect(onSearchChange).toHaveBeenCalledWith({ direction: "RETURN", page: 1 });
    });

    it("shows the two empty states", () => {
        api.list.data = page();
        renderTab();
        expect(screen.getByText("Belum ada transfer outlet.")).toBeTruthy();
        cleanup();
        renderTab({ direction: "SHIPMENT" });
        expect(screen.getByText("Tidak ada transfer yang cocok. Ubah pencarian atau filter.")).toBeTruthy();
    });

    it("shows the load error with Muat ulang", () => {
        api.list.data = undefined;
        api.list.isError = true;
        renderTab();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        expect(api.list.refetch).toHaveBeenCalled();
    });
});
