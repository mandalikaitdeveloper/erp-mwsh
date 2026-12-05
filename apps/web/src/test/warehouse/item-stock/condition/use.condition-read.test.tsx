/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import * as service from "@/features/warehouse/item-stock/condition/condition.service";
import { useConditionDetail, useConditionList } from "@/features/warehouse/item-stock/condition/use.condition";
import { QueryItemStockConditionSchema } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
vi.mock("@/features/warehouse/item-stock/condition/condition.service", () => ({ list: vi.fn(), detail: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const { itemStockFgRead: read, itemStockFgReject: reject, itemStockFgReturn: returnKey } = PERMISSIONS.warehouse;
function setup(permissions: PermissionKey[]) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(currentUserAtom, { id: "u1", email: "a@b.com", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "Mika", last_name: null, photo: null } });
    return ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
}
const query = QueryItemStockConditionSchema.parse({});

it.each([[reject], [returnKey]])("reads the list and the detail with read and the key %s", async (key) => {
    vi.mocked(service.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 25 });
    vi.mocked(service.detail).mockRejectedValue(new Error("x"));
    const wrapper = setup([read, key]);
    renderHook(() => useConditionList(query), { wrapper });
    renderHook(() => useConditionDetail("irj-1"), { wrapper });
    await waitFor(() => expect(service.list).toHaveBeenCalledWith(query));
    await waitFor(() => expect(service.detail).toHaveBeenCalledWith("irj-1"));
});

it("sends no request without read, or without the reject or the return key", () => {
    renderHook(() => useConditionList(query), { wrapper: setup([reject]) });
    renderHook(() => useConditionDetail("irj-1"), { wrapper: setup([read]) });
    renderHook(() => useConditionDetail(""), { wrapper: setup([read, reject]) });
    expect(service.list).not.toHaveBeenCalled();
    expect(service.detail).not.toHaveBeenCalled();
});
