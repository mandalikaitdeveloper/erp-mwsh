/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { useActionInventoryFG, useFormInventoryFG } from "@/features/inventory/fg/use.fg";
import { useActionInventoryRM, useFormInventoryRM } from "@/features/inventory/rm/use.rm";
import { useFGImportActions } from "@/features/inventory/fg/import/use.import";
import { useRMImportActions } from "@/features/inventory/rm/import/use.import";
import * as fgService from "@/features/inventory/fg/fg.service";
import * as rmService from "@/features/inventory/rm/rm.service";
import { fgGroupingFixture } from "./fg/fg-grouping-fixture";

vi.mock("@/features/inventory/fg/fg.service", () => ({
    create: vi.fn(), update: vi.fn(), changeStatus: vi.fn(), changeBulkStatus: vi.fn(), softDelete: vi.fn(),
    restore: vi.fn(), clean: vi.fn(), bulkForecast: vi.fn(),
}));
vi.mock("@/features/inventory/rm/rm.service", () => ({
    create: vi.fn(), update: vi.fn(), changeStatus: vi.fn(), softDelete: vi.fn(), restore: vi.fn(),
    hardDelete: vi.fn(), clean: vi.fn(), bulkForecast: vi.fn(),
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

function setup<T>(useHook: () => T) {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } });
    const store = createStore();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { ...renderHook(useHook, { wrapper }), invalidate };
}

type Invalidate = ReturnType<typeof setup>["invalidate"];

// IM20: a dual-role item is one row in both menus, so every item mutation refreshes both roots.
function expectBothRoots(invalidate: Invalidate) {
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["inventory.fg"], type: "all" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["inventory.rm"], type: "all" });
}

const rmItem = { slug: "fo-rose", sku: "RM-1", name: "FO Rose", status: "ACTIVE", roles: ["RM"] } as never;

describe("FG item mutations refresh the FG and RM roots (IM20)", () => {
    it("create", async () => {
        vi.mocked(fgService.create).mockResolvedValueOnce(fgGroupingFixture());
        const { result, invalidate } = setup(useFormInventoryFG);
        await act(() => result.current.create.mutateAsync({ sku: "FG-A", name: "Produk", size: 30 }));
        expectBothRoots(invalidate);
    });

    it("update", async () => {
        vi.mocked(fgService.update).mockResolvedValueOnce(fgGroupingFixture());
        const { result, invalidate } = setup(useFormInventoryFG);
        await act(() => result.current.update.mutateAsync({ slug: "fg-a", body: { name: "Baru" } }));
        expectBothRoots(invalidate);
    });

    it("changeStatus", async () => {
        vi.mocked(fgService.changeStatus).mockResolvedValueOnce(fgGroupingFixture());
        const { result, invalidate } = setup(useActionInventoryFG);
        await act(() => result.current.changeStatus.mutateAsync({ slug: "fg-a", status: "NEW_LAUNCHING" }));
        expectBothRoots(invalidate);
    });

    it("changeBulkStatus", async () => {
        vi.mocked(fgService.changeBulkStatus).mockResolvedValueOnce({ changed_count: 1 });
        const { result, invalidate } = setup(useActionInventoryFG);
        await act(() => result.current.changeBulkStatus.mutateAsync({ slugs: ["fg-a"], status: "DISCONTINUE" }));
        expectBothRoots(invalidate);
    });

    it("remove, restore, clean, and bulkForecast", async () => {
        vi.mocked(fgService.softDelete).mockResolvedValue({ slug: "fg-a" });
        vi.mocked(fgService.restore).mockResolvedValue(fgGroupingFixture());
        vi.mocked(fgService.clean).mockResolvedValue({ count: 1, skipped_count: 0 });
        vi.mocked(fgService.bulkForecast).mockResolvedValue({ affected: 1 });
        const { result, invalidate } = setup(useActionInventoryFG);

        for (const run of [
            () => result.current.remove.mutateAsync({ slug: "fg-a" }),
            () => result.current.restore.mutateAsync("fg-a"),
            () => result.current.clean.mutateAsync(),
            () => result.current.bulkForecast.mutateAsync({ slugs: ["fg-a"], is_others: true }),
        ]) {
            invalidate.mockClear();
            await act(async () => { await run(); });
            expectBothRoots(invalidate);
        }
    });

    it("never invalidates the forecast-rm root, which keeps the run status (L113)", async () => {
        vi.mocked(fgService.restore).mockResolvedValueOnce(fgGroupingFixture());
        const { result, invalidate } = setup(useActionInventoryFG);
        await act(() => result.current.restore.mutateAsync("fg-a"));
        expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["forecast-rm"], type: "all" });
    });
});

describe("RM item mutations refresh the FG and RM roots (IM20)", () => {
    it("create and update", async () => {
        vi.mocked(rmService.create).mockResolvedValue(rmItem);
        vi.mocked(rmService.update).mockResolvedValue(rmItem);
        const { result, invalidate } = setup(useFormInventoryRM);

        for (const run of [
            () => result.current.create.mutateAsync({ sku: "RM-1", name: "FO Rose", unit: "Kg" }),
            () => result.current.update.mutateAsync({ slug: "fo-rose", body: { name: "Baru" } }),
        ]) {
            invalidate.mockClear();
            await act(async () => { await run(); });
            expectBothRoots(invalidate);
        }
    });

    it("changeStatus calls the status endpoint and says so", async () => {
        vi.mocked(rmService.changeStatus).mockResolvedValueOnce(rmItem);
        const { result, invalidate } = setup(useActionInventoryRM);

        await act(() => result.current.changeStatus.mutateAsync({ slug: "fo-rose", status: "DISCONTINUE" }));

        expect(vi.mocked(rmService.changeStatus).mock.calls).toEqual([["fo-rose", "DISCONTINUE"]]);
        expectBothRoots(invalidate);
    });

    it("softDelete, restore, hardDelete, clean, and bulkForecast", async () => {
        vi.mocked(rmService.softDelete).mockResolvedValue({ deleted: true });
        vi.mocked(rmService.restore).mockResolvedValue({ restored: true });
        vi.mocked(rmService.hardDelete).mockResolvedValue({ deleted: true });
        vi.mocked(rmService.clean).mockResolvedValue({ deleted: 1 });
        vi.mocked(rmService.bulkForecast).mockResolvedValue({ affected: 1 });
        const { result, invalidate } = setup(useActionInventoryRM);

        for (const run of [
            () => result.current.softDelete.mutateAsync("fo-rose"),
            () => result.current.restore.mutateAsync("fo-rose"),
            () => result.current.hardDelete.mutateAsync("fo-rose"),
            () => result.current.clean.mutateAsync(),
            () => result.current.bulkForecast.mutateAsync({ slugs: ["fo-rose"], is_others: true }),
        ]) {
            invalidate.mockClear();
            await act(async () => { await run(); });
            expectBothRoots(invalidate);
        }
    });
});

describe("import refresh covers both roots (IM20)", () => {
    it("the FG import refresh", async () => {
        const { result, invalidate } = setup(useFGImportActions);
        await act(() => result.current.invalidateFG());
        expectBothRoots(invalidate);
    });

    it("the RM import refresh", async () => {
        const { result, invalidate } = setup(useRMImportActions);
        await act(() => result.current.invalidateRM());
        expectBothRoots(invalidate);
    });
});
