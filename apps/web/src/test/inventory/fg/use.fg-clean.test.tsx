/** @vitest-environment jsdom */
import { INVENTORY_FG_KEY } from "@/features/inventory/fg/fg.queries";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { notificationAtom, errorAtom } from "@/shared/store";
import { useActionInventoryFG } from "@/features/inventory/fg/use.fg";
import * as fgService from "@/features/inventory/fg/fg.service";

vi.mock("@/features/inventory/fg/fg.service", () => ({ clean: vi.fn() }));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

function setup() {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const store = createStore();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { ...renderHook(() => useActionInventoryFG(), { wrapper }), store, invalidate };
}

describe("FG trash clean", () => {
    it.each([
        { count: 5, skipped_count: 2, message: "5 produk dihapus permanen, 2 dipertahankan karena memiliki forecast Finalized atau riwayat pergerakan stok" },
        { count: 0, skipped_count: 2, message: "0 produk dihapus permanen, 2 dipertahankan karena memiliki forecast Finalized atau riwayat pergerakan stok" },
        { count: 5, skipped_count: 0, message: "5 produk dihapus permanen" },
    ])("reports purge $count and skipped $skipped_count", async ({ count, skipped_count, message }) => {
        vi.mocked(fgService.clean).mockResolvedValueOnce({ count, skipped_count });
        const { result, store, invalidate } = setup();
        await act(async () => { await result.current.clean.mutateAsync(); });
        expect(store.get(notificationAtom)).toMatchObject({ title: "Kosongkan Sampah", message });
        for (const namespace of [INVENTORY_FG_KEY, "forecast"]) {
            expect(invalidate).toHaveBeenCalledWith({ queryKey: [namespace], type: "all" });
        }
        expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["master.fg"], type: "all" });
    });

    it("reports errors without a success notification or cache invalidation", async () => {
        const error = new ApiClientError(500, "Gagal mengosongkan Sampah");
        vi.mocked(fgService.clean).mockRejectedValueOnce(error);
        const { result, store, invalidate } = setup();
        const initialNotification = store.get(notificationAtom);
        await act(async () => { await expect(result.current.clean.mutateAsync()).rejects.toBe(error); });
        expect(store.get(errorAtom)).toMatchObject({ message: error.message });
        expect(store.get(notificationAtom)).toEqual(initialNotification);
        expect(invalidate).not.toHaveBeenCalled();
    });
});
