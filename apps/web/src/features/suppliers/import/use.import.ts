import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { supplierImportQueries } from "./import.queries";
import * as supplierImportService from "./import.service";
import type { ResponseSupplierImport, ResponseEnqueueSupplierImport, ImportMode } from "./import.schema";
import { SUPPLIER_KEY } from "../supplier.queries";
import { invalidateRecommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";

export function useSupplierImportActions() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    // Both mutations need onError so a failed preview (non-CSV 400) or execute
    // (409 in-progress, 400 expired preview) surfaces a toast instead of failing
    // silently with the wizard stuck. The wizard also try/catches mutateAsync.
    const preview = useMutation<ResponseSupplierImport, ApiClientError, File>({
        mutationFn: (file) => supplierImportService.preview(file),
        onSuccess: (r) => setNotif({ title: "Preview Import", message: `${r.valid}/${r.total} baris valid` }),
        onError: (err) => setError({ message: err.message || "Gagal memproses file import" }),
    });

    const execute = useMutation<ResponseEnqueueSupplierImport, ApiClientError, { importId: string; mode: ImportMode }>({
        mutationFn: ({ importId, mode }) => supplierImportService.execute(importId, mode),
        onSuccess: () => setNotif({ title: "Import", message: "Import diproses di latar belakang" }),
        onError: (err) => setError({ message: err.message || "Gagal menjalankan import" }),
    });

    return {
        preview,
        execute,
        // Imported suppliers move the supplier fields and blockers of a Recommendation unit (T19, BR22).
        invalidateSuppliers: async (): Promise<void> => {
            await Promise.all([
                qc.invalidateQueries({ queryKey: [SUPPLIER_KEY], type: "all" }),
                invalidateRecommendationQueries(qc),
            ]);
        },
    };
}

export function useSupplierImportPreview(importId: string) {
    return useQuery(supplierImportQueries.preview(importId));
}

export function useSupplierImportStatus(importId: string) {
    const q = useQuery(supplierImportQueries.status(importId));
    return {
        ...q,
        done: q.data?.state === "completed",
        failed: q.data?.state === "failed",
        failedReason: q.data?.failedReason,
        progress: q.data?.progress ?? 0,
        result: q.data?.result,
    };
}
