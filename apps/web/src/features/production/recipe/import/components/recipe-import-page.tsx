import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Stepper } from "@/components/ui/stepper";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { RecipePageSearchSchema } from "@/features/production/recipe/recipe-search";
import type {
    ProductionRecipeImportModeDTO,
    ResponseProductionRecipeImportPreviewDTO,
} from "@erp/shared/production/recipe/import/import.schema";
import { useActionRecipeImport, useRecipeImportStatus } from "../use.import";
import {
    RECIPE_IMPORT_STEPS,
    RECIPE_IMPORT_UNCERTAIN_DESCRIPTION,
    RECIPE_IMPORT_UNCERTAIN_TITLE,
    canStartRecipeImport,
    importStepOf,
    uploadErrorMessage,
} from "../import-view";
import { ImportExecuteSection } from "./import-execute-section";
import { ImportPreviewSection } from "./import-preview-section";
import { ImportResultSection } from "./import-result-section";
import { ImportUploadSection } from "./import-upload-section";

const PAGE_TITLE = "Import Resep CSV";

/** The import wizard of the recipes (ui.md → Import page): upload, review and mode, process, result. */
export function RecipeImportPage() {
    usePageTitle(PAGE_TITLE);
    const { preview, execute } = useActionRecipeImport();
    const [uploaded, setUploaded] = useState<ResponseProductionRecipeImportPreviewDTO | null>(null);
    const [mode, setMode] = useState<ProductionRecipeImportModeDTO | undefined>(undefined);
    // The import id of the started job. The status poll stays idle until it is set.
    const [submittedId, setSubmittedId] = useState("");
    // The start whose answer was lost. The user starts again: the same import id answers with the same job.
    const [startUncertain, setStartUncertain] = useState(false);
    // Set before the first request is sent, so a second click before the next render sends nothing (FS10).
    const starting = useRef(false);
    const status = useRecipeImportStatus(submittedId);
    const step = importStepOf({
        hasPreview: uploaded !== null,
        submitted: submittedId !== "",
        jobState: status.data?.state,
    });

    const onUpload = async (file: File) => {
        const result = await preview.mutateAsync(file).catch(() => null);
        if (result) setUploaded(result);
    };

    const onExecute = async () => {
        if (!uploaded || !mode || starting.current) return;
        starting.current = true;
        setStartUncertain(false);
        try {
            const job = await execute.mutateAsync({ importId: uploaded.import_id, mode }).catch((error: unknown) => {
                if (classifyMutationOutcome(error) === "uncertain") setStartUncertain(true);
                return null;
            });
            if (job) setSubmittedId(job.import_id);
        } finally {
            starting.current = false;
        }
    };

    const restart = () => {
        setUploaded(null);
        setMode(undefined);
        setSubmittedId("");
        setStartUncertain(false);
    };

    return (
        <section className="flex w-full flex-col gap-5">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">{PAGE_TITLE}</h1>
                <Button variant="outline" size="sm" asChild>
                    <Link to="/production/recipe" search={() => RecipePageSearchSchema.parse({})}>Kembali ke Resep</Link>
                </Button>
            </header>
            <Stepper steps={RECIPE_IMPORT_STEPS} current={step} />
            {step === 0 && (
                <ImportUploadSection
                    pending={preview.isPending}
                    errorText={uploadErrorMessage(preview.error)}
                    onUpload={(file) => void onUpload(file)}
                />
            )}
            {uploaded && submittedId === "" && (
                <>
                    <ImportPreviewSection preview={uploaded} onChangeFile={restart} />
                    {startUncertain && (
                        <MutationOutcomeNotice title={RECIPE_IMPORT_UNCERTAIN_TITLE} description={RECIPE_IMPORT_UNCERTAIN_DESCRIPTION} />
                    )}
                    <ImportExecuteSection
                        mode={mode}
                        onModeChange={setMode}
                        canStart={canStartRecipeImport({ mode, validFg: uploaded.valid_fg })}
                        pending={execute.isPending}
                        onExecute={() => void onExecute()}
                    />
                </>
            )}
            {submittedId !== "" && (
                <ImportResultSection
                    status={status.data}
                    loadFailed={status.isError}
                    onRetry={() => void status.refetch()}
                    onRestart={restart}
                />
            )}
        </section>
    );
}
