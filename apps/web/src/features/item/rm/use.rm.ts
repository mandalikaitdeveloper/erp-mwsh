import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import { printTableReportInHost } from "@/lib/utils/print-host";
import { renderItemReport } from "@/features/item/item-print";
import type { ApiClientError } from "@/lib/api";
import { cleanTrashResultMessage } from "@/lib/clean-trash-message";
import { permanentDeleteRefusalText, trashActiveWorkText } from "../item-messages";
import { notificationAtom, errorAtom } from "@/shared/store";
import type {
  BulkOthersItemDTO,
  BulkStatusItemDTO,
  QueryItemDTO,
  RequestCreateRmItemDTO,
  RequestReportRmItemDTO,
  RequestUpdateRmItemDTO,
  ResponseBulkOthersItemDTO,
  ResponseBulkStatusItemDTO,
  ResponseCleanTrashItemDTO,
  ResponseItemDTO,
  ResponseReportRmItemDTO,
} from "@erp/shared/item/item.schema";
import { UNIT_PICKER_KEY } from "@/features/master/unit/unit.queries";
import { invalidateRecommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import { ITEM_CATEGORY_KEY } from "../category/category.queries";
import { ITEM_RM_KEY, itemRmQueries } from "./rm.queries";
import * as rmService from "./rm.service";

// ─── READ ──────────────────────────────────────────────────────────
export function useRmItems(params: QueryItemDTO) {
  return useQuery(itemRmQueries.list(params));
}

const RM_TRASH_COUNT_QUERY: QueryItemDTO = { view: "trash", page: 1, take: 1 };

/** The whole Trash count of the type, without the list filters (DS-B06). Runs only while a filter narrows Sampah. */
export function useRmTrashTotal(enabled: boolean) {
  return useQuery({ ...itemRmQueries.list(RM_TRASH_COUNT_QUERY), enabled });
}

export function useRmItem(id: string | undefined) {
  return useQuery({
    queryKey: itemRmQueries.detail(id ?? "").queryKey,
    queryFn: id ? itemRmQueries.detail(id).queryFn : skipToken,
  });
}

// Every RM write refreshes the RM root and the category lookup: a save can create a category (BR8).
// A save can also create a unit (BR21); its key is the query key of the Satuan picker (use.unit-picker).
// An RM change moves the rows, the fingerprint, and the totals of a Recommendation unit (T19, BR14b, BR22).
function useInvalidateItemRm() {
  const qc = useQueryClient();
  return (...extraKeys: string[]) => {
    void qc.invalidateQueries({ queryKey: [ITEM_RM_KEY], type: "all" });
    void qc.invalidateQueries({ queryKey: [ITEM_CATEGORY_KEY], type: "all" });
    extraKeys.forEach((key) => void qc.invalidateQueries({ queryKey: [key], type: "all" }));
    void invalidateRecommendationQueries(qc);
  };
}

// ─── WRITE ─────────────────────────────────────────────────────────
export function useFormRmItem() {
  const setNotif = useSetAtom(notificationAtom);
  const qc = useQueryClient();
  const invalidate = useInvalidateItemRm();

  const create = useMutation<ResponseItemDTO, ApiClientError, RequestCreateRmItemDTO>({
    mutationFn: (body) => rmService.create(body),
    onSuccess: (item) => {
      setNotif({ title: "Tambah Bahan Baku", message: `Bahan baku ${item.sku} ditambahkan` });
      invalidate(UNIT_PICKER_KEY);
    },
  });

  const update = useMutation<ResponseItemDTO, ApiClientError, { id: string; body: RequestUpdateRmItemDTO }>({
    mutationFn: ({ id, body }) => rmService.update(id, body),
    onSuccess: (item) => {
      setNotif({ title: "Ubah Bahan Baku", message: `Bahan baku ${item.sku} diperbarui` });
      invalidate(UNIT_PICKER_KEY);
    },
  });

  // Muat Ulang after a stale version: the row as the server holds it now, read past the cache (DS-M07).
  const reload = (id: string) => qc.query({ ...itemRmQueries.detail(id), staleTime: 0 });

  // The list refetch after a confirmed save. A failure returns false: it never throws and never toasts (DS-M07).
  const refreshAfterSave = async (): Promise<boolean> => {
    try {
      await qc.refetchQueries({ queryKey: [ITEM_RM_KEY], type: "active" }, { throwOnError: true });
      return true;
    } catch {
      return false;
    }
  };

  return { create, update, reload, refreshAfterSave };
}

// ─── ACTION (Trash lifecycle and bulk status) ──────────────────────
export function useActionRmItem() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateItemRm();

  // A single-row action takes the SKU for its toast. Only the id reaches the service.
  const trash = useMutation<ResponseItemDTO, ApiClientError, { id: string; sku: string }>({
    mutationFn: ({ id }) => rmService.trash(id),
    onSuccess: (_item, { sku }) => {
      setNotif({ title: "Hapus Bahan Baku", message: `Bahan baku ${sku} dipindah ke Sampah` });
      invalidate();
    },
    onError: (error) => setError({ message: trashActiveWorkText(error) ?? "Bahan baku belum dipindah ke Sampah. Coba lagi." }),
  });

  const restore = useMutation<ResponseItemDTO, ApiClientError, { id: string; sku: string }>({
    mutationFn: ({ id }) => rmService.restore(id),
    onSuccess: (_item, { sku }) => {
      setNotif({ title: "Pulihkan Bahan Baku", message: `Bahan baku ${sku} dipulihkan` });
      invalidate();
    },
    onError: () => setError({ message: "Bahan baku belum dipulihkan. Coba lagi." }),
  });

  const cleanTrash = useMutation<ResponseCleanTrashItemDTO, ApiClientError, void>({
    mutationFn: () => rmService.cleanTrash(),
    onSuccess: (result) => {
      setNotif({ title: "Kosongkan Sampah", message: cleanTrashResultMessage(result, "bahan baku", "punya data issuance, riwayat stok, atau dipakai di resep") });
      invalidate();
    },
    onError: () => setError({ message: "Sampah belum dikosongkan. Coba lagi." }),
  });

  // A bulk action names the count the server changed, not the count sent.
  const bulkStatus = useMutation<ResponseBulkStatusItemDTO, ApiClientError, BulkStatusItemDTO>({
    mutationFn: (body) => rmService.bulkStatus(body),
    onSuccess: (result) => {
      setNotif({ title: "Ubah Status", message: `Status ${result.count} bahan baku diubah` });
      invalidate();
    },
    onError: () => setError({ message: "Status bahan baku belum diubah. Coba lagi." }),
  });

  const bulkOthers = useMutation<ResponseBulkOthersItemDTO, ApiClientError, BulkOthersItemDTO>({
    mutationFn: (body) => rmService.bulkOthers(body),
    onSuccess: (result) => {
      setNotif({ title: "Ubah Others", message: `Others ${result.count} bahan baku diubah` });
      invalidate();
    },
    onError: () => setError({ message: "Others bahan baku belum diubah. Coba lagi." }),
  });

  const permanentDelete = useMutation<{ count: number }, ApiClientError, { id: string; sku: string }>({
    mutationFn: ({ id }) => rmService.permanentDelete(id),
    onSuccess: (_result, { sku }) => {
      setNotif({ title: "Hapus Permanen", message: `Bahan baku ${sku} dihapus permanen` });
      invalidate();
    },
    onError: (error, { sku }) => setError({
      message: permanentDeleteRefusalText(error, sku, "bahan baku", "Bahan baku") ?? "Bahan baku belum dihapus permanen. Coba lagi.",
    }),
  });

  return { trash, restore, cleanTrash, bulkStatus, bulkOthers, permanentDelete };
}

// ─── REPORT (export-csv: CSV download and print) ───────────────────
export function useActionRmItemReport() {
  return useActionTableReport<RequestReportRmItemDTO, ResponseReportRmItemDTO>({
    csv: (body) => rmService.reportCsv(body),
    report: (body) => rmService.report(body),
    render: renderItemReport,
    print: printTableReportInHost,
    filename: "daftar-item-rm.csv",
  });
}
