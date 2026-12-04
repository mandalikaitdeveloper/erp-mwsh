/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ResponseItemStockCardSchema } from "@erp/shared/warehouse/item-stock/stock/stock.schema";

vi.mock("@/features/warehouse/item-stock/card/card.service", () => ({
    card: vi.fn(),
}));

import * as cardService from "@/features/warehouse/item-stock/card/card.service";
import { useItemStockCard, useItemStockCardTableState } from "@/features/warehouse/item-stock/card/use.card";
import { ItemStockCardSearchSchema } from "@/features/warehouse/item-stock/card/card-state";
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
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    clients.push(client);
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}>
            <QueryClientProvider client={client}>{children}</QueryClientProvider>
        </Provider>
    );
    return { store, client, Wrapper };
}
afterEach(() => {
    cleanup();
    clients.splice(0).forEach((c) => c.clear());
    vi.resetAllMocks();
});

const FG_READ = "warehouse:item-stock:fg:read";
const RM_READ = "warehouse:item-stock:rm:read";
const ITEM_ID = "00000000-0000-4000-8000-000000000001";
const query = { stock_condition: "GOOD" as const, period_month: "2026-12", period_month_to: "2026-12", page: 1, take: 25 };
const answer = ResponseItemStockCardSchema.parse({
    item: { id: ITEM_ID, sku: "GOR-30", name: "Gor" },
    locations: [{ slug: "gfg-sby", name: "Gudang FG Surabaya" }],
    location: { slug: "gfg-sby", name: "Gudang FG Surabaya" },
    stock_condition: "GOOD",
    period_month: "2026-12",
    period_month_to: "2026-12",
    summary: { opening_qty: 10, in_qty: 5, out_qty: 0, closing_qty: 15 },
    items: [],
    total: 0,
    page: 1,
    take: 25,
});

describe("item stock card READ (BR16)", () => {
    it("does not fetch the FG card without warehouse:item-stock:fg:read", async () => {
        const { store, Wrapper } = setup();
        store.set(currentUserAtom, user("u1", [RM_READ]));
        const hook = renderHook(() => useItemStockCard("fg", ITEM_ID, query), { wrapper: Wrapper });
        await act(async () => {
            await hook.result.current.refetch();
        });
        expect(cardService.card).not.toHaveBeenCalled();
    });

    it("does not fetch the card before the user loads", async () => {
        const { Wrapper } = setup();
        const hook = renderHook(() => useItemStockCard("fg", ITEM_ID, query), { wrapper: Wrapper });
        await act(async () => {
            await hook.result.current.refetch();
        });
        expect(cardService.card).not.toHaveBeenCalled();
    });

    it("fetches the FG card once with the FG read key, the item id, and the query", async () => {
        const { store, Wrapper } = setup();
        vi.mocked(cardService.card).mockResolvedValue(answer);
        store.set(currentUserAtom, user("u1", [FG_READ]));
        const hook = renderHook(() => useItemStockCard("fg", ITEM_ID, query), { wrapper: Wrapper });
        await waitFor(() => expect(hook.result.current.data).toEqual(answer));
        expect(vi.mocked(cardService.card).mock.calls).toEqual([["fg", ITEM_ID, query]]);
    });

    it("gates the RM card on the RM read key, not the FG key", async () => {
        const { store, Wrapper } = setup();
        vi.mocked(cardService.card).mockResolvedValue(answer);
        store.set(currentUserAtom, user("u1", [FG_READ]));
        const denied = renderHook(() => useItemStockCard("rm", ITEM_ID, query), { wrapper: Wrapper });
        await act(async () => {
            await denied.result.current.refetch();
        });
        expect(cardService.card).not.toHaveBeenCalled();

        store.set(currentUserAtom, user("u1", [RM_READ]));
        renderHook(() => useItemStockCard("rm", ITEM_ID, query), { wrapper: Wrapper });
        await waitFor(() => expect(cardService.card).toHaveBeenCalledTimes(1));
        expect(vi.mocked(cardService.card).mock.calls).toEqual([["rm", ITEM_ID, query]]);
    });
});

describe("item stock card table state (FD04)", () => {
    const search = ItemStockCardSearchSchema.parse({ location_slug: "gfg-sby", period_month: "2026-11", page: 3 });

    it("a filter patch resets the page to 1 and keeps the other fields", () => {
        const { Wrapper } = setup();
        const navigate = vi.fn();
        const hook = renderHook(() => useItemStockCardTableState(search, navigate), { wrapper: Wrapper });
        act(() => hook.result.current.patch({ stock_condition: "REJECT" }));
        expect(navigate.mock.calls).toEqual([[{ ...search, page: 1, stock_condition: "REJECT" }]]);
    });

    it("a pager patch keeps the page it names", () => {
        const { Wrapper } = setup();
        const navigate = vi.fn();
        const hook = renderHook(() => useItemStockCardTableState(search, navigate), { wrapper: Wrapper });
        act(() => hook.result.current.patch({ page: 4 }));
        expect(navigate.mock.calls).toEqual([[{ ...search, page: 4 }]]);
    });

    it("a cleared value leaves no key in the next search", () => {
        const { Wrapper } = setup();
        const navigate = vi.fn();
        const hook = renderHook(() => useItemStockCardTableState(search, navigate), { wrapper: Wrapper });
        act(() => hook.result.current.patch({ location_slug: undefined }));
        expect(navigate).toHaveBeenCalledTimes(1);
        expect(navigate.mock.calls[0]?.[0]).not.toHaveProperty("location_slug");
        expect(navigate.mock.calls[0]?.[0]).toMatchObject({ page: 1, period_month: "2026-11" });
    });
});
