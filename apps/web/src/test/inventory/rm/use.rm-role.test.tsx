/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { notificationAtom, errorAtom } from "@/shared/store";
import { useActionRMRole } from "@/features/inventory/rm/use.rm";
import * as rmService from "@/features/inventory/rm/rm.service";

vi.mock("@/features/inventory/rm/rm.service", () => ({ addFgRole: vi.fn(), removeFgRole: vi.fn() }));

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
    return { ...renderHook(() => useActionRMRole(), { wrapper }), store, invalidate };
}

const answer = { slug: "fo-rose", sku: "RM-1", name: "FO Rose", status: "ACTIVE" as const, roles: ["RM" as const, "FG" as const] };
const BOTH_ROOTS = [["inventory.fg"], ["inventory.rm"], ["inventory", "issuance", "rm"], ["forecast-rm"]];

describe("useActionRMRole.addFgRole", () => {
    it("calls addFgRole once, names the role in the toast, and refreshes both menus (IM20)", async () => {
        vi.mocked(rmService.addFgRole).mockResolvedValueOnce(answer);
        const { result, store, invalidate } = setup();

        await act(() => result.current.addFgRole.mutateAsync({ slug: "fo-rose", body: { size: 30, gender: "UNISEX" } }));

        expect(vi.mocked(rmService.addFgRole).mock.calls).toEqual([["fo-rose", { size: 30, gender: "UNISEX" }]]);
        expect(store.get(notificationAtom)).toMatchObject({ message: "Peran FG ditambahkan." });
        for (const queryKey of BOTH_ROOTS) expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
    });

    it("maps ITEM_FRACTIONAL_OBLIGATION to its Indonesian text and invalidates nothing", async () => {
        const error = new ApiClientError(409, "x", { code: "ITEM_FRACTIONAL_OBLIGATION" });
        vi.mocked(rmService.addFgRole).mockRejectedValueOnce(error);
        const { result, store, invalidate } = setup();

        await act(async () => { await expect(result.current.addFgRole.mutateAsync({ slug: "fo-rose", body: { size: 30, gender: "UNISEX" } })).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Peran FG tidak bisa ditambahkan: ada kewajiban dengan jumlah pecahan." });
        expect(invalidate).not.toHaveBeenCalled();
    });

    it("refreshes the lists on ITEM_NOT_FOUND (404 → toast and list refresh)", async () => {
        vi.mocked(rmService.addFgRole).mockRejectedValueOnce(new ApiClientError(404, "x", { code: "ITEM_NOT_FOUND" }));
        const { result, invalidate } = setup();

        await act(async () => { await result.current.addFgRole.mutateAsync({ slug: "fo-rose", body: { size: 30, gender: "UNISEX" } }).catch(() => undefined); });

        for (const queryKey of BOTH_ROOTS) expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
    });
});

describe("useActionRMRole.removeFgRole", () => {
    it("calls removeFgRole once, says the role is removed, and refreshes both menus", async () => {
        vi.mocked(rmService.removeFgRole).mockResolvedValueOnce({ ...answer, roles: ["RM"] });
        const { result, store, invalidate } = setup();

        await act(() => result.current.removeFgRole.mutateAsync("fo-rose"));

        expect(vi.mocked(rmService.removeFgRole).mock.calls).toEqual([["fo-rose"]]);
        expect(store.get(notificationAtom)).toMatchObject({ message: "Peran FG dihapus." });
        for (const queryKey of BOTH_ROOTS) expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
    });

    it("names the FG role in the ITEM_ROLE_IN_USE text", async () => {
        vi.mocked(rmService.removeFgRole).mockRejectedValueOnce(new ApiClientError(409, "x", { code: "ITEM_ROLE_IN_USE", details: { reason: "OPEN_QC" } }));
        const { result, store } = setup();

        await act(async () => { await result.current.removeFgRole.mutateAsync("fo-rose").catch(() => undefined); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Peran FG masih dipakai di PO, Work Order, resep, atau QC. Peran tidak bisa dihapus." });
    });
});
