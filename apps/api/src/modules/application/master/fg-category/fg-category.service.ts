import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QueryCategoryDTO, ResponseCategoryDTO } from "./fg-category.schema.js";

export const listCategories = async (
    query: QueryCategoryDTO,
): Promise<PaginatedResponse<ResponseCategoryDTO, QueryCategoryDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 20));
    // IM16: one list, item_categories. Both /fg-category and /rm-category read it.
    const where = query.search
        ? { name: { contains: query.search, mode: "insensitive" as const } }
        : undefined;

    const [items, total] = await Promise.all([
        prisma.itemCategory.findMany({
            where,
            orderBy: [{ name: "asc" }, { id: "asc" }],
            select: { slug: true, name: true },
            skip,
            take,
        }),
        prisma.itemCategory.count({ where }),
    ]);

    return { items, total, page: Number(query.page ?? 1), take, query };
};
