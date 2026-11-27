import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import type { QueryItemCategoryDTO, ResponseItemCategoryDTO } from "./category.schema.js";

const DEFAULT_TAKE = 25;

export const listItemCategories = async (
    query: QueryItemCategoryDTO,
): Promise<ResponseItemCategoryDTO[]> =>
    prisma.itemCategory.findMany({
        where: query.search
            ? { name: { contains: query.search, mode: "insensitive" } }
            : undefined,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        select: { id: true, slug: true, name: true },
        take: Number(query.take ?? DEFAULT_TAKE),
    });

// One list serves FG and RM items (BR8). The insert skips a duplicate slug without a P2002,
// so a parallel call does not abort the caller's transaction (D13); the read then finds the row.
// The import calls the many-name form: two statements for any number of names (D09).
// A name whose slug is already in the batch or in the table keeps the first spelling.
export const findOrCreateItemCategories = async (
    tx: Prisma.TransactionClient,
    names: readonly string[],
): Promise<Map<string, ResponseItemCategoryDTO>> => {
    const bySlug = new Map<string, string>();
    for (const name of names) {
        const trimmed = name.trim();
        const slug = normalizeSlug(trimmed);
        if (!bySlug.has(slug)) bySlug.set(slug, trimmed);
    }
    if (bySlug.size === 0) return new Map();
    await tx.itemCategory.createMany({
        data: [...bySlug].map(([slug, name]) => ({ slug, name })),
        skipDuplicates: true,
    });
    const rows = await tx.itemCategory.findMany({
        where: { slug: { in: [...bySlug.keys()] } },
        select: { id: true, slug: true, name: true },
    });
    return new Map(rows.map((row) => [row.slug, row]));
};

export const findOrCreateItemCategory = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<ResponseItemCategoryDTO> => {
    const found = (await findOrCreateItemCategories(tx, [name])).get(normalizeSlug(name.trim()));
    if (!found) throw new Error("Item category missing after create");
    return found;
};
