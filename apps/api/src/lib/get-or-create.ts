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

type SlugRow = { id: number; slug: string };
type SlugTable = {
    find: (slugs: string[]) => Promise<SlugRow[]>;
    create: (rows: Array<{ slug: string; name: string }>) => Promise<unknown>;
};

// D09: the ids of many names in a fixed number of statements: one read, one `createMany` with `skipDuplicates` for the
// missing slugs (a parallel writer of the same slug wins without an error), and one read of the created rows. A name
// whose slug already exists keeps the stored name, as the single `upsert` with `update: {}` does. Two names with one
// slug get one id; the first name creates the row.
const resolveIdsBySlug = async (names: Iterable<string>, table: SlugTable): Promise<Record<string, number>> => {
    const nameBySlug = new Map<string, string>();
    const slugOfName = new Map<string, string>();
    for (const name of names) {
        const slug = normalizeSlug(name);
        slugOfName.set(name, slug);
        if (!nameBySlug.has(slug)) nameBySlug.set(slug, name);
    }
    const idBySlug = new Map<string, number>();
    if (nameBySlug.size > 0) {
        for (const row of await table.find([...nameBySlug.keys()])) idBySlug.set(row.slug, row.id);
        const missing = [...nameBySlug].filter(([slug]) => !idBySlug.has(slug));
        if (missing.length > 0) {
            await table.create(missing.map(([slug, name]) => ({ slug, name })));
            for (const row of await table.find(missing.map(([slug]) => slug))) idBySlug.set(row.slug, row.id);
        }
    }
    return Object.fromEntries([...slugOfName].map(([name, slug]) => [name, idBySlug.get(slug) as number]));
};

export const getOrCreateRMCategories = (tx: Prisma.TransactionClient, names: Iterable<string>): Promise<Record<string, number>> =>
    resolveIdsBySlug(names, {
        find: (slugs) => tx.rawMatCategories.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true } }),
        create: (data) => tx.rawMatCategories.createMany({ data, skipDuplicates: true }),
    });

export const getOrCreateUnits = (tx: Prisma.TransactionClient, names: Iterable<string>): Promise<Record<string, number>> =>
    resolveIdsBySlug(names, {
        find: (slugs) => tx.unit.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true } }),
        create: (data) => tx.unit.createMany({ data, skipDuplicates: true }),
    });
