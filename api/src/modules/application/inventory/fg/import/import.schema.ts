import { z } from "zod";

export const FG_IMPORT_HEADERS = {
    slug:         "SLUG",
    code:         "CODE",
    safety:       "SAFETY",
    name:         "NAME",
    category:     "CATEGORY",
    gender:       "GENDER",
    size:         "SIZE",
    uom:          "UOM",
    distribution: "DISTRIBUTION",
    zValue:       "Z VALUE",
    leadTime:     "LEAD TIME",
} as const;

// Google Sheet: A..I — 9 kolom pertama, tanpa Z VALUE / LEAD TIME
export const FG_SHEET_HEADERS = [
    FG_IMPORT_HEADERS.slug,
    FG_IMPORT_HEADERS.code,
    FG_IMPORT_HEADERS.safety,
    FG_IMPORT_HEADERS.name,
    FG_IMPORT_HEADERS.category,
    FG_IMPORT_HEADERS.gender,
    FG_IMPORT_HEADERS.size,
    FG_IMPORT_HEADERS.uom,
    FG_IMPORT_HEADERS.distribution,
] as const;

export const EXPORT_DISPLAY_HEADERS = {
    status:    "STATUS",
    updatedBy: "UPDATED BY",
} as const;

export const EXPORT_ALL_HEADERS = {
    ...FG_IMPORT_HEADERS,
    ...EXPORT_DISPLAY_HEADERS,
} as const;

export const EXPORT_COLUMN_KEYS = Object.keys(EXPORT_ALL_HEADERS) as Array<keyof typeof EXPORT_ALL_HEADERS>;

const sanitizeString = (val: unknown): unknown => {
    if (typeof val !== "string") return undefined;
    const trimmed = val.trim();
    return trimmed === "" ? undefined : trimmed;
};

const sanitizeNumber = (val: unknown): unknown => {
    if (val === null || val === undefined || val === "") return undefined;
    if (typeof val === "string") {
        const cleaned = val.replace(/[%,\s]/g, "");
        if (cleaned === "") return undefined;
        const num = Number(cleaned);
        return isNaN(num) ? undefined : num;
    }
    return val;
};

const normalizeGender = (val: unknown): unknown => {
    if (typeof val !== "string") return "UNISEX";
    const v = val.toLowerCase().trim();
    if (["women", "woman", "wanita"].includes(v)) return "WOMEN";
    if (["men", "man", "pria"].includes(v)) return "MEN";
    return "UNISEX";
};

export const FGImportRowSchema = z.object({
    [FG_IMPORT_HEADERS.slug]:         z.preprocess(sanitizeString, z.string().optional()),
    [FG_IMPORT_HEADERS.code]:         z.string().min(1, "CODE wajib diisi").regex(/^\S+$/, "CODE tidak boleh ada spasi"),
    [FG_IMPORT_HEADERS.name]:         z.string().min(1, "NAME wajib diisi").max(100),
    [FG_IMPORT_HEADERS.category]:     z.preprocess(sanitizeString, z.string().max(100).optional()),
    [FG_IMPORT_HEADERS.gender]:       z.preprocess(normalizeGender, z.enum(["UNISEX", "MEN", "WOMEN"]).default("UNISEX")),
    [FG_IMPORT_HEADERS.size]:         z.preprocess(sanitizeNumber, z.coerce.number().int().min(1, "SIZE minimal 1")),
    [FG_IMPORT_HEADERS.uom]:          z.preprocess(sanitizeString, z.string().max(50).optional()),
    [FG_IMPORT_HEADERS.distribution]: z.preprocess(sanitizeNumber, z.coerce.number().min(0).optional().default(0)),
    [FG_IMPORT_HEADERS.safety]:       z.preprocess(sanitizeNumber, z.coerce.number().min(0).optional().default(0)),
    [FG_IMPORT_HEADERS.zValue]:       z.preprocess(sanitizeNumber, z.coerce.number().min(0).optional()),
    [FG_IMPORT_HEADERS.leadTime]:     z.preprocess(sanitizeNumber, z.coerce.number().int().min(1).optional()),
});
export type FGImportRowDTO = z.input<typeof FGImportRowSchema>;

// 4-pair base schemas (R005)
export const RequestFGImportSchema = z.object({
    import_id: z.string().uuid("Import ID tidak valid"),
    mode:      z.enum(["skip", "update"]).default("update"),
});
export type RequestFGImportDTO = z.input<typeof RequestFGImportSchema>;

export const ResponseFGImportSchema = z.object({
    import_id: z.string(),
    total:     z.number(),
    valid:     z.number(),
    invalid:   z.number(),
});
export type ResponseFGImportDTO = z.infer<typeof ResponseFGImportSchema>;

export const ParamFGImportSchema = z.object({
    import_id: z.string().uuid("Import ID tidak valid"),
});
export type ParamFGImportDTO = z.input<typeof ParamFGImportSchema>;

// TS-only types (no Zod parse at FE)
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
    slug: string | null;
    errors: string[];    // Zod failures — row skipped by worker if non-empty
    warnings: string[];  // non-fatal (update/create/CODE berubah/restore) — row tetap diproses
};

export type ResponseFGImportPreviewDTO = ResponseFGImportDTO & {
    rows: FGImportPreviewRow[];
    createdAt: number;
};

export type ResponseEnqueueFGImportDTO = {
    import_id: string;
    jobId: string;
    state: "queued";
};

export type ImportJobState =
    | "queued" | "active" | "completed" | "failed"
    | "delayed" | "waiting-children" | "prioritized" | "unknown";

export type FGImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[];
};

export type ResponseFGImportStatusDTO = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: FGImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};

// Job payload (used by queue + worker)
export const FGImportJobPayloadSchema = z.object({
    import_id:  z.string().uuid(),
    mode:       z.enum(["skip", "update"]),
    actorEmail: z.string().email(),
});
export type FGImportJobPayloadDTO = z.infer<typeof FGImportJobPayloadSchema>;
export type FGImportJobPayload = FGImportJobPayloadDTO;
