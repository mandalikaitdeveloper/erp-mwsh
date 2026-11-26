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
export const findOrCreateItemCategory = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<ResponseItemCategoryDTO> => {
    const trimmed = name.trim();
    const slug = normalizeSlug(trimmed);
    await tx.itemCategory.createMany({
        data: [{ slug, name: trimmed }],
        skipDuplicates: true,
    });
    return tx.itemCategory.findUniqueOrThrow({
        where: { slug },
        select: { id: true, slug: true, name: true },
    });
};
