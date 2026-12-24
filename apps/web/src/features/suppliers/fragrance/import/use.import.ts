import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { fragranceImportQueries } from "./import.queries";
import * as fragranceImportService from "./import.service";
import type { ResponseFragranceImport, ResponseEnqueueFragranceImport, ImportMode } from "./import.schema";
import { FRAGRANCE_SUPPLIER_KEY } from "../fragrance.queries";
import { invalidateRecommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";

export function useFragranceImportActions() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    // Both mutations need onError so a failed preview (non-CSV 400) or execute
    // (409 in-progress, 400 expired preview) surfaces a toast instead of failing
    // silently with the wizard stuck. The wizard also try/catches mutateAsync.
    const preview = useMutation<ResponseFragranceImport, ApiClientError, File>({
        mutationFn: (file) => fragranceImportService.preview(file),
        onSuccess: (r) => setNotif({ title: "Preview Import", message: `${r.valid}/${r.total} baris valid` }),
        onError: (err) => setError({ message: err.message || "Gagal memproses file import" }),
    });

    const execute = useMutation<ResponseEnqueueFragranceImport, ApiClientError, { importId: string; mode: ImportMode }>({
        mutationFn: ({ importId, mode }) => fragranceImportService.execute(importId, mode),
        onSuccess: () => setNotif({ title: "Import", message: "Import diproses di latar belakang" }),
        onError: (err) => setError({ message: err.message || "Gagal menjalankan import" }),
    });

    return {
        preview,
        execute,
        // Imported suppliers move the supplier fields and blockers of a Recommendation unit (T19, BR22).
        invalidateFragrance: async (): Promise<void> => {
            await Promise.all([
                qc.invalidateQueries({ queryKey: [FRAGRANCE_SUPPLIER_KEY], type: "all" }),
                invalidateRecommendationQueries(qc),
            ]);
        },
    };
}

export function useFragranceImportPreview(importId: string) {
    return useQuery(fragranceImportQueries.preview(importId));
}

export function useFragranceImportStatus(importId: string) {
    const q = useQuery(fragranceImportQueries.status(importId));
    return {
        ...q,
        done: q.data?.state === "completed",
        failed: q.data?.state === "failed",
        failedReason: q.data?.failedReason,
        progress: q.data?.progress ?? 0,
        result: q.data?.result,
    };
}
