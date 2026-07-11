import type { Prisma } from "@prisma/client";
import { normalizeSlug } from "./utils/normalize-slug.js";

export const getOrCreateSize = async (
    tx: Prisma.TransactionClient,
    size: number,
): Promise<{ id: number }> =>
    tx.finishGoodSize.upsert({ where: { size }, create: { size }, update: {} });

export const getOrCreateCategory = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<{ id: number }> => {
    const slug = normalizeSlug(name);
    return tx.finishGoodCategory.upsert({
        where: { slug },
        create: { slug, name },
        update: {},
    });
};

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

export const getOrCreateRMCategory = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<{ id: number }> => {
    const slug = normalizeSlug(name);
    return tx.rawMatCategories.upsert({
        where:  { slug },
        create: { slug, name },
        update: {},
    });
};
