/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { notificationAtom, errorAtom } from "@/shared/store";
import { useRmItems, useFormRmItem, useActionRmItem } from "@/features/item/rm/use.rm";
import { itemRmQueries, ITEM_RM_KEY } from "@/features/item/rm/rm.queries";
import * as rmService from "@/features/item/rm/rm.service";
import { itemRow } from "../fixtures";
import {
    RECOMMENDATION_INVALIDATIONS,
    expectConfirmedEmptyBefore,
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    expectRestoredUnitDraft,
    observeRecommendationReads,
    restoreIntoConfirmedEmpty,
} from "@/test/forecast/recommendation/recommendation-reads";

vi.mock("@/features/item/rm/rm.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    trash: vi.fn(),
    restore: vi.fn(),
    cleanTrash: vi.fn(),
    bulkStatus: vi.fn(),
    bulkOthers: vi.fn(),
    permanentDelete: vi.fn(),
    reportCsv: vi.fn(),
    report: vi.fn(),
}));

const ITEM_ID = "3f2c9a1e-8b7d-4c6a-9e5f-1a2b3c4d5e6f";
const OTHER_ID = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";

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
    return { ...renderHook(useHook, { wrapper }), client, store, invalidate };
}

describe("RM item query factory", () => {
    it("nests list and detail keys under the RM root, apart from FG", () => {
        expect(ITEM_RM_KEY).toBe("item.rm");
        expect(itemRmQueries.list({ view: "main" }).queryKey).toEqual([ITEM_RM_KEY, { view: "main" }]);
        expect(itemRmQueries.detail(ITEM_ID).queryKey).toEqual([ITEM_RM_KEY, ITEM_ID]);
    });
});

describe("useRmItems", () => {
    it("loads the list once with the view and page params", async () => {
        const page = { items: [], total: 0, page: 1, take: 25, query: { view: "main" } };
        vi.mocked(rmService.list).mockResolvedValueOnce(page as never);

        const { result } = setup(() => useRmItems({ view: "main", page: 1 }));
        await vi.waitFor(() => expect(result.current.isSuccess).toBe(true));

        expect(vi.mocked(rmService.list).mock.calls).toEqual([[{ view: "main", page: 1 }]]);
        expect(result.current.data).toEqual(page);
    });
});

describe("useFormRmItem", () => {
    it("create sends the RM body once and invalidates the RM, category, and unit keys (QA A3)", async () => {
        const body = { sku: "FO-NEW", name: "Fixative", category: "Bahan", unit: "Gram", status: "ACTIVE" as const, min_stock: 5, is_others: false };
        vi.mocked(rmService.create).mockResolvedValueOnce({ id: ITEM_ID, sku: "FO-NEW" } as never);
        const { result, store, invalidate } = setup(() => useFormRmItem());

        await act(async () => { await result.current.create.mutateAsync(body); });

        expect(vi.mocked(rmService.create).mock.calls).toEqual([[body]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Tambah Bahan Baku", message: "Bahan baku FO-NEW ditambahkan" });
        expect(invalidate.mock.calls).toEqual([
            [{ queryKey: ["item.rm"], type: "all" }],
            [{ queryKey: ["item.category"], type: "all" }],
            [{ queryKey: ["master.unit"], type: "all" }],
            ...RECOMMENDATION_INVALIDATIONS,
        ]);
    });

    it("update invalidates the RM, category, and unit keys, so a new unit shows in Satuan (QA A3)", async () => {
        const body = { name: "Fixative", category: "Bahan", unit: "ROLL", status: "ACTIVE" as const, min_stock: 5, is_others: false, version: 2 };
        vi.mocked(rmService.update).mockResolvedValueOnce({ id: ITEM_ID, sku: "FO-NEW" } as never);
        const { result, store, invalidate } = setup(() => useFormRmItem());

        await act(async () => { await result.current.update.mutateAsync({ id: ITEM_ID, body }); });

        expect(vi.mocked(rmService.update).mock.calls).toEqual([[ITEM_ID, body]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Ubah Bahan Baku", message: "Bahan baku FO-NEW diperbarui" });
        expect(invalidate.mock.calls).toEqual([
            [{ queryKey: ["item.rm"], type: "all" }],
            [{ queryKey: ["item.category"], type: "all" }],
            [{ queryKey: ["master.unit"], type: "all" }],
            ...RECOMMENDATION_INVALIDATIONS,
        ]);
    });
});

describe("useFormRmItem reload (DS-M07 Muat Ulang)", () => {
    it("reads the item from the service on every reload, past the cache", async () => {
        const fresh = { id: ITEM_ID, version: 4 };
        vi.mocked(rmService.detail).mockResolvedValue(fresh as never);
        const { result } = setup(() => useFormRmItem());

        await act(async () => { await result.current.reload(ITEM_ID); });
        await act(async () => { await result.current.reload(ITEM_ID); });

        expect(vi.mocked(rmService.detail).mock.calls).toEqual([[ITEM_ID], [ITEM_ID]]);
    });
});

describe("refreshAfterSave of the RM form (DS-M07 refresh failure)", () => {
    const page = { items: [], total: 0, page: 1, take: 25, query: { view: "main" } };

    it("reports true when the active list refetch succeeds", async () => {
        vi.mocked(rmService.list).mockResolvedValue(page as never);
        const { result } = setup(() => ({ list: useRmItems({ view: "main", page: 1 }), form: useFormRmItem() }));
        await vi.waitFor(() => expect(result.current.list.isSuccess).toBe(true));

        let refreshed = false;
        await act(async () => { refreshed = await result.current.form.refreshAfterSave(); });

        expect(refreshed).toBe(true);
    });

    it("reports false and shows no error toast when the active list refetch rejects", async () => {
        vi.mocked(rmService.list)
            .mockResolvedValueOnce(page as never)
            .mockRejectedValue(new ApiClientError(500, "Server error"));
        const { result, store } = setup(() => ({ list: useRmItems({ view: "main", page: 1 }), form: useFormRmItem() }));
        await vi.waitFor(() => expect(result.current.list.isSuccess).toBe(true));
        const toastBefore = store.get(errorAtom);

        let refreshed = true;
        await act(async () => { refreshed = await result.current.form.refreshAfterSave(); });

        expect(refreshed).toBe(false);
        expect(store.get(errorAtom)).toBe(toastBefore);
    });
});

describe("useActionRmItem", () => {
    it("trash calls the service once with the id, toasts the SKU, and invalidates the RM, category, and Recommendation keys", async () => {
        vi.mocked(rmService.trash).mockResolvedValueOnce(itemRow());
        const { result, store, invalidate } = setup(() => useActionRmItem());

        await act(async () => { await result.current.trash.mutateAsync({ id: ITEM_ID, sku: "FO-NEW" }); });

        expect(vi.mocked(rmService.trash).mock.calls).toEqual([[ITEM_ID]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Hapus Bahan Baku", message: "Bahan baku FO-NEW dipindah ke Sampah" });
        expect(invalidate.mock.calls).toEqual([
            [{ queryKey: ["item.rm"], type: "all" }],
            [{ queryKey: ["item.category"], type: "all" }],
            ...RECOMMENDATION_INVALIDATIONS,
        ]);
    });

    it.each([
        ["ITEM_HAS_ACTIVE_OPNAME", "Item masih dipakai stock opname yang belum selesai"],
        ["ITEM_HAS_ACTIVE_TRANSFER", "Item masih dipakai transfer stok yang belum selesai"],
        ["ITEM_HAS_OPEN_PURCHASE", "Item masih dipakai dokumen pembelian yang belum selesai"],
    ])("a refused trash with %s shows the server reason without Coba lagi (W4-F1)", async (code, message) => {
        vi.mocked(rmService.trash).mockRejectedValueOnce(new ApiClientError(409, message, { success: false, code, message }));
        const { result, store } = setup(() => useActionRmItem());

        await act(async () => { await expect(result.current.trash.mutateAsync({ id: ITEM_ID, sku: "FO-NEW" })).rejects.toThrow(); });

        expect(store.get(errorAtom).message).toBe(message);
    });

    it("a trash that fails for another reason keeps the generic Coba lagi text (W4-F1)", async () => {
        vi.mocked(rmService.trash).mockRejectedValueOnce(new ApiClientError(409, "Item sudah ada di Trash", { success: false, code: "CONFLICT" }));
        const { result, store } = setup(() => useActionRmItem());

        await act(async () => { await expect(result.current.trash.mutateAsync({ id: ITEM_ID, sku: "FO-NEW" })).rejects.toThrow(); });

        expect(store.get(errorAtom).message).toBe("Bahan baku belum dipindah ke Sampah. Coba lagi.");
    });

    it("restore calls the service once with the id and toasts the SKU", async () => {
        vi.mocked(rmService.restore).mockResolvedValueOnce(itemRow());
        const { result, store } = setup(() => useActionRmItem());

        await act(async () => { await result.current.restore.mutateAsync({ id: ITEM_ID, sku: "FO-NEW" }); });

        expect(vi.mocked(rmService.restore).mock.calls).toEqual([[ITEM_ID]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Pulihkan Bahan Baku", message: "Bahan baku FO-NEW dipulihkan" });
    });

    it("cleanTrash toasts the deleted RM count and no skipped line when skipped is absent or 0", async () => {
        vi.mocked(rmService.cleanTrash).mockResolvedValueOnce({ count: 2 }).mockResolvedValueOnce({ count: 2, skipped: 0 });
        const { result, store } = setup(() => useActionRmItem());

        await act(async () => { await result.current.cleanTrash.mutateAsync(); });
        expect(store.get(notificationAtom)).toMatchObject({ title: "Kosongkan Sampah", message: "2 bahan baku dihapus permanen" });

        await act(async () => { await result.current.cleanTrash.mutateAsync(); });
        expect(store.get(notificationAtom)).toMatchObject({ message: "2 bahan baku dihapus permanen" });
    });

    it("cleanTrash adds the skipped line for RM items that kept their issuance (AC20)", async () => {
        vi.mocked(rmService.cleanTrash).mockResolvedValueOnce({ count: 1, skipped: 2 });
        const { result, store } = setup(() => useActionRmItem());

        await act(async () => { await result.current.cleanTrash.mutateAsync(); });

        expect(store.get(notificationAtom)).toMatchObject({
            message: "1 bahan baku dihapus permanen. 2 bahan baku tetap di Sampah karena punya data issuance, riwayat stok, atau dipakai di resep.",
        });
    });

    it("a permanentDelete that answers 409 ITEM_IN_RECIPE names the recipes that use the raw material (AC42)", async () => {
        const error = new ApiClientError(409, "Item dipakai di resep", {
            code: "ITEM_IN_RECIPE",
            details: { recipes: ["KTB-GOR", "KTB-HOL"], recipes_total: 4 },
        });
        vi.mocked(rmService.permanentDelete).mockRejectedValueOnce(error);
        const { result, store } = setup(() => useActionRmItem());

        await act(async () => { await expect(result.current.permanentDelete.mutateAsync({ id: ITEM_ID, sku: "FO-NEW" })).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({
            message: "Bahan baku FO-NEW dipakai di resep KTB-GOR, KTB-HOL, dan 2 lainnya, jadi tidak bisa dihapus permanen.",
        });
    });

    it("a permanentDelete that answers 409 ITEM_HAS_ISSUANCE names the SKU and the reason (AC19)", async () => {
        const error = new ApiClientError(409, "Item punya issuance", { code: "ITEM_HAS_ISSUANCE" });
        vi.mocked(rmService.permanentDelete).mockRejectedValueOnce(error);
        const { result, store } = setup(() => useActionRmItem());

        await act(async () => { await expect(result.current.permanentDelete.mutateAsync({ id: ITEM_ID, sku: "FO-NEW" })).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Bahan baku FO-NEW punya data issuance, jadi tidak bisa dihapus permanen." });
    });

    it("a permanentDelete that answers 409 ITEM_HAS_STOCK names the SKU and the stock history (AC21)", async () => {
        const error = new ApiClientError(409, "Item punya stok", { code: "ITEM_HAS_STOCK" });
        vi.mocked(rmService.permanentDelete).mockRejectedValueOnce(error);
        const { result, store } = setup(() => useActionRmItem());

        await act(async () => { await expect(result.current.permanentDelete.mutateAsync({ id: ITEM_ID, sku: "FO-NEW" })).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Bahan baku FO-NEW punya riwayat stok, jadi tidak bisa dihapus permanen." });
    });

    it("bulkStatus sends one body with the ids and the status, and toasts the changed count", async () => {
        vi.mocked(rmService.bulkStatus).mockResolvedValueOnce({ count: 2 });
        const { result, store } = setup(() => useActionRmItem());
        const body = { ids: [ITEM_ID, OTHER_ID], status: "DISCONTINUE" as const };

        await act(async () => { await result.current.bulkStatus.mutateAsync(body); });

        expect(vi.mocked(rmService.bulkStatus).mock.calls).toEqual([[body]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Ubah Status", message: "Status 2 bahan baku diubah" });
    });

    it("bulkOthers sends one body with the ids, and toasts the changed count", async () => {
        vi.mocked(rmService.bulkOthers).mockResolvedValueOnce({ count: 2 });
        const { result, store } = setup(() => useActionRmItem());
        const body = { ids: [ITEM_ID, OTHER_ID], is_others: false };

        await act(async () => { await result.current.bulkOthers.mutateAsync(body); });

        expect(vi.mocked(rmService.bulkOthers).mock.calls).toEqual([[body]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Ubah Others", message: "Others 2 bahan baku diubah" });
    });

    it("permanentDelete calls the service with the id and toasts the SKU", async () => {
        vi.mocked(rmService.permanentDelete).mockResolvedValueOnce({ count: 1 });
        const { result, store } = setup(() => useActionRmItem());

        await act(async () => { await result.current.permanentDelete.mutateAsync({ id: ITEM_ID, sku: "FO-NEW" }); });

        expect(vi.mocked(rmService.permanentDelete).mock.calls).toEqual([[ITEM_ID]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Hapus Permanen", message: "Bahan baku FO-NEW dihapus permanen" });
    });

    it("a failed Clean Trash shows what to do, not the server message, and invalidates nothing", async () => {
        const error = new ApiClientError(403, "Anda tidak punya izin.");
        vi.mocked(rmService.cleanTrash).mockRejectedValueOnce(error);
        const { result, store, invalidate } = setup(() => useActionRmItem());

        await act(async () => { await expect(result.current.cleanTrash.mutateAsync()).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Sampah belum dikosongkan. Coba lagi." });
        expect(invalidate).not.toHaveBeenCalled();
    });
});

describe("RM writers refresh the Recommendation reads (T19, BR14b, BR22)", () => {
    it("an RM update fetches the unit, history, Sheet list, and Kandidat totals again", async () => {
        const body = { name: "Fixative", category: "Bahan", unit: "ROLL", status: "ACTIVE" as const, min_stock: 5, is_others: false, version: 2 };
        vi.mocked(rmService.update).mockResolvedValueOnce({ id: ITEM_ID, sku: "FO-NEW" } as never);
        const { result, client } = setup(() => useFormRmItem());
        const reads = observeRecommendationReads(client);
        await reads.ready();

        await act(async () => { await result.current.update.mutateAsync({ id: ITEM_ID, body }); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it.each([
        ["trash", () => vi.mocked(rmService.trash).mockResolvedValueOnce(itemRow())],
        ["restore", () => vi.mocked(rmService.restore).mockResolvedValueOnce(itemRow())],
    ] as const)("a successful RM %s fetches the unit with its fingerprint, the totals, and the Sheet list again", async (action, arrange) => {
        arrange();
        const { result, client } = setup(() => useActionRmItem());
        const reads = observeRecommendationReads(client);
        await reads.ready();

        await act(async () => { await result.current[action].mutateAsync({ id: ITEM_ID, sku: "FO-NEW" }); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it.each(["trash", "restore"] as const)("a failed RM %s fetches no Recommendation read again", async (action) => {
        vi.mocked(rmService[action]).mockRejectedValueOnce(new ApiClientError(409, "Konflik", { success: false, code: "CONFLICT" }));
        const { result, client } = setup(() => useActionRmItem());
        const reads = observeRecommendationReads(client);
        await reads.ready();

        await act(async () => { await expect(result.current[action].mutateAsync({ id: ITEM_ID, sku: "FO-NEW" })).rejects.toThrow(); });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });

    it("an RM restore that brings back a WO above 0 turns a CONFIRMED_EMPTY unit into DRAFT, with done one lower (P1-R6-F3)", async () => {
        vi.mocked(rmService.restore).mockResolvedValueOnce(itemRow());
        const { result, client } = setup(() => useActionRmItem());
        const reads = observeRecommendationReads(client, restoreIntoConfirmedEmpty);
        await reads.ready();
        await expectConfirmedEmptyBefore(reads);

        await act(async () => { await result.current.restore.mutateAsync({ id: ITEM_ID, sku: "FO-NEW" }); });

        await expectRestoredUnitDraft(reads);
        reads.stop();
    });
});
