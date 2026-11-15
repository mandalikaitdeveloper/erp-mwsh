import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { invalidateItemMasterListQueries } from "@/lib/rm-cache";
import { inventoryRmImportQueries } from "./import.queries";
import * as rmImportService from "./import.service";
import type { ResponseRMImportDTO as ResponseRMImport, ResponseEnqueueRMImportDTO as ResponseEnqueueRMImport, ImportMode } from "@erp/shared/inventory/rm/import/import.schema";

export function useRMImportActions() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    // Both mutations need onError so a failed preview (non-CSV 400) or execute
    // (409 in-progress, 400 expired preview) surfaces a toast instead of failing
    // silently with the wizard stuck. The wizard also try/catches mutateAsync.
    const preview = useMutation<ResponseRMImport, ApiClientError, File>({
        mutationFn: (file) => rmImportService.preview(file),
        onSuccess: (r) => setNotif({ title: "Preview Import", message: `${r.valid}/${r.total} baris valid` }),
        onError: (err) => setError({ message: err.message || "Gagal memproses file import" }),
    });

    const execute = useMutation<ResponseEnqueueRMImport, ApiClientError, { importId: string; mode: ImportMode }>({
        mutationFn: ({ importId, mode }) => rmImportService.execute(importId, mode),
        onSuccess: () => setNotif({ title: "Import", message: "Import diproses di latar belakang" }),
        onError: (err) => setError({ message: err.message || "Gagal menjalankan import" }),
    });

    return {
        preview,
        execute,
        // IM20: an import writes items that both menus list.
        invalidateRM: () => invalidateItemMasterListQueries(qc),
    };
}

export function useRMImportPreview(importId: string) {
    return useQuery(inventoryRmImportQueries.preview(importId));
}

export function useRMImportStatus(importId: string) {
    const q = useQuery(inventoryRmImportQueries.status(importId));
    return {
        ...q,
        done: q.data?.state === "completed",
        failed: q.data?.state === "failed",
        failedReason: q.data?.failedReason,
        progress: q.data?.progress ?? 0,
        result: q.data?.result,
    };
}
