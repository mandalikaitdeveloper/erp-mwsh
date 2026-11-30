import type { ProductionRecipeImportStateDTO } from "@erp/shared/production/recipe/import/import.schema";

// Maps the BullMQ job state to the contract state (api.md → Import status). Other BullMQ states answer null.
export const jobStateOf = (bullState: string): ProductionRecipeImportStateDTO | null => {
    if (["waiting", "delayed", "waiting-children", "prioritized"].includes(bullState)) return "queued";
    if (bullState === "active" || bullState === "completed" || bullState === "failed") return bullState;
    return null;
};

// Progress is the share of the FG groups with a stored result. A finished job shows 100; a running job never shows 100.
// The whole percent is integer division by modulo, so no rounding call is needed (R013).
export const progressOf = (state: ProductionRecipeImportStateDTO, doneGroups: number, totalFg: number): number => {
    if (state === "completed") return 100;
    if (totalFg === 0) return 0;
    const scaled = doneGroups * 100;
    return Math.min(99, (scaled - (scaled % totalFg)) / totalFg);
};

export const FAILED_IMPORT_REASON = "Import gagal diproses; periksa hasil parsial dan unggah file baru bila perlu";
