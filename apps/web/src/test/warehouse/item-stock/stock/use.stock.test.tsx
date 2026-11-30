/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";

vi.mock("@/features/warehouse/item-stock/stock/stock.service", () => ({
    list: vi.fn(),
    summary: vi.fn(),
    locations: vi.fn(),
    adjust: vi.fn(),
    reportCsv: vi.fn(),
    report: vi.fn(),
    summaryReportCsv: vi.fn(),
    summaryReport: vi.fn(),
}));

import * as service from "@/features/warehouse/item-stock/stock/stock.service";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/stock/stock.queries";
import {
    useFormItemStockAdjust,
    useItemStockList,
    useItemStockTableState,
} from "@/features/warehouse/item-stock/stock/use.stock";
import { toItemStockAdjustRequest, type ItemStockAdjustFormValues } from "@/features/warehouse/item-stock/stock/stock.schema";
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

const query = { page: 1, take: 25, sortBy: "sku" as const, sortOrder: "asc" as const };
const FG_READ = "warehouse:item-stock:fg:read";
const RM_READ = "warehouse:item-stock:rm:read";
const ITEM_ID = "00000000-0000-4000-8000-000000000001";
const formValues: ItemStockAdjustFormValues = {
    item_id: ITEM_ID,
    location_slug: "gfg-sby",
    period_month: "2026-11",
    mode: "IN",
    qty: "3",
    reason: "Hitung ulang",
};
const adjustAnswer = (replayed: boolean) => ({
    movement: {
        id: 7,
        item_id: ITEM_ID,
        location_slug: "gfg-sby",
        period_month: "2026-11",
        movement_type: "IN" as const,
        qty: 3,
        qty_before: 10,
        qty_after: 13,
    },
    replayed,
});

describe("item stock list READ", () => {
    it("does not fetch the FG list without warehouse:item-stock:fg:read", async () => {
        const { store, Wrapper } = setup();
        store.set(currentUserAtom, user("u1", [RM_READ]));
        const hook = renderHook(() => useItemStockList("fg", query), { wrapper: Wrapper });
        await act(async () => {
            await hook.result.current.refetch();
        });
        expect(service.list).not.toHaveBeenCalled();
    });

    it("fetches the FG list with the FG read key and the query", async () => {
        const { store, Wrapper } = setup();
        vi.mocked(service.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 25, locations: [], period_month: "2026-11" });
        store.set(currentUserAtom, user("u1", [FG_READ]));
        renderHook(() => useItemStockList("fg", query), { wrapper: Wrapper });
        await waitFor(() => expect(service.list).toHaveBeenCalledTimes(1));
        expect(service.list).toHaveBeenCalledWith("fg", query);
    });
});

// The key policy (one key per payload, FS10) is tested with the Adjust panel: stock-adjust-panel.test.tsx.
describe("item stock adjust WRITE", () => {
    it("sends the body it gets, treats a replay answer (200, replayed true) as a success, and invalidates the item stock keys", async () => {
        const { store, client, Wrapper } = setup();
        store.set(currentUserAtom, user("u1", [FG_READ]));
        const spy = vi.spyOn(client, "invalidateQueries");
        vi.mocked(service.adjust).mockResolvedValue(adjustAnswer(true));
        const hook = renderHook(() => useFormItemStockAdjust("fg"), { wrapper: Wrapper });
        const body = toItemStockAdjustRequest(formValues, "00000000-0000-4000-8000-0000000000aa");
        let answer: Awaited<ReturnType<typeof hook.result.current.mutateAsync>> | undefined;
        await act(async () => {
            answer = await hook.result.current.mutateAsync(body);
        });
        expect(vi.mocked(service.adjust).mock.calls).toEqual([["fg", body]]);
        expect(answer?.replayed).toBe(true);
        expect(spy).toHaveBeenCalledWith({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
    });
});

describe("item stock table state", () => {
    it("a filter patch resets the page to 1 and keeps the other fields", () => {
        const { Wrapper } = setup();
        const navigate = vi.fn();
        const hook = renderHook(() => useItemStockTableState({ ...query, page: 3, search: "abc" }, navigate), { wrapper: Wrapper });
        act(() => hook.result.current.patch({ stock_condition: "REJECT" }));
        expect(navigate).toHaveBeenCalledWith({ ...query, page: 1, search: "abc", stock_condition: "REJECT" });
    });
});
