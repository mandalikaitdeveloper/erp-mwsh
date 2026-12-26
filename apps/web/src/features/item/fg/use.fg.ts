import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import { printTableReportInHost } from "@/lib/utils/print-host";
import { renderItemReport } from "@/features/item/item-print";
import type { ApiClientError } from "@/lib/api";
import { cleanTrashResultMessage } from "@/lib/clean-trash-message";
import {
  componentUsedRefusal, itemHasSuppliersSkus, permanentDeleteRefusalText, prodevManagedText, trashActiveWorkText, trashRecipeOutcomeText,
} from "../item-messages";
import { notificationAtom, errorAtom } from "@/shared/store";
import type {
  BulkOthersItemDTO,
  BulkPlanPurchaseItemDTO,
  BulkStatusItemDTO,
  QueryFgItemDTO,
  RequestCreateFgItemDTO,
  RequestReportFgItemDTO,
  RequestUpdateFgItemDTO,
  ResponseBulkOthersItemDTO,
  ResponseBulkPlanPurchaseItemDTO,
  ResponseBulkStatusItemDTO,
  ResponseCleanTrashItemDTO,
  ResponseItemDTO,
  ResponseReportFgItemDTO,
} from "@erp/shared/item/item.schema";
import { PRODUCTION_RECIPE_KEY, productionRecipeQueries } from "@/features/production/recipe/recipe.queries";
import { ITEM_CATEGORY_KEY } from "../category/category.queries";
import { ITEM_RM_KEY } from "../rm/rm.queries";
import { newRecipeItemCount } from "./builder/builder-recipe";
import { ITEM_FG_KEY, itemFgQueries } from "./fg.queries";
import * as fgService from "./fg.service";
import { UNIT_PICKER_KEY } from "@/features/master/unit/unit.queries";
import { SIZE_PICKER_KEY } from "@/features/master/size/size.queries";
import { invalidateRecommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";

// ─── READ ──────────────────────────────────────────────────────────
export function useFgItems(params: QueryFgItemDTO) {
  return useQuery(itemFgQueries.list(params));
}

const FG_TRASH_COUNT_QUERY: QueryFgItemDTO = { view: "trash", page: 1, take: 1 };

/** The whole Trash count of the type, without the list filters (DS-B06). Runs only while a filter narrows Sampah. */
export function useFgTrashTotal(enabled: boolean) {
  return useQuery({ ...itemFgQueries.list(FG_TRASH_COUNT_QUERY), enabled });
}

export function useFgItem(id: string | undefined) {
  return useQuery({
    queryKey: itemFgQueries.detail(id ?? "").queryKey,
    queryFn: id ? itemFgQueries.detail(id).queryFn : skipToken,
  });
}

// Every FG write refreshes the FG root and the lookups a save can extend: a category (BR8), a unit and a size (BR21).
// The unit and size keys are the query keys of their pickers (master/unit/use.unit-picker, master/size/use.size-picker).
// An FG change (Trash, the recipe delete, restore, plan_purchase) moves the rows, the fingerprint, and the totals of a
// Recommendation unit (T19, BR14b, BR22).
function useInvalidateItemFg() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: [ITEM_FG_KEY], type: "all" });
    void qc.invalidateQueries({ queryKey: [ITEM_CATEGORY_KEY], type: "all" });
    void qc.invalidateQueries({ queryKey: [UNIT_PICKER_KEY], type: "all" });
    void qc.invalidateQueries({ queryKey: [SIZE_PICKER_KEY], type: "all" });
    void invalidateRecommendationQueries(qc);
  };
}

// F2: the recipe of the FG item to edit, read through the production queries (N5, FA03). `staleTime` 0: the Builder
// edits the copy that matches the item version it loaded (BR53). `enabled` false (no `production:recipe:read` and
// `write` key, or a create) sends no request.
export function useFgBuilderRecipe(itemId: string | undefined, enabled: boolean) {
  return useQuery({ ...productionRecipeQueries.detail(enabled && itemId !== undefined ? itemId : null), staleTime: 0 });
}

// ─── WRITE ─────────────────────────────────────────────────────────
// A save writes the item and, with a recipe, the lines and the new RM items (BR27). The version moved (BR53), so the
// recipe screens reload; the RM list reloads only when the save created RM items.
function savedMessage(base: string, newItems: number): string {
  return newItems > 0 ? `${base}. ${newItems} bahan baru dibuat.` : base;
}

export function useFormFgItem() {
  const setNotif = useSetAtom(notificationAtom);
  const qc = useQueryClient();
  const invalidateFg = useInvalidateItemFg();
  const invalidate = (newItems: number) => {
    invalidateFg();
    void qc.invalidateQueries({ queryKey: [PRODUCTION_RECIPE_KEY], type: "all" });
    if (newItems > 0) void qc.invalidateQueries({ queryKey: [ITEM_RM_KEY], type: "all" });
  };

  const create = useMutation<ResponseItemDTO, ApiClientError, RequestCreateFgItemDTO>({
    mutationFn: (body) => fgService.create(body),
    onSuccess: (item, body) => {
      const newItems = newRecipeItemCount(body.recipe);
      setNotif({ title: "Tambah Produk", message: savedMessage(`Produk ${item.sku} ditambahkan`, newItems) });
      invalidate(newItems);
    },
  });

  const update = useMutation<ResponseItemDTO, ApiClientError, { id: string; body: RequestUpdateFgItemDTO }>({
    mutationFn: ({ id, body }) => fgService.update(id, body),
    onSuccess: (item, { body }) => {
      const newItems = newRecipeItemCount(body.recipe);
      setNotif({ title: "Ubah Produk", message: savedMessage(`Produk ${item.sku} diperbarui`, newItems) });
      invalidate(newItems);
    },
  });

  // Muat Ulang after a stale version: the row as the server holds it now, read past the cache (DS-M07).
  const reload = (id: string) => qc.query({ ...itemFgQueries.detail(id), staleTime: 0 });

  // The list refetch after a confirmed save. A failure returns false: it never throws and never toasts (DS-M07).
  const refreshAfterSave = async (): Promise<boolean> => {
    try {
      await qc.refetchQueries({ queryKey: [ITEM_FG_KEY], type: "active" }, { throwOnError: true });
      return true;
    } catch {
      return false;
    }
  };

  return { create, update, reload, refreshAfterSave };
}

// ─── ACTION (Trash lifecycle and bulk status) ──────────────────────
export function useActionFgItem() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateItemFg();

  // A single-row action takes the SKU for its toast. Only the id and the item version reach the service.
  // A recipe delete answers 409 STALE_VERSION or 403, or its answer is lost, in the Hapus dialog: no toast (BR36, AC79, AC81, FS12).
  const trash = useMutation<ResponseItemDTO, ApiClientError, { id: string; sku: string; recipe?: { version: number } }>({
    mutationFn: ({ id, recipe }) => (recipe ? fgService.trash(id, recipe) : fgService.trash(id)),
    onSuccess: (_item, { sku, recipe }) => {
      setNotif({
        title: "Hapus Produk",
        message: recipe ? `Produk ${sku} dipindah ke Sampah dan resepnya dihapus` : `Produk ${sku} dipindah ke Sampah`,
      });
      invalidate();
    },
    onError: (error, { recipe }) => {
      if (recipe && trashRecipeOutcomeText(error) !== undefined) return;
      setError({ message: trashActiveWorkText(error) ?? prodevManagedText(error) ?? "Produk belum dipindah ke Sampah. Coba lagi." });
    },
  });

  const restore = useMutation<ResponseItemDTO, ApiClientError, { id: string; sku: string }>({
    mutationFn: ({ id }) => fgService.restore(id),
    onSuccess: (_item, { sku }) => {
      setNotif({ title: "Pulihkan Produk", message: `Produk ${sku} dipulihkan` });
      invalidate();
    },
    onError: () => setError({ message: "Produk belum dipulihkan. Coba lagi." }),
  });

  const cleanTrash = useMutation<ResponseCleanTrashItemDTO, ApiClientError, void>({
    mutationFn: () => fgService.cleanTrash(),
    onSuccess: (result) => {
      setNotif({ title: "Kosongkan Sampah", message: cleanTrashResultMessage(result, "produk", "punya data issuance, riwayat stok, atau resep") });
      invalidate();
    },
    onError: () => setError({ message: "Sampah belum dikosongkan. Coba lagi." }),
  });

  // A bulk action names the count the server changed, not the count sent.
  const bulkStatus = useMutation<ResponseBulkStatusItemDTO, ApiClientError, BulkStatusItemDTO>({
    mutationFn: (body) => fgService.bulkStatus(body),
    onSuccess: (result) => {
      setNotif({ title: "Ubah Status", message: `Status ${result.count} produk diubah` });
      invalidate();
    },
    onError: (error) => setError({ message: prodevManagedText(error) ?? "Status produk belum diubah. Coba lagi." }),
  });

  const bulkOthers = useMutation<ResponseBulkOthersItemDTO, ApiClientError, BulkOthersItemDTO>({
    mutationFn: (body) => fgService.bulkOthers(body),
    onSuccess: (result) => {
      setNotif({ title: "Ubah Others", message: `Others ${result.count} produk diubah` });
      invalidate();
    },
    onError: (error) => setError({ message: prodevManagedText(error) ?? "Others produk belum diubah. Coba lagi." }),
  });

  const permanentDelete = useMutation<{ count: number }, ApiClientError, { id: string; sku: string }>({
    mutationFn: ({ id }) => fgService.permanentDelete(id),
    onSuccess: (_result, { sku }) => {
      setNotif({ title: "Hapus Permanen", message: `Produk ${sku} dihapus permanen` });
      invalidate();
    },
    onError: (error, { sku }) => setError({
      message: permanentDeleteRefusalText(error, sku, "produk", "Item") ?? "Produk belum dihapus permanen. Coba lagi.",
    }),
  });

  return { trash, restore, cleanTrash, bulkStatus, bulkOthers, permanentDelete };
}

// ─── ACTION (BR10 bulk Rencanakan Pembelian) ───────────────────────
export function useActionFgPlanPurchase() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateItemFg();

  // A refused batch (409 ITEM_HAS_SUPPLIERS) changes no item: the batch is all or nothing (BR10).
  const bulkPlanPurchase = useMutation<ResponseBulkPlanPurchaseItemDTO, ApiClientError, BulkPlanPurchaseItemDTO>({
    mutationFn: (body) => fgService.bulkPlanPurchase(body),
    onSuccess: (result) => {
      setNotif({ title: "Rencanakan Pembelian", message: `${result.count} produk diubah` });
      invalidate();
    },
    // A refused batch (supplier or recipe) shows its SKUs in the panel Alert, so it raises no toast (DS-M01).
    onError: (error) => {
      const refused = itemHasSuppliersSkus(error) !== undefined || componentUsedRefusal(error) !== undefined;
      if (!refused) setError({ message: "Rencanakan Pembelian belum diubah. Coba lagi." });
    },
  });

  return { bulkPlanPurchase };
}

// ─── REPORT (export-csv: CSV download and print) ───────────────────
export function useActionFgItemReport() {
  return useActionTableReport<RequestReportFgItemDTO, ResponseReportFgItemDTO>({
    csv: (body) => fgService.reportCsv(body),
    report: (body) => fgService.report(body),
    filename: "daftar-item-fg.csv",
    render: renderItemReport,
    print: printTableReportInHost,
  });
}
