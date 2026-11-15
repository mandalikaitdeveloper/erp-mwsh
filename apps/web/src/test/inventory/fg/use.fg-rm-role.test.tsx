/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { notificationAtom, errorAtom } from "@/shared/store";
import { useActionFGRole } from "@/features/inventory/fg/use.fg";
import * as fgService from "@/features/inventory/fg/fg.service";

vi.mock("@/features/inventory/fg/fg.service", () => ({ addRmRole: vi.fn(), removeRmRole: vi.fn() }));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

function setup() {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } });
    const store = createStore();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { ...renderHook(() => useActionFGRole(), { wrapper }), store, invalidate };
}

const answer = { slug: "fg-a", sku: "FG-A", name: "Produk A", status: "ACTIVE" as const, roles: ["FG" as const, "RM" as const] };
const BOTH_ROOTS = [["inventory.fg"], ["inventory.rm"], ["inventory", "issuance", "rm"], ["forecast-rm"]];

describe("useActionFGRole.addRmRole", () => {
    it("calls addRmRole once, names the role in the toast, and refreshes both menus (IM20)", async () => {
        vi.mocked(fgService.addRmRole).mockResolvedValueOnce(answer);
        const { result, store, invalidate } = setup();

        await act(() => result.current.addRmRole.mutateAsync({ slug: "fg-a", body: { min_stock: 5 } }));

        expect(vi.mocked(fgService.addRmRole).mock.calls).toEqual([["fg-a", { min_stock: 5 }]]);
        expect(store.get(notificationAtom)).toMatchObject({ message: "Peran RM ditambahkan." });
        for (const queryKey of BOTH_ROOTS) expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
    });

    it("shows the Indonesian text of ITEM_ROLE_FORBIDDEN and invalidates nothing", async () => {
        const error = new ApiClientError(403, "forbidden", { code: "ITEM_ROLE_FORBIDDEN" });
        vi.mocked(fgService.addRmRole).mockRejectedValueOnce(error);
        const { result, store, invalidate } = setup();

        await act(async () => { await expect(result.current.addRmRole.mutateAsync({ slug: "fg-a", body: {} })).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Anda tidak punya akses untuk mengubah barang ini di kedua menu." });
        expect(invalidate).not.toHaveBeenCalled();
    });

    it("refreshes the lists on ITEM_NOT_FOUND (404 → toast and list refresh)", async () => {
        const error = new ApiClientError(404, "not found", { code: "ITEM_NOT_FOUND" });
        vi.mocked(fgService.addRmRole).mockRejectedValueOnce(error);
        const { result, store, invalidate } = setup();

        await act(async () => { await expect(result.current.addRmRole.mutateAsync({ slug: "fg-a", body: {} })).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Barang tidak ditemukan atau sudah ada di Sampah." });
        for (const queryKey of BOTH_ROOTS) expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
    });

    it("falls back to the server message for an error that is not an item code", async () => {
        vi.mocked(fgService.addRmRole).mockRejectedValueOnce(new ApiClientError(500, "Server error"));
        const { result, store } = setup();

        await act(async () => { await result.current.addRmRole.mutateAsync({ slug: "fg-a", body: {} }).catch(() => undefined); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Server error" });
    });
});

describe("useActionFGRole.removeRmRole", () => {
    it("calls removeRmRole once, says the role is removed, and refreshes both menus", async () => {
        vi.mocked(fgService.removeRmRole).mockResolvedValueOnce({ ...answer, roles: ["FG"] });
        const { result, store, invalidate } = setup();

        await act(() => result.current.removeRmRole.mutateAsync("fg-a"));

        expect(vi.mocked(fgService.removeRmRole).mock.calls).toEqual([["fg-a"]]);
        expect(store.get(notificationAtom)).toMatchObject({ message: "Peran RM dihapus." });
        for (const queryKey of BOTH_ROOTS) expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
    });

    it.each([
        ["ITEM_LAST_ROLE", 409, "Peran terakhir tidak bisa dihapus. Pindahkan barang ke Sampah."],
        ["ITEM_ROLE_IN_USE", 409, "Peran RM masih dipakai di PO, Work Order, resep, atau QC. Peran tidak bisa dihapus."],
    ])("maps %s to its Indonesian text", async (code, status, message) => {
        vi.mocked(fgService.removeRmRole).mockRejectedValueOnce(new ApiClientError(status, "server", { code }));
        const { result, store } = setup();

        await act(async () => { await result.current.removeRmRole.mutateAsync("fg-a").catch(() => undefined); });

        expect(store.get(errorAtom)).toMatchObject({ message });
    });
});
