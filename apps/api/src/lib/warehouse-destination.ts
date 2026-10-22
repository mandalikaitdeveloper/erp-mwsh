import type { QCDestinationKind, WarehouseStockRole, WarehouseType } from "@prisma/client";

type DestinationWarehouse = { type: WarehouseType[]; stock_role: WarehouseStockRole; deleted_at: Date | null };

/**
 * Stock kind a purchase or a QC handover posts at this warehouse. A STANDARD warehouse with
 * RAW_MATERIAL is RM, even when it is also FINISH_GOODS; one with FINISH_GOODS only is FG
 * (Kertas Tester received as their paired FG). A QC or deleted warehouse is not a destination.
 */
export const warehouseDestinationKind = (warehouse: DestinationWarehouse): QCDestinationKind | null => {
    if (warehouse.deleted_at !== null || warehouse.stock_role !== "STANDARD") return null;
    if (warehouse.type.includes("RAW_MATERIAL")) return "RM";
    if (warehouse.type.includes("FINISH_GOODS")) return "FG";
    return null;
};
