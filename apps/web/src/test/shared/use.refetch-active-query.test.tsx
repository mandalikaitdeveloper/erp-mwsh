/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

// Each service keeps its real exports; only list/detail are replaced.
vi.mock("@/features/forecast/recipe/recipe.service", async (importOriginal) => ({ ...(await importOriginal<object>()), list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/inventory/fg/stock/reject/reject.service", async (importOriginal) => ({ ...(await importOriginal<object>()), list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/inventory/fg/fg.service", async (importOriginal) => ({ ...(await importOriginal<object>()), list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/inventory/rm/rm.service", async (importOriginal) => ({ ...(await importOriginal<object>()), list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/master/charge-category/charge-category.service", async (importOriginal) => ({ ...(await importOriginal<object>()), list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/master/unit/unit.service", async (importOriginal) => ({ ...(await importOriginal<object>()), list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/outlet/outlet.service", async (importOriginal) => ({ ...(await importOriginal<object>()), list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/suppliers/fragrance/fragrance.service", async (importOriginal) => ({ ...(await importOriginal<object>()), list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/suppliers/supplier.service", async (importOriginal) => ({ ...(await importOriginal<object>()), list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/warehouse/warehouse.service", async (importOriginal) => ({ ...(await importOriginal<object>()), list: vi.fn(), detail: vi.fn() }));

import * as recipeService from "@/features/forecast/recipe/recipe.service";
import * as rejectService from "@/features/inventory/fg/stock/reject/reject.service";
import * as fgService from "@/features/inventory/fg/fg.service";
import * as rmService from "@/features/inventory/rm/rm.service";
import * as chargeCategoryService from "@/features/master/charge-category/charge-category.service";
import * as unitService from "@/features/master/unit/unit.service";
import * as outletService from "@/features/outlet/outlet.service";
import * as fragranceService from "@/features/suppliers/fragrance/fragrance.service";
import * as supplierService from "@/features/suppliers/supplier.service";
import * as warehouseService from "@/features/warehouse/warehouse.service";
import { useRecipe } from "@/features/forecast/recipe/use.recipe";
import { useRejectFG } from "@/features/inventory/fg/stock/reject/use.reject";
import { useInventoryFG } from "@/features/inventory/fg/use.fg";
import { useInventoryRM } from "@/features/inventory/rm/use.rm";
import { useChargeCategory } from "@/features/master/charge-category/use.charge-category";
import { useInventoryUnit } from "@/features/master/unit/use.unit";
import { useOutlet } from "@/features/outlet/use.outlet";
import { useFragrance } from "@/features/suppliers/fragrance/use.fragrance";
import { useSupplier } from "@/features/suppliers/use.supplier";
import { useWarehouse } from "@/features/warehouse/use.warehouse";

type Service = { list: unknown; detail: unknown };
type HookResult = { isError: boolean; isFetching: boolean; refetch: () => Promise<unknown> };

const page = { items: [], total: 0, page: 1, take: 25, query: { page: 1, take: 25 } };

function setup() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    return { qc, wrapper };
}

function errorQueries(qc: QueryClient) {
    return qc.getQueryCache().getAll().filter((q) => q.state.status === "error").map((q) => q.queryKey);
}

const cases: Array<[string, Service, () => HookResult]> = [
    ["useRecipe", recipeService, () => useRecipe({ page: 1 })],
    ["useRejectFG", rejectService, () => useRejectFG({ page: 1, take: 25 } as never)],
    ["useInventoryFG", fgService, () => useInventoryFG({ page: 1, take: 25 } as never)],
    ["useInventoryRM", rmService, () => useInventoryRM({ page: 1, take: 25 } as never)],
    ["useChargeCategory", chargeCategoryService, () => useChargeCategory({ page: 1, take: 25 } as never)],
    ["useInventoryUnit", unitService, () => useInventoryUnit({ take: 25 })],
    ["useOutlet", outletService, () => useOutlet({ page: 1, take: 25 } as never)],
    ["useFragrance", fragranceService, () => useFragrance({ page: 1, take: 25 } as never)],
    ["useSupplier", supplierService, () => useSupplier({ page: 1, take: 25 } as never)],
    ["useWarehouse", warehouseService, () => useWarehouse({ page: 1, take: 25 } as never)],
];

afterEach(() => {
    vi.clearAllMocks();
});

describe("refetch touches only the active query", () => {
    it.each(cases)("%s in list mode refetches only the list", async (_name, service, useHook) => {
        const list = service.list as Mock;
        const detail = service.detail as Mock;
        list.mockResolvedValue(page);
        const { qc, wrapper } = setup();
        const { result } = renderHook(useHook, { wrapper });
        await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(result.current.isFetching).toBe(false));

        await act(async () => {
            await result.current.refetch();
        });

        expect(list).toHaveBeenCalledTimes(2);
        expect(detail).not.toHaveBeenCalled();
        expect(result.current.isError).toBe(false);
        expect(errorQueries(qc)).toEqual([]);
    });

    it("useInventoryFG in detail mode refetches only the detail and returns it", async () => {
        const list = vi.mocked(fgService.list);
        const detail = vi.mocked(fgService.detail);
        const fg = { slug: "fg-a", name: "FG A" };
        detail.mockResolvedValue(fg as never);
        const { qc, wrapper } = setup();
        const { result } = renderHook(() => useInventoryFG(undefined, "fg-a"), { wrapper });
        await waitFor(() => expect(result.current.fg).toEqual(fg));

        let returned: unknown;
        await act(async () => {
            returned = await result.current.refetch();
        });

        expect(returned).toEqual(fg);
        expect(detail).toHaveBeenCalledTimes(2);
        expect(list).not.toHaveBeenCalled();
        expect(result.current.isError).toBe(false);
        expect(errorQueries(qc)).toEqual([]);
    });
});
