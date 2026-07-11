import { z } from "zod";

// ── Header map ────────────────────────────────────────────────────────────────
export const RM_IMPORT_HEADERS = {
    slug:     "SLUG",           // write-once identity — baru
    barcode:  "BARCODE",
    name:     "MATERIAL NAME",
    category: "CATEGORY",
    unit:     "UOM",
    moq:      "MOQ",
    minStock: "MIN STOCK",
    leadTime: "LEAD TIME",
    supplier: "SUPPLIER",
    price:    "PRICE",
} as const;

// ── Export constants ──────────────────────────────────────────────────────────
export const RM_EXPORT_DISPLAY_HEADERS = {
    currency: "CURRENCY",
    priceIdr: "PRICE IDR",
    updatedBy: "UPDATED BY",
} as const;

export const RM_EXPORT_ALL_HEADERS = {
    ...RM_IMPORT_HEADERS,
    ...RM_EXPORT_DISPLAY_HEADERS,
} as const;

// reason: Object.keys() widens to string[]; cast aman — RM_EXPORT_ALL_HEADERS adalah as-const object
export const RM_EXPORT_COLUMN_KEYS = Object.keys(
    RM_EXPORT_ALL_HEADERS,
) as Array<keyof typeof RM_EXPORT_ALL_HEADERS>;

export const RM_EXPORT_MAX_ROWS = 50_000;

// ── Sanitizers ────────────────────────────────────────────────────────────────
const sanitizeNumber = (val: unknown): unknown => {
    if (val === "" || val === null || val === undefined) return 0;
    if (typeof val === "string") {
        const cleaned = val.replace(/[%,\s]/g, "");
        const n = Number(cleaned);
        return isNaN(n) ? 0 : n;
    }
    return val;
};

const sanitizeString = (val: unknown): unknown => {
    if (typeof val === "string") {
        const trimmed = val.trim();
        return trimmed === "" ? undefined : trimmed;
    }
    return val;
};

// ── Row schema ────────────────────────────────────────────────────────────────
export const RMImportRowSchema = z.object({
    [RM_IMPORT_HEADERS.slug]:     z.preprocess(sanitizeString, z.string().optional()),
    [RM_IMPORT_HEADERS.barcode]:  z.string().trim().min(1, "Barcode wajib diisi").max(50),
    [RM_IMPORT_HEADERS.name]:     z.string().trim().min(1, "Material name wajib diisi").max(255),
    [RM_IMPORT_HEADERS.category]: z.string().trim().min(1, "Kategori wajib diisi").max(255),
    [RM_IMPORT_HEADERS.unit]:     z.preprocess(sanitizeString, z.string().min(1, "UOM wajib diisi").max(100)),
    [RM_IMPORT_HEADERS.moq]:      z.preprocess(sanitizeNumber, z.coerce.number().min(0).default(0)),
    [RM_IMPORT_HEADERS.minStock]: z.preprocess(sanitizeNumber, z.coerce.number().min(0).default(0)),
    [RM_IMPORT_HEADERS.leadTime]: z.preprocess(sanitizeNumber, z.coerce.number().int().min(0).default(0)),
    [RM_IMPORT_HEADERS.supplier]: z.preprocess(sanitizeString, z.string().max(15).optional()),
    [RM_IMPORT_HEADERS.price]:    z.preprocess(sanitizeNumber, z.coerce.number().min(0).default(0)),
});
export type RMImportRowDTO = z.input<typeof RMImportRowSchema>;

// ── Execute body ──────────────────────────────────────────────────────────────
export const RequestExecuteRMImportSchema = z.object({
    import_id: z.string().uuid("Import ID tidak valid"),
    mode:      z.enum(["skip", "update"]).default("update"),
});
export type RequestExecuteRMImportDTO = z.input<typeof RequestExecuteRMImportSchema>;

// ── Param ─────────────────────────────────────────────────────────────────────
export const ParamRMImportSchema = z.object({
    import_id: z.string().min(1, "Import ID wajib dilampirkan"),
});
export type ParamRMImportDTO = z.input<typeof ParamRMImportSchema>;

// ── Worker job payload ────────────────────────────────────────────────────────
export const RMImportJobPayloadSchema = z.object({
    import_id:  z.string().uuid(),
    mode:       z.enum(["skip", "update"]),
    actorEmail: z.string().email(),
});
export type RMImportJobPayloadDTO = z.infer<typeof RMImportJobPayloadSchema>;
export type RMImportJobPayload    = RMImportJobPayloadDTO;

// ── Response / job types ──────────────────────────────────────────────────────
export type ImportMode     = "skip" | "update";
export type ImportJobState =
    | "queued" | "active" | "completed" | "failed"
    | "delayed" | "waiting-children" | "prioritized" | "unknown";

export type RMImportPreviewRow = {
    slug:      string | null;
    barcode:   string;
    name:      string;
    category:  string;
    unit:      string;
    min_buy:   number;
    min_stock: number;
    lead_time: number;
    supplier:  string | null;
    price:     number;
    errors:    string[];
    warnings:  string[];
};

export type ResponseRMImportDTO = {
    import_id: string;
    total:     number;
    valid:     number;
    invalid:   number;
};

export type ResponseRMImportPreviewDTO = ResponseRMImportDTO & {
    rows:      RMImportPreviewRow[];
    createdAt: number;
};

export type ResponseEnqueueRMImportDTO = {
    import_id: string;
    jobId:     string;
    state:     "queued";
};

export type RMImportJobResult = {
    import_id: string;
    total:     number;
    created:   number;
    updated:   number;
    skipped:   number;
    restored:  number;
    warnings:  string[];
};

export type ResponseRMImportStatusDTO = {
    import_id:     string;
    state:         ImportJobState;
    progress:      number;
    result?:       RMImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
