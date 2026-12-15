import prisma from "../../config/prisma.js";
import type { WarehouseType } from "@prisma/client";

// Writes the main mark (supply BR9) for a test that needs a holder. One holder per mark: the old
// holder loses the mark first, in the same transaction, like the move of the service (AC16).
export async function setMainWarehouse(kind: WarehouseType, warehouseId: string): Promise<void> {
    await prisma.$transaction([
        prisma.warehouse.updateMany({ where: { main_kind: kind, id: { not: warehouseId } }, data: { main_kind: null } }),
        prisma.warehouse.update({ where: { id: warehouseId }, data: { main_kind: kind } }),
    ]);
}
