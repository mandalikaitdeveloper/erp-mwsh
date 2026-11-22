/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
vi.mock("@/features/warehouse/stock/stock.service", () => ({ list: vi.fn() }));
import * as service from "@/features/warehouse/stock/stock.service";
import { warehouseStockQueries, WAREHOUSE_STOCK_QUERY_ROOT } from "@/features/warehouse/stock/stock.queries";
import { useWarehouseStock, useWarehouseStockTableState } from "@/features/warehouse/stock/use.stock";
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

const query = { include_zero: false, page: 1, take: 25, sortBy: "code" as const, sortOrder: "asc" as const };
const result = {
    warehouse: { slug: "pusat-sby", name: "Pusat SBY", type: ["FINISH_GOODS" as const] },
    item_type: "FG" as const,
    period_month: "2026-11",
    totals: { total_good: 0, total_hold: null, total_reject: 0 },
    items: [],
    total: 0,
    page: 1,
    take: 25,
};

it("does not fetch without warehouse:stock:read (AC11)", async () => {
    const { store, Wrapper } = setup();
    store.set(currentUserAtom, user("u1", ["warehouse:read"]));
    const hook = renderHook(() => useWarehouseStock("pusat-sby", query, true), { wrapper: Wrapper });
    await act(async () => {
        await hook.result.current.refetch();
    });
    expect(service.list).not.toHaveBeenCalled();
});

it("fetches with warehouse:stock:read", async () => {
    const { store, Wrapper } = setup();
    vi.mocked(service.list).mockResolvedValue(result);
    store.set(currentUserAtom, user("u1", ["warehouse:stock:read"]));
    renderHook(() => useWarehouseStock("pusat-sby", query, true), { wrapper: Wrapper });
    await waitFor(() => expect(service.list).toHaveBeenCalledTimes(1));
    expect(service.list).toHaveBeenCalledWith("pusat-sby", query);
});

it("respects the enabled flag even with the key", async () => {
    const { store, Wrapper } = setup();
    store.set(currentUserAtom, user("u1", ["warehouse:stock:read"]));
    const hook = renderHook(() => useWarehouseStock("pusat-sby", query, false), { wrapper: Wrapper });
    await act(async () => {
        await hook.result.current.refetch();
    });
    expect(service.list).not.toHaveBeenCalled();
});

it("table state: a filter patch resets the page to 1 and keeps the other fields", () => {
    const { Wrapper } = setup();
    const navigate = vi.fn();
    const hook = renderHook(() => useWarehouseStockTableState({ ...query, page: 3, search: "abc" }, navigate), { wrapper: Wrapper });
    act(() => hook.result.current.patch({ include_zero: true }));
    expect(navigate).toHaveBeenCalledWith({ ...query, page: 1, search: "abc", include_zero: true });
    expect(hook.result.current.search).toBe("abc");
});

it("table state: a sort patch keeps the page reset rule", () => {
    const { Wrapper } = setup();
    const navigate = vi.fn();
    const hook = renderHook(() => useWarehouseStockTableState({ ...query, page: 2 }, navigate), { wrapper: Wrapper });
    act(() => hook.result.current.patch({ sortBy: "total_qty", sortOrder: "desc" }));
    expect(navigate).toHaveBeenCalledWith({ ...query, page: 1, sortBy: "total_qty", sortOrder: "desc" });
});

it("query keys isolate account, slug and every filter, under one root", () => {
    const a = warehouseStockQueries.list("acc-a", "pusat-sby", query);
    expect(a.queryKey[0]).toBe(WAREHOUSE_STOCK_QUERY_ROOT);
    expect(a.queryKey).not.toEqual(warehouseStockQueries.list("acc-b", "pusat-sby", query).queryKey);
    expect(a.queryKey).not.toEqual(warehouseStockQueries.list("acc-a", "produksi", query).queryKey);
    expect(a.queryKey).not.toEqual(warehouseStockQueries.list("acc-a", "pusat-sby", { ...query, item_type: "RM" }).queryKey);
    expect(a.queryKey).not.toEqual(warehouseStockQueries.list("acc-a", "pusat-sby", { ...query, period_month: "2026-10" }).queryKey);
    expect(a.staleTime).toBe(30_000);
});
