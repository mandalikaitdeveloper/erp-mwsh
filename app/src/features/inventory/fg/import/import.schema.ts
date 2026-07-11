import { z } from "zod";

// Mirror of api-erp-mandalika fg/import/import.schema.ts (origin/staging
// def2018). The import was rebuilt: the preview summary is just total/valid/
// invalid (no impact tags or NEW/UPDATE/RESTORE aggregates), each row carries
// `errors` (skip the row) and `warnings` (non-fatal, e.g. SLUG↔CODE mismatch),
// and the cache timestamp is `createdAt`. Responses are plain types (apiFetch
// does not runtime-validate); only the execute request is a Zod schema.
// SLUG replaces UID as the identity column (round-trip from FG export).

export const RequestExecuteFGImportSchema = z.object({
    import_id: z.string().uuid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestExecuteFGImportDTO = z.infer<typeof RequestExecuteFGImportSchema>;

export type ImportMode = "skip" | "update";

// CSV header SSOT — mirrors FG_IMPORT_HEADERS order in the BE import schema.
// Column A = SLUG (identity, round-trips from FG export). Display-only STATUS /
// UPDATED BY columns are ignored by the importer and not listed here.
export const FG_IMPORT_HEADERS = [
    "SLUG",
    "CODE",
    "SAFETY",
    "NAME",
    "CATEGORY",
    "GENDER",
    "SIZE",
    "UOM",
    "DISTRIBUTION",
    "Z VALUE",
    "LEAD TIME",
] as const;

export type FGImportPreviewRow = {
    code: string;
    name: string;
    gender: "UNISEX" | "MEN" | "WOMEN";
    size: number;
    category: string | null;
    uom: string | null;
    distribution_percentage: number;
    safety_percentage: number;
    z_value: number | null;
    lead_time: number | null;
    slug: string | null; // identity round-trip — from export, do not edit manually
    errors: string[]; // Zod failures — row skipped by the worker if non-empty
    warnings: string[]; // non-fatal (create/update/CODE change/restore) — row still processed
};

export type ResponseFGImport = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};

export type ResponseFGImportPreview = ResponseFGImport & {
    rows: FGImportPreviewRow[];
    createdAt: number;
};

export type ResponseEnqueueFGImport = {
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

export type FGImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[];
};

export type ResponseFGImportStatus = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: FGImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
