import { ApiClientError } from "@/lib/api";
import type {
    ProductionRecipeImportModeDTO,
    ProductionRecipeImportRowStatusDTO,
    ProductionRecipeImportStateDTO,
} from "@erp/shared/production/recipe/import/import.schema";

// The four steps of the import wizard (ui.md → Import page).
export const RECIPE_IMPORT_STEPS = [
    { id: "upload", label: "Unggah CSV" },
    { id: "review", label: "Tinjau dan pilih mode" },
    { id: "process", label: "Proses Import" },
    { id: "result", label: "Hasil Import" },
] as const;

export const RECIPE_IMPORT_MODE_LABEL: Record<ProductionRecipeImportModeDTO, string> = {
    replace: "Ganti resep yang ada",
    append: "Tambahkan bahan ke resep yang ada",
};

const ROW_STATUS_LABEL: Record<ProductionRecipeImportRowStatusDTO, string> = {
    valid: "Valid",
    warning: "Peringatan",
    skipped: "Dilewati",
};

export const RECIPE_IMPORT_SIZE_MESSAGE = "File melebihi 10 MiB atau 50.000 baris. Pecah file, lalu unggah lagi.";
// A start whose answer was lost: the job may be queued. The same import id answers with the same job (FS12).
export const RECIPE_IMPORT_UNCERTAIN_TITLE = "Status import belum pasti";
export const RECIPE_IMPORT_UNCERTAIN_DESCRIPTION = "Import mungkin sudah diproses. Tekan Mulai Import lagi untuk memastikan statusnya.";
const UPLOAD_FAILED_MESSAGE = "File belum bisa diproses. Periksa format file lalu unggah lagi.";

// The step index of the wizard: 0 upload, 1 review and mode, 2 process, 3 result.
export function importStepOf(input: {
    hasPreview: boolean;
    submitted: boolean;
    jobState: ProductionRecipeImportStateDTO | undefined;
}): number {
    if (!input.hasPreview) return 0;
    if (!input.submitted) return 1;
    if (input.jobState === "completed" || input.jobState === "failed") return 3;
    return 2;
}

// Execute needs a chosen mode and at least one valid FG (BR16, BR17). The mode has no default.
export function canStartRecipeImport(input: { mode: ProductionRecipeImportModeDTO | undefined; validFg: number }): boolean {
    return input.mode !== undefined && input.validFg > 0;
}

export function previewStatusLabel(status: ProductionRecipeImportRowStatusDTO): string {
    return ROW_STATUS_LABEL[status];
}

export function previewIssueText(row: { errors: { message: string }[]; warnings: { message: string }[] }): string {
    return [...row.errors, ...row.warnings].map((issue) => issue.message).join("; ");
}

// A refused file: 413 names the limit, 400 shows the header text of the server (AC25, AC32).
export function uploadErrorMessage(error: unknown): string | null {
    if (!error) return null;
    if (error instanceof ApiClientError && error.status === 413) return RECIPE_IMPORT_SIZE_MESSAGE;
    if (error instanceof ApiClientError && error.status === 400) return error.message;
    return UPLOAD_FAILED_MESSAGE;
}
