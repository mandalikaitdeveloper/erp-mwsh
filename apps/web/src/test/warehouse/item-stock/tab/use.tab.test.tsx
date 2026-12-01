/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";

vi.mock("@/features/warehouse/item-stock/tab/tab.service", () => ({ list: vi.fn() }));
import * as tabService from "@/features/warehouse/item-stock/tab/tab.service";
import { useWarehouseItemStockTab, useWarehouseItemStockTabTableState } from "@/features/warehouse/item-stock/tab/use.tab";
import { currentUserAtom } from "@/features/auth/auth.store";

const clients: QueryClient[] = [];
const user = (id: string, permissions: string[]) => ({
    id,
    email: "reader@test.local",
    role: "staff",
    status: "ACTIVE" as const,
    permissions,
    is_system: false,
    profile: { first_name: "Reader", last_name: null, photo: null },
});
function setup() {
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    clients.push(client);
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}>
            <QueryClientProvider client={client}>{children}</QueryClientProvider>
        </Provider>
    );
    return { store, Wrapper };
}
afterEach(() => {
    cleanup();
    clients.splice(0).forEach((c) => c.clear());
    vi.resetAllMocks();
});

const query = { include_zero: false, page: 1, take: 25, sortBy: "sku" as const, sortOrder: "asc" as const };
const STOCK_READ = "warehouse:stock:read";

it("does not fetch the Stok tab without the Warehouse stock read key", async () => {
    const { store, Wrapper } = setup();
    store.set(currentUserAtom, user("u1", ["warehouse:read"]));
    const hook = renderHook(() => useWarehouseItemStockTab("pusat-sby", query, true), { wrapper: Wrapper });
    await act(async () => {
        await hook.result.current.refetch();
    });
    expect(tabService.list).not.toHaveBeenCalled();
});

it("fetches the Stok tab with the key and the query", async () => {
    const { store, Wrapper } = setup();
    vi.mocked(tabService.list).mockResolvedValue({
        warehouse: { slug: "pusat-sby", name: "Pusat SBY" },
        totals: { total_good: 0, total_hold: 0, total_reject: 0 },
        items: [],
        total: 0,
        page: 1,
        take: 25,
        period_month: "2026-11",
    });
    store.set(currentUserAtom, user("u1", [STOCK_READ]));
    renderHook(() => useWarehouseItemStockTab("pusat-sby", query, true), { wrapper: Wrapper });
    await waitFor(() => expect(tabService.list).toHaveBeenCalledTimes(1));
    expect(tabService.list).toHaveBeenCalledWith("pusat-sby", query);
});

it("respects the enabled flag even with the key", async () => {
    const { store, Wrapper } = setup();
    store.set(currentUserAtom, user("u1", [STOCK_READ]));
    const hook = renderHook(() => useWarehouseItemStockTab("pusat-sby", query, false), { wrapper: Wrapper });
    await act(async () => {
        await hook.result.current.refetch();
    });
    expect(tabService.list).not.toHaveBeenCalled();
});

it("table state: a filter patch resets the page to 1", () => {
    const { Wrapper } = setup();
    const navigate = vi.fn();
    const hook = renderHook(() => useWarehouseItemStockTabTableState({ ...query, page: 3, search: "abc" }, navigate), { wrapper: Wrapper });
    act(() => hook.result.current.patch({ item_type: "RM" }));
    expect(navigate).toHaveBeenCalledWith({ ...query, page: 1, search: "abc", item_type: "RM" });
});
