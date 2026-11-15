import type { Prisma } from "@prisma/client";
import { normalizeSlug } from "./utils/normalize-slug.js";

export const getOrCreateSize = async (
    tx: Prisma.TransactionClient,
    size: number,
): Promise<{ id: number }> =>
    tx.finishGoodSize.upsert({ where: { size }, create: { size }, update: {} });

/**
 * Item master (README "Actors and permissions", data.md `ItemCategory`): FG and RM create and import make
 * a category by name in the one `item_categories` list. Both helpers stay so their callers keep their names;
 * the old category tables are frozen (IM16).
 */
const getOrCreateItemCategory = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<{ id: number }> => {
    const slug = normalizeSlug(name);
    return tx.itemCategory.upsert({
        where: { slug },
        create: { slug, name },
        update: {},
    });
};

export const getOrCreateCategory = getOrCreateItemCategory;

export const getOrCreateUnit = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<{ id: number }> => {
    const slug = normalizeSlug(name);
    return tx.unit.upsert({
        where: { slug },
        create: { slug, name },
        update: {},
    });
};

export const getOrCreateRMCategory = getOrCreateItemCategory;
