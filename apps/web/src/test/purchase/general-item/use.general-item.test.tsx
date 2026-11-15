/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { notificationAtom, errorAtom } from "@/shared/store";
import {
    useActionGeneralItem,
    useFormGeneralItem,
    useFormGeneralItemSuppliers,
    useGeneralItemSuppliers,
} from "@/features/purchase/general-item/use.general-item";
import * as service from "@/features/purchase/general-item/general-item.service";

vi.mock("@/features/purchase/general-item/general-item.service", () => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), updateStatus: vi.fn(),
    remove: vi.fn(), restore: vi.fn(), clean: vi.fn(), suppliers: vi.fn(), updateSuppliers: vi.fn(),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    useNavigate: () => vi.fn(),
    useSearch: () => ({}),
}));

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

const ROOT = { queryKey: ["purchase.general-item"], type: "all" };
const row = { slug: "kertas-a4", sku: "GEN-1", name: "Kertas A4", status: "ACTIVE" as const };

describe("useFormGeneralItem", () => {
    it("create sends the body once, toasts, and invalidates the root key with type all", async () => {
        vi.mocked(service.create).mockResolvedValueOnce(row as never);
        const { result, store, invalidate } = setup(() => useFormGeneralItem());
        const body = { sku: "GEN-1", name: "Kertas A4", unit: "RIM", category: null, status: "ACTIVE" as const };

        await act(() => result.current.create.mutateAsync(body));

        expect(vi.mocked(service.create).mock.calls).toEqual([[body]]);
        expect(store.get(notificationAtom)).toMatchObject({ message: "Barang umum ditambahkan." });
        expect(invalidate).toHaveBeenCalledWith(ROOT);
    });

    it("update sends slug and partial body", async () => {
        vi.mocked(service.update).mockResolvedValueOnce(row as never);
        const { result, store, invalidate } = setup(() => useFormGeneralItem());

        await act(() => result.current.update.mutateAsync({ slug: "kertas-a4", body: { name: "Kertas A3" } }));

        expect(vi.mocked(service.update).mock.calls).toEqual([["kertas-a4", { name: "Kertas A3" }]]);
        expect(store.get(notificationAtom)).toMatchObject({ message: "Barang umum diperbarui." });
        expect(invalidate).toHaveBeenCalledWith(ROOT);
    });

    it("keeps the ApiClientError for the form and invalidates nothing on a 409", async () => {
        const error = new ApiClientError(409, "dup", { code: "ITEM_SKU_TAKEN" });
        vi.mocked(service.create).mockRejectedValueOnce(error);
        const { result, invalidate } = setup(() => useFormGeneralItem());

        await act(async () => {
            await expect(result.current.create.mutateAsync({ sku: "GEN-1", name: "A", unit: "PCS", category: null, status: "ACTIVE" })).rejects.toBe(error);
        });

        expect(invalidate).not.toHaveBeenCalled();
    });
});

describe("useActionGeneralItem", () => {
    it("status change invalidates and toasts", async () => {
        vi.mocked(service.updateStatus).mockResolvedValueOnce(row as never);
        const { result, store, invalidate } = setup(() => useActionGeneralItem());

        await act(() => result.current.updateStatus.mutateAsync({ slug: "kertas-a4", body: { status: "DISCONTINUE" } }));

        expect(vi.mocked(service.updateStatus).mock.calls).toEqual([["kertas-a4", { status: "DISCONTINUE" }]]);
        expect(store.get(notificationAtom)).toMatchObject({ message: "Status barang umum diubah." });
        expect(invalidate).toHaveBeenCalledWith(ROOT);
    });

    it("trash, restore, and clean call the service and invalidate", async () => {
        vi.mocked(service.remove).mockResolvedValueOnce({ deleted: true } as never);
        vi.mocked(service.restore).mockResolvedValueOnce({ restored: true } as never);
        vi.mocked(service.clean).mockResolvedValueOnce({ deleted: 2 } as never);
        const { result, store, invalidate } = setup(() => useActionGeneralItem());

        await act(() => result.current.remove.mutateAsync("kertas-a4"));
        expect(store.get(notificationAtom)).toMatchObject({ message: "Barang umum dipindahkan ke Sampah." });
        await act(() => result.current.restore.mutateAsync("kertas-a4"));
        expect(store.get(notificationAtom)).toMatchObject({ message: "Barang umum dipulihkan." });
        await act(() => result.current.clean.mutateAsync());
        expect(store.get(notificationAtom)).toMatchObject({ message: "2 barang umum dihapus permanen dari Sampah." });

        expect(vi.mocked(service.remove).mock.calls).toEqual([["kertas-a4"]]);
        expect(vi.mocked(service.restore).mock.calls).toEqual([["kertas-a4"]]);
        expect(vi.mocked(service.clean).mock.calls).toEqual([[]]);
        expect(invalidate).toHaveBeenCalledTimes(3);
    });

    it("shows the Indonesian text of ITEM_NOT_FOUND and refreshes the list (404)", async () => {
        const error = new ApiClientError(404, "not found", { code: "ITEM_NOT_FOUND" });
        vi.mocked(service.remove).mockRejectedValueOnce(error);
        const { result, store, invalidate } = setup(() => useActionGeneralItem());

        await act(async () => { await expect(result.current.remove.mutateAsync("kertas-a4")).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Barang tidak ditemukan atau sudah ada di Sampah." });
        expect(invalidate).toHaveBeenCalledWith(ROOT);
    });

    it("uses the server message for an error without an item code", async () => {
        const error = new ApiClientError(403, "Forbidden", null);
        vi.mocked(service.restore).mockRejectedValueOnce(error);
        const { result, store } = setup(() => useActionGeneralItem());

        await act(async () => { await expect(result.current.restore.mutateAsync("kertas-a4")).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Forbidden" });
    });
});

describe("general item suppliers (IM26)", () => {
    it("reads nothing without a slug (skipToken) and reads the rows with one", async () => {
        vi.mocked(service.suppliers).mockResolvedValue({ slug: "kertas-a4", suppliers: [] });
        const idle = setup(() => useGeneralItemSuppliers(undefined));
        expect(idle.result.current.isFetching).toBe(false);
        expect(service.suppliers).not.toHaveBeenCalled();

        const active = setup(() => useGeneralItemSuppliers("kertas-a4"));
        await waitFor(() => expect(active.result.current.data).toEqual({ slug: "kertas-a4", suppliers: [] }));
        expect(vi.mocked(service.suppliers).mock.calls).toEqual([["kertas-a4"]]);
    });

    it("save replaces the rows, toasts, and invalidates the root key", async () => {
        vi.mocked(service.updateSuppliers).mockResolvedValueOnce({ slug: "kertas-a4", suppliers: [] });
        const { result, store, invalidate } = setup(() => useFormGeneralItemSuppliers());
        const body = { suppliers: [{ supplier_slug: "sup-a", unit_price: 1000, currency: "IDR" as const, is_preferred: true }] };

        await act(() => result.current.mutateAsync({ slug: "kertas-a4", body }));

        expect(vi.mocked(service.updateSuppliers).mock.calls).toEqual([["kertas-a4", body]]);
        expect(store.get(notificationAtom)).toMatchObject({ message: "Supplier dan harga disimpan." });
        expect(invalidate).toHaveBeenCalledWith(ROOT);
    });
});
