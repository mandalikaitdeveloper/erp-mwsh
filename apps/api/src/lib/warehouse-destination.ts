import type { QCDestinationKind, WarehouseStockRole, WarehouseType } from "@prisma/client";
import type { ResponsePurchaseTrackingDestinationWarehouseListDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import prisma from "../config/prisma.js";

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

// The destination select of the Tandai Tiba and Terima Fisik dialogs (BR12, BR13, BR14, AC29). It reads the Warehouse
// master without a Warehouse key: active STANDARD warehouses of type RAW_MATERIAL (kind RM) or FINISH_GOODS (kind FG).
// The list feeds one select, so a hard cap bounds the read and there is no paging. The caller checks access (route guards).
const DESTINATION_OPTION_LIMIT = 100;

export const listDestinationWarehouseOptions = async (): Promise<ResponsePurchaseTrackingDestinationWarehouseListDTO> => {
    const rows = await prisma.warehouse.findMany({
        where: { stock_role: "STANDARD", deleted_at: null, type: { hasSome: ["RAW_MATERIAL", "FINISH_GOODS"] } },
        select: { slug: true, name: true, type: true, stock_role: true, deleted_at: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: DESTINATION_OPTION_LIMIT,
    });
    return rows.flatMap((row) => {
        const kind = warehouseDestinationKind(row);
        return kind ? [{ slug: row.slug, name: row.name, kind }] : [];
    });
};
