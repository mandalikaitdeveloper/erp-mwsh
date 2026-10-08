/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
vi.mock("@/features/outlet/view/view.service", () => ({ grid: vi.fn() }));
import * as service from "@/features/outlet/view/view.service";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useOutletView } from "@/features/outlet/view/use.view";
const clients: QueryClient[] = [];
const query = { month: 4, year: 2026, page: 1, take: 25 };
const user = (id: string, permissions: string[]) => ({ id, email: "reader@test.local", role: "staff", status: "ACTIVE" as const, permissions, is_system: false, profile: { first_name: "Reader", last_name: null, photo: null } });
function setup() {
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    clients.push(client);
    const Wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    return { store, client, Wrapper };
}
afterEach(() => { cleanup(); clients.splice(0).forEach((client) => client.clear()); vi.resetAllMocks(); });
it("upload-only or missing user cannot fetch even through manual refetch", async () => {
    const { store, Wrapper } = setup();
    const hook = renderHook(() => useOutletView("SALES", query), { wrapper: Wrapper });
    await act(async () => { await hook.result.current.refetch(); });
    act(() => store.set(currentUserAtom, user("uploader", ["outlet:sales:upload"])));
    await act(async () => { await hook.result.current.refetch(); });
    expect(service.grid).not.toHaveBeenCalled();
});
it("account change fetches independent cache and keeps kind boundary", async () => {
    const { store, client, Wrapper } = setup();
    vi.mocked(service.grid).mockResolvedValue({ kind: "SALES", ...query, query, has_data: false, revision: null, columns: [], rows: [], total: 0, page_column_totals: {}, filtered_total_quantity: 0, outlet_options: [], product_options: [] });
    store.set(currentUserAtom, user("reader-a", ["outlet:sales:read"]));
    renderHook(() => useOutletView("SALES", query), { wrapper: Wrapper });
    await waitFor(() => expect(service.grid).toHaveBeenCalledTimes(1));
    act(() => store.set(currentUserAtom, user("reader-b", ["outlet:sales:read"])));
    await waitFor(() => expect(service.grid).toHaveBeenCalledTimes(2));
    expect(client.getQueryCache().findAll({ queryKey: ["outlet-view"] })).toHaveLength(2);
});
