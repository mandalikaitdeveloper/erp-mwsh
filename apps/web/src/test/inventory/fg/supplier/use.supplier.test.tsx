/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { notificationAtom, errorAtom } from "@/shared/store";
import { useFgSuppliers, useFormFgSuppliers } from "@/features/inventory/fg/supplier/use.supplier";
import * as service from "@/features/inventory/fg/supplier/supplier.service";

vi.mock("@/features/inventory/fg/supplier/supplier.service", () => ({ suppliers: vi.fn(), updateSuppliers: vi.fn() }));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

function setup<T>(hook: () => T) {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } });
    const store = createStore();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { ...renderHook(hook, { wrapper }), store, invalidate };
}

const body = { suppliers: [{ supplier_slug: "sup-a", unit_price: 1000, currency: "IDR" as const, is_preferred: true }] };

describe("useFgSuppliers", () => {
    it("fetches only when a slug is set (skipToken)", async () => {
        vi.mocked(service.suppliers).mockResolvedValue({ slug: "fg-a", suppliers: [] });
        setup(() => useFgSuppliers(undefined));
        expect(service.suppliers).not.toHaveBeenCalled();

        const active = setup(() => useFgSuppliers("fg-a"));
        await waitFor(() => expect(active.result.current.data).toEqual({ slug: "fg-a", suppliers: [] }));
        expect(vi.mocked(service.suppliers).mock.calls).toEqual([["fg-a"]]);
    });
});

describe("useFormFgSuppliers", () => {
    it("PUTs once, toasts, and invalidates the supplier root and the FG root with type all", async () => {
        vi.mocked(service.updateSuppliers).mockResolvedValueOnce({ slug: "fg-a", suppliers: [] });
        const { result, store, invalidate } = setup(() => useFormFgSuppliers());

        await act(() => result.current.mutateAsync({ slug: "fg-a", body }));

        expect(vi.mocked(service.updateSuppliers).mock.calls).toEqual([["fg-a", body]]);
        expect(store.get(notificationAtom)).toMatchObject({ message: "Supplier dan harga disimpan." });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["inventory.fg.supplier"], type: "all" });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["inventory.fg"], type: "all" });
    });

    it("keeps the ApiClientError for the form and invalidates nothing (422 with details)", async () => {
        const error = new ApiClientError(422, "invalid", { details: [{ path: ["suppliers", 0, "unit_price"], message: "Harga tidak valid" }] });
        vi.mocked(service.updateSuppliers).mockRejectedValueOnce(error);
        const { result, invalidate, store } = setup(() => useFormFgSuppliers());

        await act(async () => { await expect(result.current.mutateAsync({ slug: "fg-a", body })).rejects.toBe(error); });

        expect(invalidate).not.toHaveBeenCalled();
        expect(store.get(errorAtom)).toMatchObject({ message: "" });
    });

    it("refreshes the lists on a 404 so a trashed item disappears", async () => {
        const error = new ApiClientError(404, "not found", { code: "ITEM_NOT_FOUND" });
        vi.mocked(service.updateSuppliers).mockRejectedValueOnce(error);
        const { result, invalidate, store } = setup(() => useFormFgSuppliers());

        await act(async () => { await expect(result.current.mutateAsync({ slug: "fg-a", body })).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Barang tidak ditemukan atau sudah ada di Sampah." });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["inventory.fg"], type: "all" });
    });
});
