/** @vitest-environment jsdom */
import { INVENTORY_FG_KEY } from "@/features/inventory/fg/fg.queries";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { notificationAtom } from "@/shared/store";
import { useActionFGPairRm, useFGPairedRmProposal } from "@/features/inventory/fg/use.fg";
import * as fgService from "@/features/inventory/fg/fg.service";
import * as rmService from "@/features/inventory/rm/rm.service";
import { fgGroupingFixture } from "./fg-grouping-fixture";

vi.mock("@/features/inventory/fg/fg.service", () => ({ pairRm: vi.fn() }));
vi.mock("@/features/inventory/rm/rm.service", () => ({ list: vi.fn() }));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

function wrap() {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } });
    const store = createStore();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { wrapper, store, invalidate };
}

describe("useActionFGPairRm", () => {
    it("calls pairRm once, refreshes the FG, recipe, and RM caches, and names the action in the toast", async () => {
        const { wrapper, store, invalidate } = wrap();
        vi.mocked(fgService.pairRm).mockResolvedValueOnce({
            ...fgGroupingFixture(), paired_rm: { slug: "rm-a", barcode: "FG-001", name: "Kertas", is_deleted: false },
        });
        const { result } = renderHook(() => useActionFGPairRm(), { wrapper });

        await act(() => result.current.mutateAsync({ slug: "fg-a", body: { mode: "NEW" } }));

        expect(vi.mocked(fgService.pairRm).mock.calls).toEqual([["fg-a", { mode: "NEW" }]]);
        for (const queryKey of [[INVENTORY_FG_KEY], ["inventory.rm"], ["inventory", "issuance", "rm"], ["forecast.recipes"], ["forecast.recipe.bom"]]) {
            expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
        }
        expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["master.fg"], type: "all" });
        expect(store.get(notificationAtom)).toMatchObject({ message: expect.stringContaining("Kertas") });
    });
});

describe("useFGPairedRmProposal", () => {
    it("lists the RM with the exact FG code as barcode, one row, when the user can read RM", async () => {
        const { wrapper } = wrap();
        vi.mocked(rmService.list).mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 1 });

        const { result } = renderHook(() => useFGPairedRmProposal("FG-001", true), { wrapper });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(vi.mocked(rmService.list).mock.calls).toEqual([[{ barcode: "FG-001", take: 1, page: 1 }]]);
    });

    it("sends no request without RM read access, for an empty code, or for a code over 50 characters", () => {
        const { wrapper } = wrap();

        renderHook(() => useFGPairedRmProposal("FG-001", false), { wrapper });
        renderHook(() => useFGPairedRmProposal("", true), { wrapper });
        renderHook(() => useFGPairedRmProposal("X".repeat(51), true), { wrapper });

        expect(rmService.list).not.toHaveBeenCalled();
    });
});
