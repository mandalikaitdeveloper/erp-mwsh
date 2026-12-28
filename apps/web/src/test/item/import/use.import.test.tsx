/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ItemImportStatusSchema } from "@erp/shared/item/import/import.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { useActionItemImport, useItemImportStatus } from "@/features/item/import/use.import";
import * as importService from "@/features/item/import/import.service";
import { ITEM_RM_KEY } from "@/features/item/rm/rm.queries";
import { ITEM_FG_KEY } from "@/features/item/fg/fg.queries";
import { ITEM_CATEGORY_KEY } from "@/features/item/category/category.queries";
import {
    RECOMMENDATION_INVALIDATIONS,
    expectRecommendationReadsFetchedAgain,
    observeRecommendationReads,
} from "@/test/forecast/recommendation/recommendation-reads";

vi.mock("@/features/item/import/import.service", () => ({
    preview: vi.fn(),
    getPreview: vi.fn(),
    execute: vi.fn(),
    getStatus: vi.fn(),
}));

const IMPORT_ID = "11111111-1111-4111-8111-111111111111";

function statusWith(state: "queued" | "running" | "completed" | "failed") {
    return ItemImportStatusSchema.parse({
        import_id: IMPORT_ID,
        state,
        total: 2,
        processed: 2,
        created: 2,
        updated: 0,
        restored: 0,
        failed: 0,
        errors: [],
        failed_reason: state === "failed" ? "Job gagal" : null,
    });
}

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

function setup<T>(useHook: () => T) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { ...renderHook(useHook, { wrapper }), invalidate, store };
}

describe("useActionItemImport", () => {
    it("execute sends one execute call for the type, the import id, and the mode (BR23)", async () => {
        vi.mocked(importService.execute).mockResolvedValueOnce(undefined);
        const { result } = setup(() => useActionItemImport("rm"));

        await act(async () => { await result.current.execute.mutateAsync({ importId: IMPORT_ID, mode: "skip" }); });

        expect(vi.mocked(importService.execute).mock.calls).toEqual([["rm", IMPORT_ID, "skip"]]);
    });

    it("shows the mode mismatch message when the import ran with another mode (409 IMPORT_MODE_MISMATCH)", async () => {
        vi.mocked(importService.execute).mockRejectedValueOnce(
            new ApiClientError(409, "Import mode conflict", { code: "IMPORT_MODE_MISMATCH" }),
        );
        const { result, store } = setup(() => useActionItemImport("rm"));

        await act(async () => {
            await result.current.execute.mutateAsync({ importId: IMPORT_ID, mode: "update" }).catch(() => undefined);
        });

        expect(store.get(errorAtom).message).toBe("Import ini sudah dijalankan dengan mode lain. Unggah file lagi lalu pilih mode yang sama.");
    });
});

describe("useItemImportStatus invalidation", () => {
    it("invalidates the RM root and the category lookup once when the job completes", async () => {
        vi.mocked(importService.getStatus).mockResolvedValue(statusWith("completed"));
        const { result, invalidate, rerender } = setup(() => useItemImportStatus("rm", IMPORT_ID));

        await vi.waitFor(() => expect(result.current.done).toBe(true));
        rerender();

        expect(invalidate.mock.calls).toEqual([
            [{ queryKey: [ITEM_RM_KEY], type: "all" }],
            [{ queryKey: [ITEM_CATEGORY_KEY], type: "all" }],
            ...RECOMMENDATION_INVALIDATIONS,
        ]);
    });

    it("invalidates the same keys when the job fails, because earlier batches are already written", async () => {
        vi.mocked(importService.getStatus).mockResolvedValue(statusWith("failed"));
        const { result, invalidate } = setup(() => useItemImportStatus("rm", IMPORT_ID));

        await vi.waitFor(() => expect(result.current.failed).toBe(true));

        expect(invalidate.mock.calls).toEqual([
            [{ queryKey: [ITEM_RM_KEY], type: "all" }],
            [{ queryKey: [ITEM_CATEGORY_KEY], type: "all" }],
            ...RECOMMENDATION_INVALIDATIONS,
        ]);
    });

    it("invalidates the FG root for an FG import", async () => {
        vi.mocked(importService.getStatus).mockResolvedValue(statusWith("completed"));
        const { result, invalidate } = setup(() => useItemImportStatus("fg", IMPORT_ID));

        await vi.waitFor(() => expect(result.current.done).toBe(true));

        expect(invalidate.mock.calls).toEqual([
            [{ queryKey: [ITEM_FG_KEY], type: "all" }],
            [{ queryKey: [ITEM_CATEGORY_KEY], type: "all" }],
            ...RECOMMENDATION_INVALIDATIONS,
        ]);
    });

    it.each(["rm", "fg"] as const)("a finished %s import fetches the Recommendation unit, history, Sheet list, and totals again (T19)", async (type) => {
        vi.mocked(importService.getStatus).mockResolvedValue(statusWith("completed"));
        const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
        const reads = observeRecommendationReads(client);
        await reads.ready();
        const wrapper = ({ children }: { children: ReactNode }) => (
            <Provider store={createStore()}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
        );

        const { result } = renderHook(() => useItemImportStatus(type, IMPORT_ID), { wrapper });
        await vi.waitFor(() => expect(result.current.done).toBe(true));

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("does not invalidate while the job is still queued", async () => {
        vi.mocked(importService.getStatus).mockResolvedValue(statusWith("queued"));
        const { result, invalidate } = setup(() => useItemImportStatus("rm", IMPORT_ID));

        await vi.waitFor(() => expect(result.current.isSuccess).toBe(true));

        expect(result.current.done).toBe(false);
        expect(invalidate).not.toHaveBeenCalled();
    });
});
