import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ItemImportPreviewResponseDTO } from "@erp/shared/item/import/import.schema";
import { invalidateRecommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import { ITEM_CATEGORY_KEY } from "../category/category.queries";
import { ITEM_FG_KEY } from "../fg/fg.queries";
import { ITEM_RM_KEY } from "../rm/rm.queries";
import { itemImportQueries } from "./import.queries";
import * as importService from "./import.service";
import type { ItemImportMode, ItemImportRoute } from "./import.service";

const MODE_MISMATCH_MESSAGE = "Import ini sudah dijalankan dengan mode lain. Unggah file lagi lalu pilih mode yang sama.";
const EXECUTE_FAILED_MESSAGE = "Import belum dijalankan. Coba lagi.";
const PREVIEW_FAILED_MESSAGE = "File belum bisa diproses. Periksa format file lalu unggah lagi.";

// The server message is not shown: the text says what happened and what to do (W03).
function executeErrorMessage(err: ApiClientError): string {
  if (apiErrorCode(err) === "IMPORT_MODE_MISMATCH") return MODE_MISMATCH_MESSAGE;
  return EXECUTE_FAILED_MESSAGE;
}

// ─── ACTION (preview upload and execute) ───────────────────────────
export function useActionItemImport(type: ItemImportRoute) {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);

  const preview = useMutation<ItemImportPreviewResponseDTO, ApiClientError, File>({
    mutationFn: (file) => importService.preview(type, file),
    onError: () => setError({ message: PREVIEW_FAILED_MESSAGE }),
  });

  const execute = useMutation<void, ApiClientError, { importId: string; mode: ItemImportMode }>({
    mutationFn: ({ importId, mode }) => importService.execute(type, importId, mode),
    onSuccess: () => setNotif({ title: "Import", message: "Import diproses di latar belakang" }),
    onError: (err) => setError({ message: executeErrorMessage(err) }),
  });

  return { preview, execute };
}

// ─── READ (preview of the import id in the URL, after a reload) ────
export function useItemImportPreview(type: ItemImportRoute, importId: string) {
  return useQuery(itemImportQueries.preview(type, importId));
}

// ─── READ (job status) ─────────────────────────────────────────────
// The status query polls until the job is completed or failed (see import.queries.ts).
export function useItemImportStatus(type: ItemImportRoute, importId: string) {
  const qc = useQueryClient();
  const query = useQuery(itemImportQueries.status(type, importId));
  const state = query.data?.state;
  const done = state === "completed";
  const failed = state === "failed";
  const terminal = done || failed;

  // Invalidate once per import id. A failed job still invalidates: earlier batches are already written.
  const invalidated = useRef(new Set<string>());
  useEffect(() => {
    if (!terminal || invalidated.current.has(importId)) return;
    invalidated.current.add(importId);
    const itemRoot = type === "fg" ? ITEM_FG_KEY : ITEM_RM_KEY;
    void qc.invalidateQueries({ queryKey: [itemRoot], type: "all" });
    void qc.invalidateQueries({ queryKey: [ITEM_CATEGORY_KEY], type: "all" });
    // Imported items move the rows and the totals of a Recommendation unit (T19, BR14b).
    void invalidateRecommendationQueries(qc);
  }, [terminal, importId, type, qc]);

  return { ...query, done, failed };
}
