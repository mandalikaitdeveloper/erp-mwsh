export type FGStockImportPreviewRow = {
    code: string;
    name: string;
    qty: number;
    errors: string[];
};

export type ResponseFGStockImportDTO = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
    preview?: FGStockImportPreviewRow[];
};

export type FGStockImportJobState = "queued" | "active" | "completed" | "failed" | "delayed" | "waiting-children" | "prioritized" | "unknown";

export type FGStockImportResult = {
    import_id: string;
    total: number;
    applied: number;
    unchanged: number;
    skipped: number;
    warnings: string[];
};

export type ResponseFGStockImportStatusDTO = {
    import_id: string;
    state: FGStockImportJobState;
    progress: number;
    result?: FGStockImportResult;
    failedReason?: string;
};
