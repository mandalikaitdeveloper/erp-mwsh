import prisma from "../../../../../config/prisma.js";
import * as warehouseService from "../../warehouse.service.js";
import { scopedSlugWhere, type WarehouseScope } from "../../warehouse.shared.js";
import { warehouseInvalid, warehouseNotFound } from "../stock-opname.shared.js";
import type { RequestStockOpnameToleranceDTO, ResponseWarehouseDTO } from "./tolerance.schema.js";

// BR24: the tolerance % of a STANDARD Warehouse. A plan that exists keeps its own copy (BR4); only a later plan reads this value.
export const update = async (
    slug: string,
    data: RequestStockOpnameToleranceDTO,
    actorEmail: string,
    scope: WarehouseScope,
): Promise<ResponseWarehouseDTO> => {
    const found = await prisma.warehouse.findFirst({ where: scopedSlugWhere(slug, scope), select: { id: true } });
    if (!found) throw warehouseNotFound();
    // D14: lock the row, then read the role again. A role change that held the lock has committed.
    await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${found.id} FOR UPDATE`;
        const warehouse = await tx.warehouse.findUnique({ where: { id: found.id }, select: { stock_role: true, deleted_at: true } });
        if (!warehouse) throw warehouseNotFound();
        if (warehouse.deleted_at || warehouse.stock_role !== "STANDARD") throw warehouseInvalid();
        await tx.warehouse.update({
            where: { id: found.id },
            data: { opname_tolerance_pct: data.opname_tolerance_pct, updated_by: actorEmail },
        });
    });
    return warehouseService.detail(slug, scope);
};
