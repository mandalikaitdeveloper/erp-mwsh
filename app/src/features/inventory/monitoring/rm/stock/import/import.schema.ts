export type RMStockImportPreviewRow = {
    barcode: string;
    name: string;
    category: string | null;
    unit: string;
    qty: number;
    errors: string[];
};

export type ResponseRMStockImportDTO = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
    preview?: RMStockImportPreviewRow[];
};

export type RMStockImportJobState = "queued" | "active" | "completed" | "failed" | "delayed" | "waiting-children" | "prioritized" | "unknown";

export type RMStockImportResult = {
    import_id: string;
    total: number;
    applied: number;
    unchanged: number;
    skipped: number;
    warnings: string[];
};

export type ResponseRMStockImportStatusDTO = {
    import_id: string;
    state: RMStockImportJobState;
    progress: number;
    result?: RMStockImportResult;
    failedReason?: string;
};
