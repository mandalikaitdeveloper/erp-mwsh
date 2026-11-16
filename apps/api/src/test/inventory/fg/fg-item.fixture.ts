import type { ItemStatus, Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import type { PermissionKey } from "@erp/shared/rbac/permissions";
import type { ItemActor } from "../../../modules/application/inventory/shared/item-access.shared.js";

// Item master test fixtures (T3): items with FG and RM role rows instead of finish_goods/raw_materials.

export type SeedItemInput = {
    sku: string;
    slug: string;
    name?: string;
    roles?: Array<"FG" | "RM">;
    status?: ItemStatus;
    deleted_at?: Date | null;
    unit_id?: number | null;
    is_others?: boolean;
    forecastParam?: boolean;
};

/** One item with its role rows and, for the FG role, a forecast parameter row; registry row included (IM1). */
export async function seedItem(input: SeedItemInput) {
    const roles = input.roles ?? ["FG"];
    const item = await prisma.item.create({
        data: {
            sku: input.sku,
            slug: input.slug,
            name: input.name ?? input.slug,
            status: input.status ?? "ACTIVE",
            deleted_at: input.deleted_at ?? null,
            unit_id: input.unit_id ?? null,
            is_others: input.is_others ?? false,
        },
    });
    await prisma.itemSkuRegistry.create({ data: { sku: item.sku, item_id: item.id } });
    if (roles.includes("FG")) {
        await prisma.finishGoodDetail.create({ data: { item_id: item.id } });
        if (input.forecastParam ?? true) await prisma.finishGoodForecastParam.create({ data: { fg_id: item.id } });
    }
    if (roles.includes("RM")) await prisma.rawMaterialDetail.create({ data: { item_id: item.id } });
    return item;
}

const DELETE_CHUNK = 5000;

/** Deletes items and every test child row that restricts them. The registry rows go too (test data only). */
export async function deleteItems(where: Prisma.ItemWhereInput): Promise<void> {
    const items = await prisma.item.findMany({ where, select: { id: true, sku: true } });
    if (items.length === 0) return;
    // Postgres allows 32,767 bind parameters per statement: delete in chunks, so a large fixture never hits it.
    for (let start = 0; start < items.length; start += DELETE_CHUNK) {
        const chunk = items.slice(start, start + DELETE_CHUNK);
        const ids = chunk.map((item) => item.id);
        await prisma.prodevProjectionMember.deleteMany({ where: { OR: [{ fg_id: { in: ids } }, { reference_fg_id: { in: ids } }] } });
        await prisma.forecast.deleteMany({ where: { fg_id: { in: ids } } });
        await prisma.stockMovement.deleteMany({ where: { item_id: { in: ids } } });
        await prisma.itemStock.deleteMany({ where: { item_id: { in: ids } } });
        await prisma.itemIssuance.deleteMany({ where: { item_id: { in: ids } } });
        await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { in: ids } } });
        await prisma.rmAnchorGroupItem.deleteMany({ where: { rm_id: { in: ids } } });
        await prisma.finishGoodForecastParam.deleteMany({ where: { fg_id: { in: ids } } });
        await prisma.rawMaterialForecastParam.deleteMany({ where: { rm_id: { in: ids } } });
        await prisma.finishGoodDetail.deleteMany({ where: { item_id: { in: ids } } });
        await prisma.rawMaterialDetail.deleteMany({ where: { item_id: { in: ids } } });
        await prisma.item.deleteMany({ where: { id: { in: ids } } });
        await prisma.itemSkuRegistry.deleteMany({ where: { sku: { in: chunk.map((item) => item.sku) } } });
        await prisma.itemCatalogTombstone.deleteMany({ where: { fg_id: { in: ids } } });
    }
}

/** Removes registry and tombstone rows left by a clean Trash of test items (IM1, IM22: production never deletes them). */
export async function deleteItemLeftovers(skuPrefix: string): Promise<void> {
    await prisma.itemSkuRegistry.deleteMany({ where: { sku: { startsWith: skuPrefix } } });
    await prisma.itemCatalogTombstone.deleteMany({ where: { sku: { startsWith: skuPrefix } } });
}

/** A service actor holding exactly the given keys (no system bypass). */
export const itemActor = (email: string, perms: readonly PermissionKey[] | "all" = "all"): ItemActor => ({
    email,
    can: (key) => perms === "all" || perms.includes(key),
});
