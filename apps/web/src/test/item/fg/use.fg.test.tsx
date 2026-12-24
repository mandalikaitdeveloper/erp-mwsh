/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { notificationAtom, errorAtom } from "@/shared/store";
import {
    useFgItems, useFgItem, useFormFgItem, useActionFgItem, useActionFgItemReport, useActionFgPlanPurchase, useFgBuilderRecipe,
} from "@/features/item/fg/use.fg";
import { itemFgQueries, ITEM_FG_KEY } from "@/features/item/fg/fg.queries";
import * as fgService from "@/features/item/fg/fg.service";
import * as recipeService from "@/features/production/recipe/recipe.service";
import { downloadTableReportCsv } from "@/lib/utils/table-report";
import type { RequestUpdateFgItemDTO } from "@erp/shared/item/item.schema";
import { itemRow } from "../fixtures";
import {
    expectConfirmedEmptyBefore,
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    expectRestoredUnitDraft,
    observeRecommendationReads,
    restoreIntoConfirmedEmpty,
} from "@/test/forecast/recommendation/recommendation-reads";

vi.mock("@/features/item/fg/fg.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    trash: vi.fn(),
    restore: vi.fn(),
    cleanTrash: vi.fn(),
    bulkStatus: vi.fn(),
    bulkOthers: vi.fn(),
    bulkPlanPurchase: vi.fn(),
    permanentDelete: vi.fn(),
    reportCsv: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@/features/production/recipe/recipe.service", () => ({
    detail: vi.fn(),
}));
vi.mock("@/lib/utils/table-report", () => ({
    downloadTableReportCsv: vi.fn(),
    printTableReport: vi.fn(),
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

// Every FG write refreshes the FG root and the category lookup (find-or-create may add a category).
const FG_WRITE_KEYS = [["item.fg"], ["item.category"]];

function expectFgKeysInvalidated(invalidate: ReturnType<typeof setup>["invalidate"]) {
    for (const queryKey of FG_WRITE_KEYS) {
        expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
    }
}

// A save can create a unit or a size (BR21). Their lookups refresh at once, without a reload (QA A3).
const SAVE_LOOKUP_KEYS = [["master.unit"], ["master.size"]];

function expectSaveLookupsInvalidated(invalidate: ReturnType<typeof setup>["invalidate"]) {
    for (const queryKey of SAVE_LOOKUP_KEYS) {
        expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
    }
}

describe("FG item query factory", () => {
    it("nests list and detail keys under the FG root", () => {
        expect(ITEM_FG_KEY).toBe("item.fg");
        expect(itemFgQueries.list({ view: "trash", page: 2 }).queryKey).toEqual([ITEM_FG_KEY, { view: "trash", page: 2 }]);
        expect(itemFgQueries.detail(ITEM_ID).queryKey).toEqual([ITEM_FG_KEY, ITEM_ID]);
    });
});

describe("useFgItems", () => {
    it("loads the list once with the view and page params", async () => {
        const page = { items: [], total: 0, page: 2, take: 25, query: { view: "trash" } };
        vi.mocked(fgService.list).mockResolvedValueOnce(page as never);

        const { result } = setup(() => useFgItems({ view: "trash", page: 2 }));
        await vi.waitFor(() => expect(result.current.isSuccess).toBe(true));

        expect(vi.mocked(fgService.list).mock.calls).toEqual([[{ view: "trash", page: 2 }]]);
        expect(result.current.data).toEqual(page);
    });
});

describe("useFgItem", () => {
    it("does not call the service without an id", () => {
        setup(() => useFgItem(undefined));

        expect(vi.mocked(fgService.detail).mock.calls).toEqual([]);
    });

    it("loads one item through the service with the id", async () => {
        const item = { id: ITEM_ID, sku: "GOR-30" };
        vi.mocked(fgService.detail).mockResolvedValueOnce(item as never);

        const { result } = setup(() => useFgItem(ITEM_ID));
        await vi.waitFor(() => expect(result.current.isSuccess).toBe(true));

        expect(vi.mocked(fgService.detail).mock.calls).toEqual([[ITEM_ID]]);
        expect(result.current.data).toEqual(item);
    });
});

describe("useFormFgItem", () => {
    it("create sends the body once, toasts, and invalidates FG and category keys", async () => {
        const body = { sku: "GOR-30", name: "Gordon 30", category: "Parfum", unit: "Botol", status: "ACTIVE" as const, size: 30, gender: "UNISEX" as const };
        vi.mocked(fgService.create).mockResolvedValueOnce({ id: ITEM_ID, sku: "GOR-30" } as never);
        const { result, store, invalidate } = setup(() => useFormFgItem());

        await act(async () => { await result.current.create.mutateAsync(body); });

        expect(vi.mocked(fgService.create).mock.calls).toEqual([[body]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Tambah Produk", message: "Produk GOR-30 ditambahkan" });
        expectFgKeysInvalidated(invalidate);
        expectSaveLookupsInvalidated(invalidate);
    });

    it("update passes the id and the versioned body to the service", async () => {
        const body: RequestUpdateFgItemDTO = { name: "Gordon 30 B", category: "Parfum", unit: "Botol", status: "ACTIVE", size: 30, gender: "UNISEX", version: 3 };
        vi.mocked(fgService.update).mockResolvedValueOnce({ id: ITEM_ID, sku: "GOR-30", version: 4 } as never);
        const { result, store, invalidate } = setup(() => useFormFgItem());

        await act(async () => { await result.current.update.mutateAsync({ id: ITEM_ID, body }); });

        expect(vi.mocked(fgService.update).mock.calls).toEqual([[ITEM_ID, body]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Ubah Produk", message: "Produk GOR-30 diperbarui" });
        expectFgKeysInvalidated(invalidate);
        expectSaveLookupsInvalidated(invalidate);
    });

    it("update rejects with the 409 error, toasts nothing, and invalidates nothing", async () => {
        const error = new ApiClientError(409, "Data sudah diubah. Muat ulang lalu simpan lagi.");
        vi.mocked(fgService.update).mockRejectedValueOnce(error);
        const { result, store, invalidate } = setup(() => useFormFgItem());
        const initialNotification = store.get(notificationAtom);

        await act(async () => {
            await expect(result.current.update.mutateAsync({ id: ITEM_ID, body: {} as never })).rejects.toBe(error);
        });

        expect(invalidate).not.toHaveBeenCalled();
        expect(store.get(notificationAtom)).toEqual(initialNotification);
    });
});

// F2 BR27: a Builder save can write the recipe and new RM items. The recipe screens and the RM list refresh at once.
describe("useFormFgItem with a recipe (F2, BR27)", () => {
    const newLine = { new_item: { sku: "BTL-NEW", name: "BOTOL BARU", category: "Botol", unit: "PCS" }, quantity: 1, use_size_calc: false };
    const oldLine = { component_item_id: OTHER_ID, quantity: 2, unit_id: null, use_size_calc: false };
    const base = { sku: "GOR-30", name: "Gordon 30", category: "Parfum", unit: "Botol", status: "ACTIVE" as const, size: 30, gender: "UNISEX" as const };

    it("create with a new RM line adds the count of new items to the toast (AC54)", async () => {
        const body = { ...base, recipe: { description: null, items: [newLine, oldLine] } };
        vi.mocked(fgService.create).mockResolvedValueOnce({ id: ITEM_ID, sku: "GOR-30" } as never);
        const { result, store } = setup(() => useFormFgItem());

        await act(async () => { await result.current.create.mutateAsync(body); });

        expect(vi.mocked(fgService.create).mock.calls).toEqual([[body]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Tambah Produk", message: "Produk GOR-30 ditambahkan. 1 bahan baru dibuat." });
    });

    it("create with two new RM lines counts both", async () => {
        const second = { ...newLine, new_item: { ...newLine.new_item, sku: "BTL-2", name: "BOTOL DUA" } };
        vi.mocked(fgService.create).mockResolvedValueOnce({ id: ITEM_ID, sku: "GOR-30" } as never);
        const { result, store } = setup(() => useFormFgItem());

        await act(async () => { await result.current.create.mutateAsync({ ...base, recipe: { description: null, items: [newLine, second] } }); });

        expect(store.get(notificationAtom)).toMatchObject({ message: "Produk GOR-30 ditambahkan. 2 bahan baru dibuat." });
    });

    it("update with a recipe and no new RM line keeps the plain toast", async () => {
        const body: RequestUpdateFgItemDTO = { ...base, version: 3, recipe: { description: null, items: [oldLine] } };
        vi.mocked(fgService.update).mockResolvedValueOnce({ id: ITEM_ID, sku: "GOR-30", version: 4 } as never);
        const { result, store } = setup(() => useFormFgItem());

        await act(async () => { await result.current.update.mutateAsync({ id: ITEM_ID, body }); });

        expect(store.get(notificationAtom)).toMatchObject({ title: "Ubah Produk", message: "Produk GOR-30 diperbarui" });
    });

    it("update with a new RM line adds the count (AC45)", async () => {
        const body: RequestUpdateFgItemDTO = { ...base, version: 3, recipe: { description: null, items: [newLine] } };
        vi.mocked(fgService.update).mockResolvedValueOnce({ id: ITEM_ID, sku: "GOR-30", version: 4 } as never);
        const { result, store } = setup(() => useFormFgItem());

        await act(async () => { await result.current.update.mutateAsync({ id: ITEM_ID, body }); });

        expect(store.get(notificationAtom)).toMatchObject({ message: "Produk GOR-30 diperbarui. 1 bahan baru dibuat." });
    });

    it("a save refreshes the recipe screens, because the version and the recipe changed (BR53)", async () => {
        vi.mocked(fgService.update).mockResolvedValueOnce({ id: ITEM_ID, sku: "GOR-30", version: 4 } as never);
        const { result, invalidate } = setup(() => useFormFgItem());

        await act(async () => { await result.current.update.mutateAsync({ id: ITEM_ID, body: { ...base, version: 3 } }); });

        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["production.recipe"], type: "all" });
    });

    it("a save that created new RM items refreshes the RM list", async () => {
        vi.mocked(fgService.create).mockResolvedValueOnce({ id: ITEM_ID, sku: "GOR-30" } as never);
        const { result, invalidate } = setup(() => useFormFgItem());

        await act(async () => { await result.current.create.mutateAsync({ ...base, recipe: { description: null, items: [newLine] } }); });

        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["item.rm"], type: "all" });
    });

    it("a save without a new RM item leaves the RM list alone", async () => {
        vi.mocked(fgService.create).mockResolvedValueOnce({ id: ITEM_ID, sku: "GOR-30" } as never);
        const { result, invalidate } = setup(() => useFormFgItem());

        await act(async () => { await result.current.create.mutateAsync(base); });

        expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["item.rm"], type: "all" });
    });
});

describe("useFgBuilderRecipe (N5: the edit load goes through the production queries)", () => {
    it("does not call the service without the key or without an item", () => {
        setup(() => useFgBuilderRecipe(ITEM_ID, false));
        setup(() => useFgBuilderRecipe(undefined, true));

        expect(vi.mocked(recipeService.detail)).not.toHaveBeenCalled();
    });

    it("reads GET recipe/:item_id once through the production detail", async () => {
        const stored = { item_id: ITEM_ID, sku: "GOR-30", lines: [], line_count: 0, version: 3 };
        vi.mocked(recipeService.detail).mockResolvedValueOnce(stored as never);

        const { result } = setup(() => useFgBuilderRecipe(ITEM_ID, true));
        await vi.waitFor(() => expect(result.current.isSuccess).toBe(true));

        expect(vi.mocked(recipeService.detail).mock.calls).toEqual([[ITEM_ID]]);
        expect(result.current.data).toEqual(stored);
    });
});

describe("useFormFgItem reload (DS-M07 Muat Ulang)", () => {
    it("reads the item from the service on every reload, past the cache", async () => {
        const fresh = { id: ITEM_ID, version: 4 };
        vi.mocked(fgService.detail).mockResolvedValue(fresh as never);
        const { result } = setup(() => useFormFgItem());

        await act(async () => { await result.current.reload(ITEM_ID); });
        await act(async () => { await result.current.reload(ITEM_ID); });

        expect(vi.mocked(fgService.detail).mock.calls).toEqual([[ITEM_ID], [ITEM_ID]]);
    });
});

describe("refreshAfterSave of the FG form (DS-M07 refresh failure)", () => {
    const page = { items: [], total: 0, page: 1, take: 25, query: { view: "main" } };

    it("reports true when the active list refetch succeeds", async () => {
        vi.mocked(fgService.list).mockResolvedValue(page as never);
        const { result } = setup(() => ({ list: useFgItems({ view: "main", page: 1 }), form: useFormFgItem() }));
        await vi.waitFor(() => expect(result.current.list.isSuccess).toBe(true));

        let refreshed = false;
        await act(async () => { refreshed = await result.current.form.refreshAfterSave(); });

        expect(refreshed).toBe(true);
    });

    it("reports false and shows no error toast when the active list refetch rejects", async () => {
        vi.mocked(fgService.list)
            .mockResolvedValueOnce(page as never)
            .mockRejectedValue(new ApiClientError(500, "Server error"));
        const { result, store } = setup(() => ({ list: useFgItems({ view: "main", page: 1 }), form: useFormFgItem() }));
        await vi.waitFor(() => expect(result.current.list.isSuccess).toBe(true));
        const toastBefore = store.get(errorAtom);

        let refreshed = true;
        await act(async () => { refreshed = await result.current.form.refreshAfterSave(); });

        expect(refreshed).toBe(false);
        expect(store.get(errorAtom)).toBe(toastBefore);
    });
});

describe("useActionFgItem", () => {
    it("trash calls the service once with the id and toasts the SKU, then invalidates FG keys", async () => {
        vi.mocked(fgService.trash).mockResolvedValueOnce(itemRow());
        const { result, store, invalidate } = setup(() => useActionFgItem());

        await act(async () => { await result.current.trash.mutateAsync({ id: ITEM_ID, sku: "GOR-30" }); });

        expect(vi.mocked(fgService.trash).mock.calls).toEqual([[ITEM_ID]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Hapus Produk", message: "Produk GOR-30 dipindah ke Sampah" });
        expectFgKeysInvalidated(invalidate);
    });

    it("restore calls the service once with the id and toasts the SKU, then invalidates FG keys", async () => {
        vi.mocked(fgService.restore).mockResolvedValueOnce(itemRow());
        const { result, store, invalidate } = setup(() => useActionFgItem());

        await act(async () => { await result.current.restore.mutateAsync({ id: ITEM_ID, sku: "GOR-30" }); });

        expect(vi.mocked(fgService.restore).mock.calls).toEqual([[ITEM_ID]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Pulihkan Produk", message: "Produk GOR-30 dipulihkan" });
        expectFgKeysInvalidated(invalidate);
    });

    it("cleanTrash calls the service with no argument, toasts the FG Trash, and invalidates FG keys", async () => {
        vi.mocked(fgService.cleanTrash).mockResolvedValueOnce({ count: 3 });
        const { result, store, invalidate } = setup(() => useActionFgItem());

        await act(async () => { await result.current.cleanTrash.mutateAsync(); });

        expect(vi.mocked(fgService.cleanTrash).mock.calls).toEqual([[]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Kosongkan Sampah", message: "3 produk dihapus permanen" });
        expectFgKeysInvalidated(invalidate);
    });

    it("cleanTrash adds the skipped line when Trash items kept their issuance (AC20)", async () => {
        vi.mocked(fgService.cleanTrash).mockResolvedValueOnce({ count: 1, skipped: 1 });
        const { result, store } = setup(() => useActionFgItem());

        await act(async () => { await result.current.cleanTrash.mutateAsync(); });

        expect(store.get(notificationAtom)).toMatchObject({
            title: "Kosongkan Sampah",
            message: "1 produk dihapus permanen. 1 produk tetap di Sampah karena punya data issuance, riwayat stok, atau resep.",
        });
    });

    it("a permanentDelete that answers 409 ITEM_HAS_ISSUANCE names the SKU and the reason (AC19)", async () => {
        const error = new ApiClientError(409, "Item punya issuance", { code: "ITEM_HAS_ISSUANCE" });
        vi.mocked(fgService.permanentDelete).mockRejectedValueOnce(error);
        const { result, store, invalidate } = setup(() => useActionFgItem());

        await act(async () => { await expect(result.current.permanentDelete.mutateAsync({ id: ITEM_ID, sku: "GOR-30" })).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Produk GOR-30 punya data issuance, jadi tidak bisa dihapus permanen." });
        expect(invalidate).not.toHaveBeenCalled();
    });

    it("a permanentDelete that answers 409 ITEM_HAS_STOCK names the SKU and the stock history (AC21)", async () => {
        const error = new ApiClientError(409, "Item punya stok", { code: "ITEM_HAS_STOCK" });
        vi.mocked(fgService.permanentDelete).mockRejectedValueOnce(error);
        const { result, store, invalidate } = setup(() => useActionFgItem());

        await act(async () => { await expect(result.current.permanentDelete.mutateAsync({ id: ITEM_ID, sku: "GOR-30" })).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Produk GOR-30 punya riwayat stok, jadi tidak bisa dihapus permanen." });
        expect(invalidate).not.toHaveBeenCalled();
    });

    it("a permanentDelete that answers 409 ITEM_HAS_RECIPE names the SKU and the three steps (AC41)", async () => {
        const error = new ApiClientError(409, "Item punya resep", { code: "ITEM_HAS_RECIPE" });
        vi.mocked(fgService.permanentDelete).mockRejectedValueOnce(error);
        const { result, store } = setup(() => useActionFgItem());

        await act(async () => { await expect(result.current.permanentDelete.mutateAsync({ id: ITEM_ID, sku: "GOR-30" })).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({
            message: "Produk GOR-30 punya resep, jadi tidak bisa dihapus permanen. Pulihkan produk, hapus resepnya, lalu hapus lagi.",
        });
    });

    it("a permanentDelete that answers 409 ITEM_IN_RECIPE names the recipes of the component (AC42)", async () => {
        const error = new ApiClientError(409, "Item dipakai di resep", {
            code: "ITEM_IN_RECIPE",
            details: { recipes: ["KTB-GOR", "KTB-HOL"], recipes_total: 4 },
        });
        vi.mocked(fgService.permanentDelete).mockRejectedValueOnce(error);
        const { result, store } = setup(() => useActionFgItem());

        await act(async () => { await expect(result.current.permanentDelete.mutateAsync({ id: ITEM_ID, sku: "KA-0.4MM" })).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({
            message: "Item KA-0.4MM dipakai di resep KTB-GOR, KTB-HOL, dan 2 lainnya, jadi tidak bisa dihapus permanen.",
        });
    });

    it("trash with the recipe sends its version, toasts that the recipe went too, and invalidates FG keys (AC76)", async () => {
        vi.mocked(fgService.trash).mockResolvedValueOnce(itemRow());
        const { result, store, invalidate } = setup(() => useActionFgItem());

        await act(async () => { await result.current.trash.mutateAsync({ id: ITEM_ID, sku: "GOR-30", recipe: { version: 3 } }); });

        expect(vi.mocked(fgService.trash).mock.calls).toEqual([[ITEM_ID, { version: 3 }]]);
        expect(store.get(notificationAtom)).toMatchObject({
            title: "Hapus Produk",
            message: "Produk GOR-30 dipindah ke Sampah dan resepnya dihapus",
        });
        expectFgKeysInvalidated(invalidate);
    });

    it.each([
        ["ITEM_HAS_ACTIVE_OPNAME", "Item masih dipakai stock opname yang belum selesai"],
        ["ITEM_HAS_ACTIVE_TRANSFER", "Item masih dipakai transfer stok yang belum selesai"],
        ["ITEM_HAS_OPEN_PURCHASE", "Item masih dipakai dokumen pembelian yang belum selesai"],
    ])("a refused trash with %s shows the server reason without Coba lagi (W4-F1)", async (code, message) => {
        vi.mocked(fgService.trash).mockRejectedValueOnce(new ApiClientError(409, message, { success: false, code, message }));
        const { result, store } = setup(() => useActionFgItem());

        await act(async () => { await expect(result.current.trash.mutateAsync({ id: ITEM_ID, sku: "GOR-30" })).rejects.toThrow(); });

        expect(store.get(errorAtom).message).toBe(message);
    });

    it("a refused trash with the recipe and ITEM_HAS_ACTIVE_OPNAME shows the server reason (W4-F1)", async () => {
        const message = "Item masih dipakai stock opname yang belum selesai";
        vi.mocked(fgService.trash).mockRejectedValueOnce(new ApiClientError(409, message, { success: false, code: "ITEM_HAS_ACTIVE_OPNAME", message }));
        const { result, store } = setup(() => useActionFgItem());

        await act(async () => { await expect(result.current.trash.mutateAsync({ id: ITEM_ID, sku: "GOR-30", recipe: { version: 3 } })).rejects.toThrow(); });

        expect(store.get(errorAtom).message).toBe(message);
    });

    it("a trash that fails for another reason keeps the generic Coba lagi text (W4-F1)", async () => {
        vi.mocked(fgService.trash).mockRejectedValueOnce(new ApiClientError(409, "Item sudah ada di Trash", { success: false, code: "CONFLICT" }));
        const { result, store } = setup(() => useActionFgItem());

        await act(async () => { await expect(result.current.trash.mutateAsync({ id: ITEM_ID, sku: "GOR-30" })).rejects.toThrow(); });

        expect(store.get(errorAtom).message).toBe("Produk belum dipindah ke Sampah. Coba lagi.");
    });

    it("a refused trash with the recipe (403) raises no toast, because the dialog shows the Alert (AC79)", async () => {
        const error = new ApiClientError(403, "Forbidden", { code: "FORBIDDEN" });
        vi.mocked(fgService.trash).mockRejectedValueOnce(error);
        const { result, store } = setup(() => useActionFgItem());

        await act(async () => { await expect(result.current.trash.mutateAsync({ id: ITEM_ID, sku: "GOR-30", recipe: { version: 3 } })).rejects.toBe(error); });

        expect(store.get(errorAtom).message).toBe("");
    });

    it("a lost answer of the trash with the recipe raises no toast, because the dialog shows the uncertain notice (FS12)", async () => {
        vi.mocked(fgService.trash).mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")));
        const { result, store } = setup(() => useActionFgItem());

        await act(async () => { await expect(result.current.trash.mutateAsync({ id: ITEM_ID, sku: "GOR-30", recipe: { version: 3 } })).rejects.toThrow(); });

        expect(store.get(errorAtom).message).toBe("");
    });

    it("a refused batch of Rencanakan Pembelian by a recipe raises no toast, because the panel shows the Alert (AC56, AC58)", async () => {
        const error = new ApiClientError(409, "Dipakai di resep", {
            code: "COMPONENT_USED_IN_RECIPE",
            details: { used_in: [{ sku: "KEM-GIF", recipes: ["GS15-B"], recipes_total: 1 }] },
        });
        vi.mocked(fgService.bulkPlanPurchase).mockRejectedValueOnce(error);
        const { result, store } = setup(() => useActionFgPlanPurchase());

        await act(async () => { await expect(result.current.bulkPlanPurchase.mutateAsync({ ids: [ITEM_ID], plan_purchase: false })).rejects.toBe(error); });

        expect(store.get(errorAtom).message).toBe("");
    });

    it("bulkStatus sends one body with every id, toasts the changed count, and invalidates FG keys", async () => {
        vi.mocked(fgService.bulkStatus).mockResolvedValueOnce({ count: 2 });
        const { result, store, invalidate } = setup(() => useActionFgItem());
        const body = { ids: [ITEM_ID, OTHER_ID], status: "DISCONTINUE" as const };

        await act(async () => { await result.current.bulkStatus.mutateAsync(body); });

        expect(vi.mocked(fgService.bulkStatus).mock.calls).toEqual([[body]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Ubah Status", message: "Status 2 produk diubah" });
        expectFgKeysInvalidated(invalidate);
    });

    it("bulkOthers sends one body with every id, toasts the changed count, and invalidates FG keys", async () => {
        vi.mocked(fgService.bulkOthers).mockResolvedValueOnce({ count: 2 });
        const { result, store, invalidate } = setup(() => useActionFgItem());
        const body = { ids: [ITEM_ID, OTHER_ID], is_others: true };

        await act(async () => { await result.current.bulkOthers.mutateAsync(body); });

        expect(vi.mocked(fgService.bulkOthers).mock.calls).toEqual([[body]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Ubah Others", message: "Others 2 produk diubah" });
        expectFgKeysInvalidated(invalidate);
    });

    // QA Q1, S9a BR14: a write on a member item of an OPEN Projection answers 409 "Item dikelola Prodev".
    it.each([
        ["trash", () => vi.mocked(fgService.trash), (a: ReturnType<typeof useActionFgItem>) => a.trash.mutateAsync({ id: ITEM_ID, sku: "GOR-30" })],
        ["bulkStatus", () => vi.mocked(fgService.bulkStatus), (a: ReturnType<typeof useActionFgItem>) => a.bulkStatus.mutateAsync({ ids: [ITEM_ID], status: "DISCONTINUE" })],
        ["bulkOthers", () => vi.mocked(fgService.bulkOthers), (a: ReturnType<typeof useActionFgItem>) => a.bulkOthers.mutateAsync({ ids: [ITEM_ID], is_others: true })],
    ])("%s shows the server message of a 409 'Item dikelola Prodev', not the retry text (QA Q1)", async (_name, service, run) => {
        service().mockRejectedValueOnce(new ApiClientError(409, "Item dikelola Prodev: Aurora", { success: false, code: "CONFLICT" }));
        const { result, store } = setup(() => useActionFgItem());

        await act(async () => { await expect(run(result.current)).rejects.toThrow(); });

        expect(store.get(errorAtom).message).toBe("Item dikelola Prodev: Aurora");
    });

    it("permanentDelete calls the service with the id and toasts the SKU, then invalidates FG keys", async () => {
        vi.mocked(fgService.permanentDelete).mockResolvedValueOnce({ count: 1 });
        const { result, store, invalidate } = setup(() => useActionFgItem());

        await act(async () => { await result.current.permanentDelete.mutateAsync({ id: ITEM_ID, sku: "GOR-30" }); });

        expect(vi.mocked(fgService.permanentDelete).mock.calls).toEqual([[ITEM_ID]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Hapus Permanen", message: "Produk GOR-30 dihapus permanen" });
        expectFgKeysInvalidated(invalidate);
    });

    it("a failed restore shows what to do, not the server message, and invalidates nothing", async () => {
        const error = new ApiClientError(409, "Item ini tidak ada di Sampah.");
        vi.mocked(fgService.restore).mockRejectedValueOnce(error);
        const { result, store, invalidate } = setup(() => useActionFgItem());

        await act(async () => { await expect(result.current.restore.mutateAsync({ id: ITEM_ID, sku: "GOR-30" })).rejects.toBe(error); });

        expect(store.get(errorAtom)).toMatchObject({ message: "Produk belum dipulihkan. Coba lagi." });
        expect(invalidate).not.toHaveBeenCalled();
    });
});

describe("useActionFgPlanPurchase (BR10 bulk Rencanakan Pembelian)", () => {
    it("sends one body with every id, toasts the changed count, and invalidates FG keys", async () => {
        vi.mocked(fgService.bulkPlanPurchase).mockResolvedValueOnce({ count: 2 });
        const { result, store, invalidate } = setup(() => useActionFgPlanPurchase());
        const body = { ids: [ITEM_ID, OTHER_ID], plan_purchase: true };

        await act(async () => { await result.current.bulkPlanPurchase.mutateAsync(body); });

        expect(vi.mocked(fgService.bulkPlanPurchase).mock.calls).toEqual([[body]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Rencanakan Pembelian", message: "2 produk diubah" });
        expectFgKeysInvalidated(invalidate);
    });

    it("a refused batch (409) raises no toast, because the panel Alert lists its SKUs, and invalidates nothing", async () => {
        const error = new ApiClientError(409, "Item punya supplier", { code: "ITEM_HAS_SUPPLIERS" });
        vi.mocked(fgService.bulkPlanPurchase).mockRejectedValueOnce(error);
        const { result, store, invalidate } = setup(() => useActionFgPlanPurchase());

        await act(async () => {
            await expect(result.current.bulkPlanPurchase.mutateAsync({ ids: [ITEM_ID], plan_purchase: false })).rejects.toBe(error);
        });

        expect(store.get(errorAtom).message).toBe("");
        expect(invalidate).not.toHaveBeenCalled();
    });

    it("a failed bulk change that is not a refusal shows the retry message", async () => {
        const error = new ApiClientError(500, "Server error", { code: "INTERNAL" });
        vi.mocked(fgService.bulkPlanPurchase).mockRejectedValueOnce(error);
        const { result, store } = setup(() => useActionFgPlanPurchase());

        await act(async () => {
            await expect(result.current.bulkPlanPurchase.mutateAsync({ ids: [ITEM_ID], plan_purchase: true })).rejects.toBe(error);
        });

        expect(store.get(errorAtom)).toMatchObject({ message: "Rencanakan Pembelian belum diubah. Coba lagi." });
    });
});

describe("FG writers refresh the Recommendation reads (T19, BR14b, BR22)", () => {
    const trashArgs = { id: ITEM_ID, sku: "GOR-30" };
    const trashWithRecipeArgs = { id: ITEM_ID, sku: "GOR-30", recipe: { version: 3 } };

    it.each([
        ["Trash", trashArgs],
        ["Trash with the recipe delete", trashWithRecipeArgs],
    ] as const)("a successful FG %s fetches the unit with its fingerprint, the totals, and the Sheet list again", async (_name, args) => {
        vi.mocked(fgService.trash).mockResolvedValueOnce(itemRow());
        const { result, client } = setup(() => useActionFgItem());
        const reads = observeRecommendationReads(client);
        await reads.ready();

        await act(async () => { await result.current.trash.mutateAsync(args); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("a successful FG restore fetches the unit with its fingerprint, the totals, and the Sheet list again", async () => {
        vi.mocked(fgService.restore).mockResolvedValueOnce(itemRow());
        const { result, client } = setup(() => useActionFgItem());
        const reads = observeRecommendationReads(client);
        await reads.ready();

        await act(async () => { await result.current.restore.mutateAsync(trashArgs); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("a successful FG plan_purchase bulk change fetches the Recommendation reads again", async () => {
        vi.mocked(fgService.bulkPlanPurchase).mockResolvedValueOnce({ count: 1 });
        const { result, client } = setup(() => useActionFgPlanPurchase());
        const reads = observeRecommendationReads(client);
        await reads.ready();

        await act(async () => { await result.current.bulkPlanPurchase.mutateAsync({ ids: [ITEM_ID], plan_purchase: true }); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it.each([
        ["Trash", () => vi.mocked(fgService.trash), (hook: ReturnType<typeof useActionFgItem>) => hook.trash.mutateAsync(trashArgs)],
        ["Trash with the recipe delete", () => vi.mocked(fgService.trash), (hook: ReturnType<typeof useActionFgItem>) => hook.trash.mutateAsync(trashWithRecipeArgs)],
        ["restore", () => vi.mocked(fgService.restore), (hook: ReturnType<typeof useActionFgItem>) => hook.restore.mutateAsync(trashArgs)],
    ] as const)("a failed FG %s fetches no Recommendation read again", async (_name, service, run) => {
        service().mockRejectedValueOnce(new ApiClientError(409, "Konflik", { success: false, code: "CONFLICT" }));
        const { result, client } = setup(() => useActionFgItem());
        const reads = observeRecommendationReads(client);
        await reads.ready();

        await act(async () => { await expect(run(result.current)).rejects.toThrow(); });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });

    it("an FG restore that brings back a WO above 0 turns a CONFIRMED_EMPTY unit into DRAFT, with done one lower (P1-R6-F3)", async () => {
        vi.mocked(fgService.restore).mockResolvedValueOnce(itemRow());
        const { result, client } = setup(() => useActionFgItem());
        const reads = observeRecommendationReads(client, restoreIntoConfirmedEmpty);
        await reads.ready();
        await expectConfirmedEmptyBefore(reads);

        await act(async () => { await result.current.restore.mutateAsync(trashArgs); });

        await expectRestoredUnitDraft(reads);
        reads.stop();
    });
});

describe("useActionFgItemReport", () => {
    it("exports the CSV of the given body and saves it with the FG file name", async () => {
        const body = { scope: "SELECTED" as const, selected_ids: [ITEM_ID] };
        const blob = new Blob(["SKU\r\n"], { type: "text/csv" });
        vi.mocked(fgService.reportCsv).mockResolvedValueOnce(blob);
        const { result, store } = setup(() => useActionFgItemReport());

        await act(async () => { await result.current.exportCsv(body); });

        expect(vi.mocked(fgService.reportCsv).mock.calls).toEqual([[body]]);
        expect(vi.mocked(downloadTableReportCsv).mock.calls).toEqual([[blob, "daftar-item-fg.csv"]]);
        expect(store.get(notificationAtom)).toMatchObject({ message: "CSV berhasil diunduh" });
    });
});
