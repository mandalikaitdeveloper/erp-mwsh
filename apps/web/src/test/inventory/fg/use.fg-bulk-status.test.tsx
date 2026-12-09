/** @vitest-environment jsdom */
import { INVENTORY_FG_KEY } from "@/features/inventory/fg/fg.queries";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { FG_BULK_STATUS_BLOCKED, type QueryFGDTO, type RequestFGBulkStatusDTO } from "@erp/shared/inventory/fg/fg.schema";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { readFGBulkStatusBlockedDetails, useActionInventoryFG, useInventoryFG } from "@/features/inventory/fg/use.fg";
import { inventoryFgQueries } from "@/features/inventory/fg/fg.queries";
import * as fgService from "@/features/inventory/fg/fg.service";
import { fgGroupingFixture } from "./fg-grouping-fixture";

vi.mock("@/features/inventory/fg/fg.service", () => ({
    list: vi.fn(),
    changeStatus: vi.fn(),
    changeBulkStatus: vi.fn(),
    bulkForecast: vi.fn(),
}));

const request: RequestFGBulkStatusDTO = { slugs: ["fg-01", "fg-04"], status: "FAVOURITE" };
const product = { ...fgGroupingFixture(), slug: request.slugs[0] };
const otherProduct = { ...fgGroupingFixture(), slug: "fg-02" };
const initialList = { items: [product, otherProduct], total: 2, page: 1, take: 25 };
const details = {
    blocked: [
        { slug: "fg-01", code: null, reason: "UNAVAILABLE" },
        { slug: "fg-04", code: "FG-04", reason: "PRODEV_OPEN_MEMBER" },
    ],
};

beforeEach(() => vi.resetAllMocks());

function setup(params?: QueryFGDTO) {
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
    });
    if (params) client.setQueryData(inventoryFgQueries.list(params).queryKey, initialList);
    const store = createStore();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    const action = renderHook(() => useActionInventoryFG(), { wrapper });
    const list = renderHook(() => useInventoryFG(params), { wrapper });
    return { ...action, list: list.result, store, invalidate };
}

function holdListRefetch() {
    let resolve = (_data: fgService.FGListResult) => {};
    const promise = new Promise<fgService.FGListResult>((done) => { resolve = done; });
    vi.mocked(fgService.list).mockReturnValueOnce(promise);
    return resolve;
}

test.each([
    [2, "2 produk diubah ke Favorit"],
    [0, "Semua produk terpilih sudah berstatus Favorit"],
] as const)("reports %s changes and refreshes the existing status queries", async (changed_count, message) => {
    vi.mocked(fgService.changeBulkStatus).mockResolvedValueOnce({ changed_count });
    const { result, store, invalidate } = setup();

    await act(async () => {
        await result.current.changeBulkStatus.mutateAsync(request);
    });

    expect(vi.mocked(fgService.changeBulkStatus).mock.calls).toEqual([[request]]);
    expect(store.get(notificationAtom)).toMatchObject({ title: "Ubah Status Produk", message });
    for (const queryKey of [[INVENTORY_FG_KEY], ["forecast"]]) {
        expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
    }
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["master.fg"], type: "all" });
});

test("shows a confirmed row status while the list is revalidating", async () => {
    const updated = { ...product, status: "FAVOURITE" } as const;
    vi.mocked(fgService.changeStatus).mockResolvedValueOnce(updated);
    const finishRefetch = holdListRefetch();
    const { result, list } = setup({ exclude_status: "DISCONTINUE" });

    try {
        await act(() => result.current.changeStatus.mutateAsync({ slug: product.slug, status: updated.status }));

        await waitFor(() => expect(list.current.isFetching).toBe(true));
        expect(list.current.isLoading).toBe(false);
        expect(list.current.fgs?.items).toEqual([updated, otherProduct]);
    } finally {
        await act(async () => finishRefetch({ ...initialList, items: [updated, otherProduct] }));
    }
});

test("removes a confirmed bulk status change from a list that excludes it", async () => {
    vi.mocked(fgService.changeBulkStatus).mockResolvedValueOnce({ changed_count: 1 });
    const finishRefetch = holdListRefetch();
    const { result, list } = setup({ exclude_status: "DISCONTINUE" });
    const reconciled = { ...initialList, items: [otherProduct], total: 1 };

    try {
        await act(() => result.current.changeBulkStatus.mutateAsync({
            slugs: [product.slug],
            status: "DISCONTINUE",
        }));

        await waitFor(() => expect(list.current.isFetching).toBe(true));
        expect(list.current.isLoading).toBe(false);
        expect(list.current.fgs?.items).toEqual([otherProduct]);
    } finally {
        await act(async () => finishRefetch(reconciled));
    }
    await waitFor(() => expect(list.current.fgs).toEqual(reconciled));
});

test.each([1, 0])("shows Others immediately only when the API confirms all requested rows (%s)", async (affected) => {
    vi.mocked(fgService.bulkForecast).mockResolvedValueOnce({ affected });
    const finishRefetch = holdListRefetch();
    const { result, list } = setup({});
    const updated = { ...product, is_others: affected === 1 };
    const reconciled = affected === 1
        ? { ...initialList, items: [updated, otherProduct] }
        : { ...initialList, items: [otherProduct], total: 1 };

    try {
        await act(() => result.current.bulkForecast.mutateAsync({ slugs: [product.slug], is_others: true }));

        await waitFor(() => expect(list.current.isFetching).toBe(true));
        expect(list.current.isLoading).toBe(false);
        expect(list.current.fgs?.items).toEqual([updated, otherProduct]);
    } finally {
        await act(async () => finishRefetch(reconciled));
    }
    await waitFor(() => expect(list.current.fgs).toEqual(reconciled));
});

test("keeps the structured conflict available to the form without reporting success", async () => {
    const error = new ApiClientError(409, "Status produk terpilih tidak dapat diubah", {
        code: FG_BULK_STATUS_BLOCKED,
        details,
    });
    vi.mocked(fgService.changeBulkStatus).mockRejectedValueOnce(error);
    const { result, list, store, invalidate } = setup({});
    const initialNotification = store.get(notificationAtom);

    await act(async () => {
        await expect(result.current.changeBulkStatus.mutateAsync(request)).rejects.toBe(error);
    });

    expect(readFGBulkStatusBlockedDetails(error)).toEqual(details);
    expect(store.get(notificationAtom)).toEqual(initialNotification);
    expect(invalidate).not.toHaveBeenCalled();
    expect(list.current.fgs).toEqual(initialList);
});

test("ignores unexpected or malformed blocker details", () => {
    expect(readFGBulkStatusBlockedDetails(new ApiClientError(500, "Server error"))).toBeUndefined();
    expect(readFGBulkStatusBlockedDetails(new ApiClientError(409, "Conflict", { code: "OTHER", details }))).toBeUndefined();
    expect(readFGBulkStatusBlockedDetails(new ApiClientError(409, "Conflict", {
        code: FG_BULK_STATUS_BLOCKED,
        details: { blocked: [{ slug: "fg-04", code: null, reason: "PRODEV_OPEN_MEMBER" }] },
    }))).toBeUndefined();
});
