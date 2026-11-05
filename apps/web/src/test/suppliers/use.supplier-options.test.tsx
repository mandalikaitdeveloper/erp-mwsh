/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({
    has: (key: string) => permissionState.permissions.has(key),
    hasAny: (keys: string[]) => keys.some((key) => permissionState.permissions.has(key)),
    hasAll: (keys: string[]) => keys.every((key) => permissionState.permissions.has(key)),
}) }));
vi.mock("@/features/suppliers/supplier.service", () => ({ list: vi.fn() }));
vi.mock("@/features/suppliers/fragrance/fragrance.service", () => ({ list: vi.fn() }));

import * as supplierService from "@/features/suppliers/supplier.service";
import * as fragranceService from "@/features/suppliers/fragrance/fragrance.service";
import { useReadableSupplierOptions } from "@/features/suppliers/use.supplier-options";

const supplierListMock = vi.mocked(supplierService.list);
const fragranceListMock = vi.mocked(fragranceService.list);

const row = (slug: string, name: string) => ({
    slug, name, currency: "IDR" as const, country: "ID",
});
const page = (items: ReturnType<typeof row>[]) => ({ items, total: items.length, page: 1, take: 100 });

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

afterEach(() => {
    permissionState.permissions.clear();
    vi.clearAllMocks();
});

describe("useReadableSupplierOptions", () => {
    it("lists fragrance suppliers for an account with supplier:fragrance:read only", async () => {
        permissionState.permissions.add("supplier:fragrance:read");
        fragranceListMock.mockResolvedValue(page([row("ffo-a", "Fragrance A")]) as never);
        const { result } = renderHook(() => useReadableSupplierOptions(), { wrapper });
        await waitFor(() => expect(result.current.suppliers).toHaveLength(1));
        expect(result.current.suppliers[0]).toMatchObject({ slug: "ffo-a", name: "Fragrance A" });
        expect(supplierListMock).not.toHaveBeenCalled();
        expect(fragranceListMock).toHaveBeenCalledTimes(1);
    });

    it("merges general and fragrance suppliers when the account holds both keys", async () => {
        permissionState.permissions.add("supplier:read");
        permissionState.permissions.add("supplier:fragrance:read");
        supplierListMock.mockResolvedValue(page([row("gen-a", "General A")]) as never);
        fragranceListMock.mockResolvedValue(page([row("ffo-a", "Fragrance A")]) as never);
        const { result } = renderHook(() => useReadableSupplierOptions(), { wrapper });
        await waitFor(() => expect(result.current.suppliers).toHaveLength(2));
        expect(result.current.suppliers.map((o) => o.slug)).toEqual(["gen-a", "ffo-a"]);
    });

    it("passes the search term to both lists", async () => {
        permissionState.permissions.add("supplier:read");
        permissionState.permissions.add("supplier:fragrance:read");
        supplierListMock.mockResolvedValue(page([]) as never);
        fragranceListMock.mockResolvedValue(page([]) as never);
        renderHook(() => useReadableSupplierOptions({ search: "rose", take: 50 }), { wrapper });
        await waitFor(() => expect(fragranceListMock).toHaveBeenCalledTimes(1));
        expect(supplierListMock).toHaveBeenCalledWith({ take: 50, search: "rose" });
        expect(fragranceListMock).toHaveBeenCalledWith({ take: 50, search: "rose" });
    });

    it("fetches nothing without a supplier read key", async () => {
        const { result } = renderHook(() => useReadableSupplierOptions(), { wrapper });
        expect(result.current.suppliers).toEqual([]);
        expect(supplierListMock).not.toHaveBeenCalled();
        expect(fragranceListMock).not.toHaveBeenCalled();
    });
});
