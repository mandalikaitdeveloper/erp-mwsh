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
    [INVENTORY_FG_KEY],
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
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["master.fg"], type: "all" });
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["forecast-rm"], type: "all" });
}

describe("FG trash delete", () => {
    it("names the paired RM in the toast and invalidates FG and RM keys", async () => {
        vi.mocked(fgService.softDelete).mockResolvedValueOnce({
            slug: "fg-a",
            paired_rm: { slug: "rm-a", barcode: "RM-001", name: "Bibit Mawar" },
        });
        const { result, store, invalidate } = setup();
        await act(async () => { await result.current.remove.mutateAsync({ slug: "fg-a" }); });
        expect(store.get(notificationAtom)).toMatchObject({
            title: "Hapus FG",
            message: 'Produk dipindah ke trash. RM pasangan "Bibit Mawar" ikut dipindah ke trash.',
        });
        expectKeysInvalidated(invalidate);
    });

    it("keeps the plain toast when no paired RM moved", async () => {
        vi.mocked(fgService.softDelete).mockResolvedValueOnce({ slug: "fg-a", paired_rm: null });
        const { result, store, invalidate } = setup();
        await act(async () => { await result.current.remove.mutateAsync({ slug: "fg-a" }); });
        expect(store.get(notificationAtom)).toMatchObject({ title: "Hapus FG", message: "Produk dipindah ke trash" });
        expectKeysInvalidated(invalidate);
    });

    it("passes the option to the service and names the released RM in the toast (README TD4)", async () => {
        vi.mocked(fgService.softDelete).mockResolvedValueOnce({
            slug: "fg-a", paired_rm: null, released_rm: { slug: "rm-a", barcode: "FG-A", name: "Bibit Mawar" },
        });
        const { result, store } = setup();

        await act(async () => { await result.current.remove.mutateAsync({ slug: "fg-a", trashPairedRm: false }); });

        expect(vi.mocked(fgService.softDelete).mock.calls).toEqual([["fg-a", { trashPairedRm: false }]]);
        expect(store.get(notificationAtom)).toMatchObject({
            title: "Hapus FG",
            message: 'Produk dipindah ke trash. RM pasangan "Bibit Mawar" tetap aktif dan dilepas dari produk ini.',
        });
    });

    it("shows the server message on a 409 and invalidates nothing", async () => {
        const message = 'RM pasangan "Bibit Mawar" dipakai di resep FG lain: FG-B. Hapus RM dari resep itu dulu.';
        const error = new ApiClientError(409, message);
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
