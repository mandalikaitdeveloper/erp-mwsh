/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import * as service from "@/features/warehouse/stock/disposal/disposal.service";
import { useDisposalDetail, useDisposalItemOptions, useDisposalList } from "@/features/warehouse/stock/disposal/use.disposal";
import { QueryItemStockDisposalSchema } from "@erp/shared/warehouse/stock/disposal/disposal.schema";
vi.mock("@/features/warehouse/stock/disposal/disposal.service", () => ({ list: vi.fn(), detail: vi.fn(), itemOptions: vi.fn() }));
const { itemStockRmRead, itemStockRmDispose, itemStockRmApproveDispose } = PERMISSIONS.warehouse;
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
    await waitFor(() => expect(service.list).toHaveBeenCalledWith("fg", query));
    await waitFor(() => expect(service.detail).toHaveBeenCalledWith("fg", "dsp-1"));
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
    await waitFor(() => expect(service.itemOptions).toHaveBeenCalledWith("fg", { location_slug: "gfg-sby", search: "GOR", take: 25 }));
});

// S4-2c: the RM reads use the RM keys and the RM route; an FG key alone never opens an RM read.
it("reads the RM list, the document, and the item options with the RM keys and the rm type", async () => {
    vi.mocked(service.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 25 });
    vi.mocked(service.detail).mockRejectedValue(new Error("x"));
    vi.mocked(service.itemOptions).mockResolvedValue([]);
    const wrapper = setup([itemStockRmRead, itemStockRmApproveDispose]);
    renderHook(() => useDisposalList(query, "rm"), { wrapper });
    renderHook(() => useDisposalDetail("dsp-1", "rm"), { wrapper });
    await waitFor(() => expect(service.list).toHaveBeenCalledWith("rm", query));
    await waitFor(() => expect(service.detail).toHaveBeenCalledWith("rm", "dsp-1"));
    renderHook(() => useDisposalItemOptions("gudang-qc", "KA", "rm"), { wrapper: setup([itemStockRmRead, itemStockRmApproveDispose]) });
    expect(service.itemOptions).not.toHaveBeenCalled();
    renderHook(() => useDisposalItemOptions("gudang-qc", "KA", "rm"), { wrapper: setup([itemStockRmRead, itemStockRmDispose]) });
    await waitFor(() => expect(service.itemOptions).toHaveBeenCalledWith("rm", { location_slug: "gudang-qc", search: "KA", take: 25 }));
});

it("sends no RM request with the FG keys only", () => {
    const wrapper = setup([read, dispose, approve]);
    renderHook(() => useDisposalList(query, "rm"), { wrapper });
    renderHook(() => useDisposalDetail("dsp-1", "rm"), { wrapper });
    renderHook(() => useDisposalItemOptions("gudang-qc", "", "rm"), { wrapper });
    expect(service.list).not.toHaveBeenCalled();
    expect(service.detail).not.toHaveBeenCalled();
    expect(service.itemOptions).not.toHaveBeenCalled();
});
