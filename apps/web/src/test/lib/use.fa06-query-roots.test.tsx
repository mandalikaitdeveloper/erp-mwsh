/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

vi.mock("@/features/item/fg/fg.service", () => ({ create: vi.fn() }));
vi.mock("@/features/item/rm/rm.service", () => ({ create: vi.fn() }));
vi.mock("@/features/master/unit/unit.service", () => ({ list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), deleteUnit: vi.fn(), bulkDelete: vi.fn() }));
vi.mock("@/features/master/size/size.service", () => ({ list: vi.fn() }));
vi.mock("@/features/master/fg-category/fg-category.service", () => ({ list: vi.fn() }));
vi.mock("@/features/master/rm-category/rm-category.service", () => ({ list: vi.fn() }));
vi.mock("@/features/inventory/fg/sheet/sheet.service", () => ({ resyncOne: vi.fn(), resyncFailed: vi.fn(), resyncAll: vi.fn(), getResyncAllStatus: vi.fn() }));
vi.mock("@/features/inventory/rm/sheet/sheet.service", () => ({ resyncOne: vi.fn(), resyncFailed: vi.fn(), resyncAll: vi.fn(), getResyncAllStatus: vi.fn() }));
vi.mock("@/features/suppliers/sheet/sheet.service", () => ({ resyncOne: vi.fn(), resyncFailed: vi.fn(), resyncAll: vi.fn(), getResyncAllStatus: vi.fn() }));
vi.mock("@/features/suppliers/fragrance/sheet/sheet.service", () => ({ resyncOne: vi.fn(), resyncFailed: vi.fn(), resyncAll: vi.fn(), getResyncAllStatus: vi.fn() }));

import * as itemFgService from "@/features/item/fg/fg.service";
import * as itemRmService from "@/features/item/rm/rm.service";
import * as unitService from "@/features/master/unit/unit.service";
import * as sizeService from "@/features/master/size/size.service";
import * as fgCategoryService from "@/features/master/fg-category/fg-category.service";
import * as rmCategoryService from "@/features/master/rm-category/rm-category.service";
import * as fgSheetService from "@/features/inventory/fg/sheet/sheet.service";
import * as rmSheetService from "@/features/inventory/rm/sheet/sheet.service";
import * as supplierSheetService from "@/features/suppliers/sheet/sheet.service";
import * as fragranceSheetService from "@/features/suppliers/fragrance/sheet/sheet.service";
import { INVENTORY_UNIT_KEY, UNIT_PICKER_KEY } from "@/features/master/unit/unit.queries";
import { SIZE_PICKER_KEY } from "@/features/master/size/size.queries";
import { FG_CATEGORY_PICKER_KEY } from "@/features/master/fg-category/fg-category.queries";
import { RM_CATEGORY_PICKER_KEY } from "@/features/master/rm-category/rm-category.queries";
import { INVENTORY_FG_SHEET_KEY } from "@/features/inventory/fg/sheet/sheet.queries";
import { INVENTORY_RM_SHEET_KEY } from "@/features/inventory/rm/sheet/sheet.queries";
import { SUPPLIER_SHEET_KEY } from "@/features/suppliers/sheet/sheet.queries";
import { FRAGRANCE_SUPPLIER_SHEET_KEY } from "@/features/suppliers/fragrance/sheet/sheet.queries";
import { useFormFgItem } from "@/features/item/fg/use.fg";
import { useFormRmItem } from "@/features/item/rm/use.rm";
import { useInventoryUnit } from "@/features/master/unit/use.unit";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useFGCategorySelector } from "@/features/master/fg-category/use.fg-category-picker";
import { useRMCategorySelector } from "@/features/master/rm-category/use.rm-category";
import { useFGResyncAll } from "@/features/inventory/fg/sheet/use.sheet";
import { useRMResyncAll } from "@/features/inventory/rm/sheet/use.sheet";
import { useSupplierResyncAll } from "@/features/suppliers/sheet/use.sheet";
import { useFragranceResyncAll } from "@/features/suppliers/fragrance/sheet/use.sheet";

const makeWrapper = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { qc, wrapper };
};

const page = { items: [], meta: { page: 1, take: 100, total: 0, totalPages: 0 } };

afterEach(() => vi.clearAllMocks());

// AC43: each hook mounts with the key of its factory, so a save invalidates it through the root constant.
describe("hooks use the key and the function of their factory", () => {
    it.each([
        ["unit picker", UNIT_PICKER_KEY, () => vi.mocked(unitService.list), () => useUnitSelector()],
        ["size picker", SIZE_PICKER_KEY, () => vi.mocked(sizeService.list), () => useSizeSelector()],
        ["fg category picker", FG_CATEGORY_PICKER_KEY, () => vi.mocked(fgCategoryService.list), () => useFGCategorySelector()],
        ["rm category picker", RM_CATEGORY_PICKER_KEY, () => vi.mocked(rmCategoryService.list), () => useRMCategorySelector()],
    ] as const)("%s", async (_name, root, service, hook) => {
        service().mockResolvedValue(page as never);
        const { qc, wrapper } = makeWrapper();
        renderHook(() => void hook(), { wrapper });
        await waitFor(() => expect(service()).toHaveBeenCalledTimes(1));
        expect(qc.getQueryCache().findAll({ queryKey: [root] })).toHaveLength(1);
    });

    it.each([
        ["fg sheet", INVENTORY_FG_SHEET_KEY, () => vi.mocked(fgSheetService.getResyncAllStatus), () => useFGResyncAll(true)],
        ["rm sheet", INVENTORY_RM_SHEET_KEY, () => vi.mocked(rmSheetService.getResyncAllStatus), () => useRMResyncAll(true)],
        ["supplier sheet", SUPPLIER_SHEET_KEY, () => vi.mocked(supplierSheetService.getResyncAllStatus), () => useSupplierResyncAll(true)],
        ["fragrance sheet", FRAGRANCE_SUPPLIER_SHEET_KEY, () => vi.mocked(fragranceSheetService.getResyncAllStatus), () => useFragranceResyncAll(true)],
    ] as const)("%s status", async (_name, root, service, hook) => {
        service().mockResolvedValue({ state: "completed" } as never);
        const { qc, wrapper } = makeWrapper();
        renderHook(() => void hook(), { wrapper });
        await waitFor(() => expect(service()).toHaveBeenCalledTimes(1));
        expect(qc.getQueryCache().findAll({ queryKey: [root, "resyncAllStatus"] })).toHaveLength(1);
    });

    it("unit hook: the list query holds the list key and the detail query stays inactive", async () => {
        vi.mocked(unitService.list).mockResolvedValue(page as never);
        const { qc, wrapper } = makeWrapper();
        renderHook(() => useInventoryUnit({ take: 10 } as never), { wrapper });
        await waitFor(() => expect(unitService.list).toHaveBeenCalledTimes(1));
        expect(qc.getQueryCache().find({ queryKey: [INVENTORY_UNIT_KEY, { take: 10 }] })).toBeDefined();
        expect(unitService.detail).not.toHaveBeenCalled();
    });

    it("unit hook: the detail query holds the id key and the list query stays inactive", async () => {
        vi.mocked(unitService.detail).mockResolvedValue({ id: 5 } as never);
        const { qc, wrapper } = makeWrapper();
        renderHook(() => useInventoryUnit(undefined, 5), { wrapper });
        await waitFor(() => expect(unitService.detail).toHaveBeenCalledWith(5));
        expect(qc.getQueryCache().find({ queryKey: [INVENTORY_UNIT_KEY, 5] })).toBeDefined();
        expect(unitService.list).not.toHaveBeenCalled();
    });
});

// AC43: a write hook refreshes a mounted picker through the owner root. The test runs the hook (mocked service) and
// waits for the picker service to run again; it never calls `invalidateQueries` itself.
describe("write hooks refresh the mounted pickers after success", () => {
    const item = { id: "i-1", sku: "SKU-1" };

    it("an FG item save refetches the unit picker and the size picker", async () => {
        vi.mocked(unitService.list).mockResolvedValue(page as never);
        vi.mocked(sizeService.list).mockResolvedValue(page as never);
        vi.mocked(itemFgService.create).mockResolvedValue(item as never);
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => ({ units: useUnitSelector(), sizes: useSizeSelector(), form: useFormFgItem() }), { wrapper });
        await waitFor(() => expect(unitService.list).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(sizeService.list).toHaveBeenCalledTimes(1));

        await act(async () => {
            await result.current.form.create.mutateAsync({} as never);
        });

        await waitFor(() => expect(unitService.list).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(sizeService.list).toHaveBeenCalledTimes(2));
        expect(rmCategoryService.list).not.toHaveBeenCalled();
    });

    it("an RM item save refetches the unit picker only", async () => {
        vi.mocked(unitService.list).mockResolvedValue(page as never);
        vi.mocked(sizeService.list).mockResolvedValue(page as never);
        vi.mocked(itemRmService.create).mockResolvedValue(item as never);
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => ({ units: useUnitSelector(), sizes: useSizeSelector(), form: useFormRmItem() }), { wrapper });
        await waitFor(() => expect(unitService.list).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(sizeService.list).toHaveBeenCalledTimes(1));

        await act(async () => {
            await result.current.form.create.mutateAsync({} as never);
        });

        await waitFor(() => expect(unitService.list).toHaveBeenCalledTimes(2));
        expect(sizeService.list).toHaveBeenCalledTimes(1);
    });
});
