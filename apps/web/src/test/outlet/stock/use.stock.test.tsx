/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
vi.mock("@/features/outlet/stock/stock.service", () => ({ list: vi.fn(), detail: vi.fn() }));
import * as service from "@/features/outlet/stock/stock.service";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useOutletStockDetail, useOutletStockList } from "@/features/outlet/stock/use.stock";

const clients: QueryClient[] = [];
const user = (id: string, permissions: string[]) => ({ id, email: "reader@test.local", role: "staff", status: "ACTIVE" as const, permissions, is_system: false, profile: { first_name: "Reader", last_name: null, photo: null } });
function setup() {
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    clients.push(client);
    const Wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    return { store, Wrapper };
}
afterEach(() => { cleanup(); clients.splice(0).forEach((c) => c.clear()); vi.resetAllMocks(); });

const listQuery = { page: 1, take: 25, sortBy: "code" as const, sortOrder: "asc" as const };
const detailQuery = { include_zero: false, ...listQuery };

it("list does not fetch without outlet:stock:read", async () => {
    const { store, Wrapper } = setup();
    store.set(currentUserAtom, user("u1", ["outlet:read"]));
    const hook = renderHook(() => useOutletStockList(listQuery), { wrapper: Wrapper });
    await act(async () => { await hook.result.current.refetch(); });
    expect(service.list).not.toHaveBeenCalled();
});

it("list fetches with outlet:stock:read", async () => {
    const { store, Wrapper } = setup();
    vi.mocked(service.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 25 });
    store.set(currentUserAtom, user("u1", ["outlet:stock:read"]));
    renderHook(() => useOutletStockList(listQuery), { wrapper: Wrapper });
    await waitFor(() => expect(service.list).toHaveBeenCalledTimes(1));
});

it("detail respects the enabled flag even with permission", async () => {
    const { store, Wrapper } = setup();
    store.set(currentUserAtom, user("u1", ["outlet:stock:read"]));
    const hook = renderHook(() => useOutletStockDetail("toko-a", detailQuery, false), { wrapper: Wrapper });
    await act(async () => { await hook.result.current.refetch(); });
    expect(service.detail).not.toHaveBeenCalled();
});
