import type { Prisma } from "@prisma/client";
import type { ResponsePurchaseTrackingDestinationWarehouseListDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { mainWarehouseDestinationKind } from "../../../../lib/warehouse-destination.js";

// The destination select of the Tandai Tiba and Terima Fisik dialogs (BR12, BR13 reader part, BR14, AC46). It reads the
// Warehouse master without a Warehouse key: the live main Warehouses only (`main_kind` set, so at most two rows). The kind
// comes from `main_kind` (RAW_MATERIAL is RM, FINISH_GOODS is FG). No holder gives an empty list. The caller checks
// access (route guards).
export const listDestinationWarehouseOptions = async (
    db: Pick<Prisma.TransactionClient, "warehouse">,
): Promise<ResponsePurchaseTrackingDestinationWarehouseListDTO> => {
    const rows = await db.warehouse.findMany({
        where: { main_kind: { not: null }, deleted_at: null },
        select: { slug: true, name: true, main_kind: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    return rows.flatMap((row) =>
        row.main_kind ? [{ slug: row.slug, name: row.name, kind: mainWarehouseDestinationKind(row.main_kind) }] : [],
    );
};
