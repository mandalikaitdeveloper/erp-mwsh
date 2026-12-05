/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import * as service from "@/features/warehouse/item-stock/disposal/disposal.service";
import { useDisposalDetail, useDisposalItemOptions, useDisposalList } from "@/features/warehouse/item-stock/disposal/use.disposal";
import { QueryItemStockDisposalSchema } from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
vi.mock("@/features/warehouse/item-stock/disposal/disposal.service", () => ({ list: vi.fn(), detail: vi.fn(), itemOptions: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const { itemStockFgRead: read, itemStockFgDispose: dispose, itemStockFgApproveDispose: approve } = PERMISSIONS.warehouse;
function setup(permissions: PermissionKey[]) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(currentUserAtom, { id: "u1", email: "a@b.com", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "Mika", last_name: null, photo: null } });
    return ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
}
const query = QueryItemStockDisposalSchema.parse({});

it("reads the list and the detail with read and the approve key only (an approver without the dispose key)", async () => {
    vi.mocked(service.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 25 });
    vi.mocked(service.detail).mockRejectedValue(new Error("x"));
    const wrapper = setup([read, approve]);
    renderHook(() => useDisposalList(query), { wrapper });
    renderHook(() => useDisposalDetail("dsp-1"), { wrapper });
    await waitFor(() => expect(service.list).toHaveBeenCalledWith(query));
    await waitFor(() => expect(service.detail).toHaveBeenCalledWith("dsp-1"));
});

it("sends no request without read, or without the dispose or the approve key", () => {
    renderHook(() => useDisposalList(query), { wrapper: setup([dispose]) });
    renderHook(() => useDisposalDetail("dsp-1"), { wrapper: setup([read]) });
    expect(service.list).not.toHaveBeenCalled();
    expect(service.detail).not.toHaveBeenCalled();
});

it("reads the item options only with the dispose key and a Gudang", async () => {
    vi.mocked(service.itemOptions).mockResolvedValue([]);
    renderHook(() => useDisposalItemOptions("", ""), { wrapper: setup([read, dispose]) });
    renderHook(() => useDisposalItemOptions("gfg-sby", "GOR"), { wrapper: setup([read, approve]) });
    expect(service.itemOptions).not.toHaveBeenCalled();
    renderHook(() => useDisposalItemOptions("gfg-sby", "GOR"), { wrapper: setup([read, dispose]) });
    await waitFor(() => expect(service.itemOptions).toHaveBeenCalledWith({ location_slug: "gfg-sby", search: "GOR", take: 25 }));
});
