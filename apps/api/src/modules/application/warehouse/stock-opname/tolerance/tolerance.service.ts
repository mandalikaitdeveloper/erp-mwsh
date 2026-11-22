import prisma from "../../../../../config/prisma.js";
import { isPrismaNotFoundError } from "../../../../../lib/prisma-errors.js";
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
    const warehouse = await prisma.warehouse.findFirst({ where: scopedSlugWhere(slug, scope), select: { id: true, stock_role: true, deleted_at: true } });
    if (!warehouse) throw warehouseNotFound();
    if (warehouse.deleted_at || warehouse.stock_role !== "STANDARD") throw warehouseInvalid();
    try {
        await prisma.warehouse.update({
            where: { id: warehouse.id },
            data: { opname_tolerance_pct: data.opname_tolerance_pct, updated_by: actorEmail },
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw warehouseNotFound();
        throw err;
    }
    return warehouseService.detail(slug, scope);
};
