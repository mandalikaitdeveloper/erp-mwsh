/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { notificationAtom, errorAtom } from "@/shared/store";
import { useActionInventoryFG } from "@/features/inventory/fg/use.fg";
import * as fgService from "@/features/inventory/fg/fg.service";
import { fgGroupingFixture } from "./fg-grouping-fixture";

vi.mock("@/features/inventory/fg/fg.service", () => ({ softDelete: vi.fn(), restore: vi.fn() }));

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

const FG_AND_RM_KEYS = [
    ["inventory.fg"],
    ["master.fg"],
    ["forecast"],
    ["inventory.rm"],
    ["inventory", "issuance", "rm"],
];

// `forecast-rm` refreshes through `invalidateRecipeBom` and keeps the run status
// (src/test/forecast/rm/use.source-cache.test.tsx), so no blanket key call is allowed here.
function expectKeysInvalidated(invalidate: ReturnType<typeof setup>["invalidate"]) {
    for (const queryKey of FG_AND_RM_KEYS) {
        expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
    }
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["forecast-rm"], type: "all" });
}

describe("FG trash delete", () => {
    it("moves the item to Trash with one service call, no option, and invalidates the FG and RM keys (IM5, IM20)", async () => {
        vi.mocked(fgService.softDelete).mockResolvedValueOnce({ slug: "fg-a" });
        const { result, store, invalidate } = setup();
        await act(async () => { await result.current.remove.mutateAsync({ slug: "fg-a" }); });
        expect(vi.mocked(fgService.softDelete).mock.calls).toEqual([["fg-a"]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Hapus FG", message: "Produk dipindah ke trash" });
        expectKeysInvalidated(invalidate);
    });

    it("shows the server message on a 409 and invalidates nothing", async () => {
        const message = "Barang masih menjadi anggota Prodev yang belum selesai.";
        const error = new ApiClientError(409, message, { code: "PRODEV_OPEN_MEMBER" });
        vi.mocked(fgService.softDelete).mockRejectedValueOnce(error);
        const { result, store, invalidate } = setup();
        const initialNotification = store.get(notificationAtom);
        await act(async () => { await expect(result.current.remove.mutateAsync({ slug: "fg-a" })).rejects.toBe(error); });
        expect(store.get(errorAtom)).toMatchObject({ message });
        expect(store.get(notificationAtom)).toEqual(initialNotification);
        expect(invalidate).not.toHaveBeenCalled();
    });
});

describe("FG trash restore", () => {
    it("invalidates FG and RM keys", async () => {
        vi.mocked(fgService.restore).mockResolvedValueOnce(fgGroupingFixture());
        const { result, store, invalidate } = setup();
        await act(async () => { await result.current.restore.mutateAsync("fg-a"); });
        expect(store.get(notificationAtom)).toMatchObject({ title: "Restore FG", message: "Produk dipulihkan" });
        expectKeysInvalidated(invalidate);
    });
});
