import type { ItemStatus } from "@prisma/client";
import prisma from "../../config/prisma.js";

// Item master (T18): the outlet tests seed items. An FG item is an `items` row with a
// `finish_good_details` role row; an RM-only item has no FG role row (IM2, IM3).
export type FgItemInput = {
    sku: string;
    slug: string;
    name: string;
    status?: ItemStatus;
    category_id?: number | null;
    unit_id?: number | null;
    size_id?: number | null;
    is_others?: boolean;
    deleted_at?: Date | null;
    /** `active` (default): FG role. `removed`: FG role with removed_at set. `none`: no FG role row. */
    fg_role?: "active" | "removed" | "none";
};

export async function createFgItem(input: FgItemInput): Promise<{ id: string; sku: string }> {
    const { fg_role = "active", size_id = null, ...item } = input;
    const row = await prisma.item.create({
        data: {
            ...item,
            ...(fg_role === "none" ? {} : { fg_detail: { create: { size_id, removed_at: fg_role === "removed" ? new Date() : null } } }),
        },
        select: { id: true, sku: true },
    });
    return row;
}

/** Scoped cleanup of items seeded by a test prefix: stocks, role rows, then the items. */
export async function deleteItemsBySkuPrefix(prefix: string): Promise<void> {
    const items = await prisma.item.findMany({ where: { sku: { startsWith: prefix } }, select: { id: true } });
    const ids = items.map((row) => row.id);
    if (ids.length === 0) return;
    await prisma.itemStock.deleteMany({ where: { item_id: { in: ids } } });
    await prisma.finishGoodDetail.deleteMany({ where: { item_id: { in: ids } } });
    await prisma.rawMaterialDetail.deleteMany({ where: { item_id: { in: ids } } });
    await prisma.item.deleteMany({ where: { id: { in: ids } } });
}
