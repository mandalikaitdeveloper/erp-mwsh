import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import { invalidateRecipeBom } from "@/lib/recipe-bom-cache";
import type { RecipeImportModeDTO, RequestFGRecipeImportDTO, ResponseFGRecipeImportPreviewDTO, ResponseEnqueueFGRecipeImportDTO } from "@erp/shared/forecast/recipe/import/import.schema";
import { forecastRmKeys } from "../../rm/rm.queries";
import { recipeImportQueries } from "./import.queries";
import * as service from "./import.service";

export function useActionRecipeImport() {
    const preview = useMutation<ResponseFGRecipeImportPreviewDTO, ApiClientError, File>({ mutationKey: ["forecast.recipe.import", "preview"], mutationFn: file => service.preview(file) });
    const execute = useMutation<ResponseEnqueueFGRecipeImportDTO, ApiClientError, RequestFGRecipeImportDTO>({ mutationKey: ["forecast.recipe.import", "execute"], mutationFn: body => service.execute(body) });
    return { preview, execute };
}

export function useRecipeImportPreview(id: string) {
    return useQuery(recipeImportQueries.preview(id));
}

export function useRecipeImportStatus(id: string) {
    const query = useQuery(recipeImportQueries.status(id));
    const client = useQueryClient();
    const invalidated = useRef(new Set<string>());
    const done = query.data?.state === "completed";
    const failed = query.data?.state === "failed";
    useEffect(() => {
        if (!id || (!done && !failed) || invalidated.current.has(id)) return;
        invalidated.current.add(id);
        void invalidateRecipeBom(client);
        void client.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" });
    }, [id, done, failed, client]);
    return { ...query, done, failed, progress: query.data?.progress ?? 0, result: query.data?.result };
}

export function useRecipeImportWizard() {
    const actions = useActionRecipeImport();
    const [step, setStep] = useState<"upload" | "preview" | "execute" | "result">("upload");
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<ResponseFGRecipeImportPreviewDTO | null>(null);
    const [mode, setMode] = useState<RecipeImportModeDTO | null>(null);
    const [submittedId, setSubmittedId] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState(false);
    const generation = useRef(0);
    const busy = useRef(false);
    const status = useRecipeImportStatus(submittedId);
    useEffect(() => { if (submittedId && (status.done || status.failed)) setStep("result"); }, [submittedId, status.done, status.failed]);
    const restart = () => {
        generation.current++; busy.current = false; setPending(false);
        setFile(null); setPreview(null); setMode(null); setSubmittedId(""); setError(null); setStep("upload");
        actions.preview.reset(); actions.execute.reset();
    };
    const selectFile = (next: File | null) => { restart(); setFile(next); };
    const upload = async () => {
        if (!file || busy.current) return;
        if (!file.name.toLowerCase().endsWith(".csv") || file.size > 10 * 1024 * 1024 || file.size === 0) { setError("Pilih file CSV berisi data, maksimal 10 MiB."); return; }
        const token = generation.current; busy.current = true; setPending(true); setError(null);
        try {
            const next = await actions.preview.mutateAsync(file);
            if (token !== generation.current) return;
            setPreview(next); setStep("preview");
        } catch (cause) { if (token === generation.current) setError(cause instanceof Error ? cause.message : "Gagal memproses file."); }
        finally { if (token === generation.current) { busy.current = false; setPending(false); } }
    };
    const execute = async () => {
        if (!preview || !mode || preview.valid_fg === 0 || busy.current || submittedId) return;
        const token = generation.current; busy.current = true; setPending(true); setError(null);
        try {
            const response = await actions.execute.mutateAsync({ import_id: preview.import_id, mode });
            if (token !== generation.current) return;
            setSubmittedId(response.import_id); setStep("execute");
        } catch (cause) { if (token === generation.current) setError(cause instanceof Error ? cause.message : "Gagal menjalankan import."); }
        finally { if (token === generation.current) { busy.current = false; setPending(false); } }
    };
    return { step, file, preview, mode, setMode, importId: preview?.import_id ?? "", status, error, pending, restart, selectFile, upload, execute };
}
