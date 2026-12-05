/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { currentUserAtom } from "@/features/auth/auth.store";
import * as service from "@/features/warehouse/item-stock/outlet-return/outlet-return.service";
import { useOutletReturnOutletOptions } from "@/features/warehouse/item-stock/outlet-return/use.outlet-return";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
vi.mock("@/features/warehouse/item-stock/outlet-return/outlet-return.service", () => ({ list: vi.fn(), detail: vi.fn(), create: vi.fn(), reverse: vi.fn(), upload: vi.fn(), download: vi.fn(), outletOptions: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
const { itemStockFgRead: read, itemStockFgOutletReturn: outletReturn } = PERMISSIONS.warehouse;
function setup(permissions: PermissionKey[]) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(currentUserAtom, { id: "u1", email: "a@b.com", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "Mika", last_name: null, photo: null } });
    return ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
}
it("loads the outlets of the chosen Gudang", async () => {
    vi.mocked(service.outletOptions).mockResolvedValue([{ slug: "out-bdg", code: "OUT-BDG", name: "Outlet Bandung" }]);
    const { result } = renderHook(() => useOutletReturnOutletOptions("gfg-sby"), { wrapper: setup([read, outletReturn]) });
    await waitFor(() => expect(result.current.data).toEqual([{ slug: "out-bdg", code: "OUT-BDG", name: "Outlet Bandung" }]));
    expect(vi.mocked(service.outletOptions).mock.calls).toEqual([["gfg-sby"]]);
});
it("sends no request before a Gudang is chosen", () => {
    renderHook(() => useOutletReturnOutletOptions(""), { wrapper: setup([read, outletReturn]) });
    expect(service.outletOptions).not.toHaveBeenCalled();
});
it("sends no request without the outlet return key", () => {
    renderHook(() => useOutletReturnOutletOptions("gfg-sby"), { wrapper: setup([read]) });
    expect(service.outletOptions).not.toHaveBeenCalled();
});
