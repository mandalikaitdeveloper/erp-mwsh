import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QueryRMCategoryDTO, ResponseRMCategoryDTO } from "./rm-category.schema.js";

export const listRMCategories = async (
    query: QueryRMCategoryDTO,
): Promise<PaginatedResponse<ResponseRMCategoryDTO, QueryRMCategoryDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 20));
    const where = query.search
        ? { name: { contains: query.search, mode: "insensitive" as const } }
        : undefined;

    const [items, total] = await Promise.all([
        prisma.rawMatCategories.findMany({
            where,
            orderBy: { name: "asc" },
            select:  { slug: true, name: true },
            skip,
            take,
        }),
        prisma.rawMatCategories.count({ where }),
    ]);

    return { items, total, page: Number(query.page ?? 1), take, query };
};
