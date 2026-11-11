/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { FG_BULK_STATUS_BLOCKED, type RequestFGBulkStatusDTO } from "@erp/shared/inventory/fg/fg.schema";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { readFGBulkStatusBlockedDetails, useActionInventoryFG } from "@/features/inventory/fg/use.fg";
import * as fgService from "@/features/inventory/fg/fg.service";

vi.mock("@/features/inventory/fg/fg.service", () => ({ changeBulkStatus: vi.fn() }));

const request: RequestFGBulkStatusDTO = { slugs: ["fg-01", "fg-04"], status: "FAVOURITE" };
const details = {
    blocked: [
        { slug: "fg-01", code: null, reason: "UNAVAILABLE" },
        { slug: "fg-04", code: "FG-04", reason: "PRODEV_OPEN_MEMBER" },
    ],
};

beforeEach(() => vi.resetAllMocks());

function setup() {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const store = createStore();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { ...renderHook(() => useActionInventoryFG(), { wrapper }), store, invalidate };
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
    for (const queryKey of [["inventory.fg"], ["master.fg"], ["forecast"]]) {
        expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
    }
});

test("keeps the structured conflict available to the form without reporting success", async () => {
    const error = new ApiClientError(409, "Status produk terpilih tidak dapat diubah", {
        code: FG_BULK_STATUS_BLOCKED,
        details,
    });
    vi.mocked(fgService.changeBulkStatus).mockRejectedValueOnce(error);
    const { result, store, invalidate } = setup();
    const initialNotification = store.get(notificationAtom);

    await act(async () => {
        await expect(result.current.changeBulkStatus.mutateAsync(request)).rejects.toBe(error);
    });

    expect(readFGBulkStatusBlockedDetails(error)).toEqual(details);
    expect(store.get(notificationAtom)).toEqual(initialNotification);
    expect(invalidate).not.toHaveBeenCalled();
});

test("ignores unexpected or malformed blocker details", () => {
    expect(readFGBulkStatusBlockedDetails(new ApiClientError(500, "Server error"))).toBeUndefined();
    expect(readFGBulkStatusBlockedDetails(new ApiClientError(409, "Conflict", { code: "OTHER", details }))).toBeUndefined();
    expect(readFGBulkStatusBlockedDetails(new ApiClientError(409, "Conflict", {
        code: FG_BULK_STATUS_BLOCKED,
        details: { blocked: [{ slug: "fg-04", code: null, reason: "PRODEV_OPEN_MEMBER" }] },
    }))).toBeUndefined();
});
