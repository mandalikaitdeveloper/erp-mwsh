import prisma from "../../../../config/prisma.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { buildWarehouseReadKey, parseWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import type { ResponsePermissionItemDTO } from "./permission.schema.js";

/**
 * Key catalog for the Role permission editor: the static registry, then one `warehouse:read:<slug>` item per
 * active Warehouse (ADR 0008). The query is the rbac feature's own: it does not import the warehouse service (A02).
 */
export async function listPermissions(): Promise<ResponsePermissionItemDTO[]> {
    const warehouses = await prisma.warehouse.findMany({
        where: { deleted_at: null },
        select: { slug: true, name: true },
        orderBy: [{ name: "asc" }, { slug: "asc" }],
    });
    const warehouseItems = warehouses
        // A slug outside the key alphabet cannot be saved on a Role, so the editor must not offer it.
        .filter((warehouse) => parseWarehouseReadKey(`warehouse:read:${warehouse.slug}`) !== null)
        .map((warehouse) => ({
            key: buildWarehouseReadKey(warehouse.slug),
            description: `Lihat gudang ${warehouse.name}`,
            module: "warehouse",
        }));
    return [...getAllPermissions(), ...warehouseItems];
}
