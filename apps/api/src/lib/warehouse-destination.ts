import type { QCDestinationKind, WarehouseStockRole, WarehouseType } from "@prisma/client";

type DestinationWarehouse = { type: WarehouseType[]; stock_role: WarehouseStockRole; deleted_at: Date | null };

/**
 * Stock kind a document posts at this warehouse. A STANDARD warehouse with RAW_MATERIAL is RM,
 * even when it is also FINISH_GOODS; one with FINISH_GOODS only is FG. A QC or deleted warehouse
 * is not a destination. Which items may go to an FG warehouse is the rule of the caller (A08).
 */
export const warehouseDestinationKind = (warehouse: DestinationWarehouse): QCDestinationKind | null => {
    if (warehouse.deleted_at !== null || warehouse.stock_role !== "STANDARD") return null;
    if (warehouse.type.includes("RAW_MATERIAL")) return "RM";
    if (warehouse.type.includes("FINISH_GOODS")) return "FG";
    return null;
};
