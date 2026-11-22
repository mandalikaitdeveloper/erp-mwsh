import type { StockOpnameDecisionTypeDTO, StockOpnameStatusDTO } from "@erp/shared";

export const STOCK_OPNAME_STATUS_LABELS: Record<StockOpnameStatusDTO, string> = {
    PLANNED: "Direncanakan",
    COUNTING: "Sedang dihitung",
    COUNTED: "Selesai dihitung",
    WAITING_APPROVAL: "Menunggu approval",
    POSTED: "Diposting",
    CANCELLED: "Dibatalkan",
};

export const STOCK_OPNAME_STATUS_STYLES: Record<StockOpnameStatusDTO, string> = {
    PLANNED: "border-border bg-muted text-muted-foreground",
    COUNTING: "border-info/25 bg-info/10 text-info",
    COUNTED: "border-info/25 bg-info/10 text-info",
    WAITING_APPROVAL: "border-warning/25 bg-warning/10 text-warning",
    POSTED: "border-success/25 bg-success/10 text-success",
    CANCELLED: "border-destructive/25 bg-destructive/10 text-destructive",
};

export const STOCK_OPNAME_DECISION_LABELS: Record<StockOpnameDecisionTypeDTO, string> = {
    APPROVE: "Approve",
    RETURN: "Dikembalikan",
};

export const STOCK_OPNAME_STATUS_OPTIONS: ReadonlyArray<{ value: StockOpnameStatusDTO; label: string }> = [
    { value: "PLANNED", label: STOCK_OPNAME_STATUS_LABELS.PLANNED },
    { value: "COUNTING", label: STOCK_OPNAME_STATUS_LABELS.COUNTING },
    { value: "COUNTED", label: STOCK_OPNAME_STATUS_LABELS.COUNTED },
    { value: "WAITING_APPROVAL", label: STOCK_OPNAME_STATUS_LABELS.WAITING_APPROVAL },
    { value: "POSTED", label: STOCK_OPNAME_STATUS_LABELS.POSTED },
    { value: "CANCELLED", label: STOCK_OPNAME_STATUS_LABELS.CANCELLED },
];
