import { z } from "zod";

export const RequestExecuteRMImportSchema = z.object({
    import_id: z.string().uuid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).optional().default("update"),
});
export type RequestExecuteRMImportDTO = z.infer<typeof RequestExecuteRMImportSchema>;

// 1:1 mirror of the mandalika `import.schema.ts` RMImportPreviewRow. The BE
// redesign (PR #51) moved to a SLUG+BARCODE two-phase identity matrix: `slug`
// is the write-once identity (blank/null → a new material, matched by BARCODE),
// and `warnings[]` carries per-row non-blocking notices (created/updated/restored
// impact, dedup hints). Supplier is still referenced by its **code** (the
// SUPPLIER column), validated against the DB in preview.
export type RMImportPreviewRow = {
    slug: string | null;
    barcode: string;
    name: string;
    category: string;
    unit: string;
    min_buy: number;
    min_stock: number;
    lead_time: number;
    supplier: string | null;
    price: number;
    errors: string[];
    warnings: string[];
};

export type ResponseRMImport = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};

export type ResponseRMImportPreview = ResponseRMImport & {
    rows: RMImportPreviewRow[];
    createdAt: number;
};

export type ResponseEnqueueRMImport = {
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

export type RMImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[];
};

export type ResponseRMImportStatus = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: RMImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};

export type ImportMode = "skip" | "update";
