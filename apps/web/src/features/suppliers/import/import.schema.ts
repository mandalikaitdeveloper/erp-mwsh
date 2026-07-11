import { z } from "zod";

export const RequestExecuteSupplierImportSchema = z.object({
    import_id: z.string().uuid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).optional().default("update"),
});
export type RequestExecuteSupplierImportDTO = z.infer<typeof RequestExecuteSupplierImportSchema>;

// 1:1 mirror of the mandalika supplier `import.schema.ts` SupplierImportPreviewRow
// (a9f2ea2). The CSV columns are SLUG/CODE/NAME/COUNTRY/PHONE/CURRENCY/SOURCE/ADDRESS;
// each preview row echoes the sanitized values plus per-row fatal `errors` (row
// skipped) and non-fatal `warnings` (4-case SLUG matrix — row still processed).
// Blank SLUG is derived from NAME on the server; blank CODE auto-generates on execute.
export type SupplierImportPreviewRow = {
    slug: string | null;
    code: string | null;
    name: string;
    country: string | null;
    phone: string | null;
    currency: "IDR" | "USD" | "CNY" | "EUR";
    source: "LOCAL" | "IMPORT";
    addresses: string | null;
    errors: string[];
    warnings: string[];
};

export type ResponseSupplierImport = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};

export type ResponseSupplierImportPreview = ResponseSupplierImport & {
    rows: SupplierImportPreviewRow[];
    createdAt: number;
};

export type ResponseEnqueueSupplierImport = {
    import_id: string;
    jobId: string;
    state: "queued";
};

export type ImportJobState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";

export type SupplierImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[];
};

export type ResponseSupplierImportStatus = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: SupplierImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};

export type ImportMode = "skip" | "update";
