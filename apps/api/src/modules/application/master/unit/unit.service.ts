import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QueryUnitDTO, ResponseUnitDTO } from "./unit.schema.js";

export const listUnits = async (
    query: QueryUnitDTO,
): Promise<PaginatedResponse<ResponseUnitDTO, QueryUnitDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 20));
    const where = query.search
        ? { name: { contains: query.search, mode: "insensitive" as const } }
        : undefined;

    const [items, total] = await Promise.all([
        prisma.unit.findMany({
            where,
            orderBy: { name: "asc" },
            select: { id: true, slug: true, name: true },
            skip,
            take,
        }),
        prisma.unit.count({ where }),
    ]);

    return { items, total, page: Number(query.page ?? 1), take, query };
};
