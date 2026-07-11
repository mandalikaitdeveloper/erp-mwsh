import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QuerySizeDTO, ResponseSizeDTO } from "./size.schema.js";

export const listSizes = async (
    query: QuerySizeDTO,
): Promise<PaginatedResponse<ResponseSizeDTO, QuerySizeDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 20));
    const [items, total] = await Promise.all([
        prisma.finishGoodSize.findMany({
            orderBy: { size: "asc" },
            select: { size: true },
            skip,
            take,
        }),
        prisma.finishGoodSize.count(),
    ]);

    return { items, total, page: Number(query.page ?? 1), take, query };
};
