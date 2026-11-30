import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { ApiClientError } from "@/lib/api";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { errorAtom, notificationAtom } from "@/shared/store";
import type {
    ProductionRecipeImportModeDTO,
    ResponseEnqueueProductionRecipeImportDTO,
    ResponseProductionRecipeImportPreviewDTO,
} from "@erp/shared/production/recipe/import/import.schema";
import { PRODUCTION_RECIPE_KEY } from "../recipe.queries";
import { productionRecipeImportQueries } from "./import.queries";
import * as importService from "./import.service";

const EXECUTE_FAILED_MESSAGE = "Import belum dijalankan. Coba lagi.";

// ─── ACTION (preview upload and execute) ───────────────────────────
// The preview error stays in the mutation: the page shows it as an Alert in the upload step (DS-M).
export function useActionRecipeImport() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);

    const preview = useMutation<ResponseProductionRecipeImportPreviewDTO, ApiClientError, File>({
        mutationFn: (file) => importService.preview(file),
    });

    const execute = useMutation<ResponseEnqueueProductionRecipeImportDTO, ApiClientError, { importId: string; mode: ProductionRecipeImportModeDTO }>({
        mutationFn: ({ importId, mode }) => importService.execute(importId, mode),
        onSuccess: () => setNotif({ title: "Import", message: "Import diproses di latar belakang" }),
        // A lost answer shows the uncertain notice on the page, not a failure toast (FS12).
        onError: (error) => {
            if (classifyMutationOutcome(error) !== "uncertain") setError({ message: EXECUTE_FAILED_MESSAGE });
        },
    });

    return { preview, execute };
}

// ─── READ (job status) ─────────────────────────────────────────────
// The status query polls until the job is completed or failed (see import.queries.ts).
export function useRecipeImportStatus(importId: string) {
    const qc = useQueryClient();
    const query = useQuery(productionRecipeImportQueries.status(importId));
    const state = query.data?.state;
    const done = state === "completed";
    const failed = state === "failed";
    const terminal = done || failed;

    // Invalidate the recipe root once per import id. A failed job still invalidates: earlier chunks are already written (FD05).
    const invalidated = useRef(new Set<string>());
    useEffect(() => {
        if (!terminal || invalidated.current.has(importId)) return;
        invalidated.current.add(importId);
        void qc.invalidateQueries({ queryKey: [PRODUCTION_RECIPE_KEY], type: "all" });
    }, [terminal, importId, qc]);

    return { ...query, done, failed };
}
