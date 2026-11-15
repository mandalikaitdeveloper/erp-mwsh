import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { invalidateItemMasterListQueries } from "@/lib/rm-cache";
import { inventoryFgImportQueries } from "./import.queries";
import * as fgImportService from "./import.service";
import type {
    ResponseFGImport,
    ResponseEnqueueFGImport,
    ImportMode,
} from "./import.schema";

export function useFGImportActions() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const preview = useMutation<ResponseFGImport, ApiClientError, File>({
        mutationKey: ["inventory.fg.import", "preview"],
        mutationFn: (file) => fgImportService.preview(file),
        onSuccess: (r) =>
            setNotif({
                title: "Preview Import",
                message: `${r.valid}/${r.total} baris valid`,
            }),
        onError: (err) =>
            setError({ message: err.message || "Gagal memproses file import" }),
    });

    const execute = useMutation<
        ResponseEnqueueFGImport,
        ApiClientError,
        { importId: string; mode: ImportMode }
    >({
        mutationKey: ["inventory.fg.import", "execute"],
        mutationFn: ({ importId, mode }) => fgImportService.execute(importId, mode),
        onSuccess: () =>
            setNotif({
                title: "Import",
                message: "Import diproses di latar belakang",
            }),
        onError: (err) =>
            setError({ message: err.message || "Gagal menjalankan import" }),
    });

    return {
        preview,
        execute,
        // IM20: an import writes items that both menus list.
        invalidateFG: () => invalidateItemMasterListQueries(qc),
    };
}

export function useFGImportPreview(importId: string) {
    return useQuery(inventoryFgImportQueries.preview(importId));
}

export function useFGImportStatus(importId: string) {
    const q = useQuery(inventoryFgImportQueries.status(importId));
    const done = q.data?.state === "completed";
    return {
        ...q,
        done,
        failed: q.data?.state === "failed",
        progress: q.data?.progress ?? 0,
        result: q.data?.result,
    };
}
