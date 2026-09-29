// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ResponseSupplierDTO } from "@erp/shared/suppliers/supplier.schema";
import type { PurchaseOrderCategory } from "@/features/purchase/po/po-permissions";

const supplierListMock = vi.fn();
const fragranceListMock = vi.fn();

vi.mock("@/features/suppliers/supplier.service", () => ({
    list: (...args: unknown[]) => supplierListMock(...args),
}));
vi.mock("@/features/suppliers/fragrance/fragrance.service", () => ({
    list: (...args: unknown[]) => fragranceListMock(...args),
}));

import { usePurchaseOrderSupplierOptions } from "@/features/purchase/po/use.po-supplier-options";

const supplier: ResponseSupplierDTO = {
    slug: "supplier-a",
    code: "SUP-A",
    name: "Supplier A",
    addresses: null,
    country: null,
    phone: null,
    source: "LOCAL",
    currency: "IDR",
    updated_by: null,
    deleted_at: null,
    created_at: new Date("2026-01-01T00:00:00.000Z"),
    updated_at: new Date("2026-01-01T00:00:00.000Z"),
};

function makeWrapper(queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 0 } },
})) {
    return ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
}

describe("usePurchaseOrderSupplierOptions", () => {
    beforeEach(() => {
        supplierListMock.mockReset();
        fragranceListMock.mockReset();
    });

    test.each(["LOCAL", "IMPORT"] as const)("uses supplier master with source %s", async (category) => {
        supplierListMock.mockResolvedValue({ items: [{ ...supplier, source: category }], total: 1, page: 1, take: 50 });
        const { result } = renderHook(() => usePurchaseOrderSupplierOptions(category, "scent"), { wrapper: makeWrapper() });

        await waitFor(() => expect(result.current.options).toHaveLength(1));

        expect(supplierListMock).toHaveBeenCalledWith({
            take: 50,
            search: "scent",
            trash: false,
            sortBy: "name",
            sortOrder: "asc",
            source: category,
        });
        expect(fragranceListMock).not.toHaveBeenCalled();
        expect(result.current.options[0]).toMatchObject({ slug: "supplier-a", is_fragrance: false, source: category });
    });

    test("uses fragrance master without source and presents fragrance identity", async () => {
        fragranceListMock.mockResolvedValue({ items: [supplier], total: 1, page: 1, take: 50 });
        const { result } = renderHook(() => usePurchaseOrderSupplierOptions("FRAGRANCE"), { wrapper: makeWrapper() });

        await waitFor(() => expect(result.current.options).toHaveLength(1));

        expect(fragranceListMock).toHaveBeenCalledWith({ take: 50, search: undefined, trash: false, sortBy: "name", sortOrder: "asc" });
        expect(supplierListMock).not.toHaveBeenCalled();
        expect(result.current.options[0]).toMatchObject({ slug: "supplier-a", is_fragrance: true });
    });

    test("refetch only calls the active family after category changes", async () => {
        supplierListMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 50 });
        fragranceListMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 50 });
        const { result, rerender } = renderHook(
            ({ category }) => usePurchaseOrderSupplierOptions(category),
            { initialProps: { category: "LOCAL" as PurchaseOrderCategory }, wrapper: makeWrapper() },
        );
        await waitFor(() => expect(supplierListMock).toHaveBeenCalledTimes(1));

        rerender({ category: "FRAGRANCE" });
        await waitFor(() => expect(fragranceListMock).toHaveBeenCalledTimes(1));
        supplierListMock.mockClear();
        fragranceListMock.mockClear();

        await act(async () => { await result.current.refetch(); });

        expect(fragranceListMock).toHaveBeenCalledTimes(1);
        expect(supplierListMock).not.toHaveBeenCalled();
    });

    test("keeps source and search in distinct supplier cache keys", async () => {
        supplierListMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 50 });
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 60_000 } } });
        const wrapper = makeWrapper(queryClient);
        const { rerender } = renderHook(
            ({ category, search }) => usePurchaseOrderSupplierOptions(category, search),
            { initialProps: { category: "LOCAL" as PurchaseOrderCategory, search: "alpha" }, wrapper },
        );
        await waitFor(() => expect(supplierListMock).toHaveBeenCalledTimes(1));
        rerender({ category: "IMPORT", search: "beta" });
        await waitFor(() => expect(supplierListMock).toHaveBeenCalledTimes(2));

        const keys = queryClient.getQueryCache().getAll().map((query) => query.queryKey);
        expect(keys).toContainEqual(["suppliers", expect.objectContaining({ source: "LOCAL", search: "alpha" })]);
        expect(keys).toContainEqual(["suppliers", expect.objectContaining({ source: "IMPORT", search: "beta" })]);
    });

    test("does not mount or manually refetch either master without the capability bundle", async () => {
        const { result } = renderHook(() => usePurchaseOrderSupplierOptions("LOCAL", undefined, false), { wrapper: makeWrapper() });

        await act(async () => { await result.current.refetch(); });

        expect(supplierListMock).not.toHaveBeenCalled();
        expect(fragranceListMock).not.toHaveBeenCalled();
    });

    test("exposes master permission errors and allows retry", async () => {
        supplierListMock.mockRejectedValueOnce(new Error("forbidden")).mockResolvedValueOnce({
            items: [supplier], total: 1, page: 1, take: 50,
        });
        const { result } = renderHook(() => usePurchaseOrderSupplierOptions("LOCAL"), { wrapper: makeWrapper() });

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.error).toBeInstanceOf(Error);
        await act(async () => { await result.current.refetch(); });

        await waitFor(() => expect(result.current.options).toHaveLength(1));
        expect(supplierListMock).toHaveBeenCalledTimes(2);
    });
});
