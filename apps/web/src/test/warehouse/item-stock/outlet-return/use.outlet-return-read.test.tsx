/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import * as service from "@/features/warehouse/item-stock/outlet-return/outlet-return.service";
import { useOutletReturnDetail, useOutletReturnList } from "@/features/warehouse/item-stock/outlet-return/use.outlet-return";
import { QueryItemStockOutletReturnSchema } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
vi.mock("@/features/warehouse/item-stock/outlet-return/outlet-return.service", () => ({ list: vi.fn(), detail: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const { itemStockFgRead: read, itemStockFgOutletReturn: outletReturn } = PERMISSIONS.warehouse;
function setup(permissions: PermissionKey[]) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(currentUserAtom, { id: "u1", email: "a@b.com", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "Mika", last_name: null, photo: null } });
    return ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
}
const query = QueryItemStockOutletReturnSchema.parse({});

it("reads the list and the detail with read and the outlet return key", async () => {
    vi.mocked(service.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 25 });
    vi.mocked(service.detail).mockRejectedValue(new Error("x"));
    const wrapper = setup([read, outletReturn]);
    renderHook(() => useOutletReturnList(query), { wrapper });
    renderHook(() => useOutletReturnDetail("rtn-1"), { wrapper });
    await waitFor(() => expect(service.list).toHaveBeenCalledWith(query));
    await waitFor(() => expect(service.detail).toHaveBeenCalledWith("rtn-1"));
});

it("sends no request without read or without the outlet return key, or without a slug", () => {
    renderHook(() => useOutletReturnList(query), { wrapper: setup([outletReturn]) });
    renderHook(() => useOutletReturnDetail("rtn-1"), { wrapper: setup([read]) });
    renderHook(() => useOutletReturnDetail(""), { wrapper: setup([read, outletReturn]) });
    expect(service.list).not.toHaveBeenCalled();
    expect(service.detail).not.toHaveBeenCalled();
});
