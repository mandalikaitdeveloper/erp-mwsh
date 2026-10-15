import { z } from "zod";
import { apiFetch, ApiClientError } from "@/lib/api";
import {
    ResponseOutletStockDetailSchema,
    ResponseOutletStockSchema,
    type QueryOutletStockDTO,
    type QueryOutletStockDetailDTO,
    type ResponseOutletStockDTO,
    type ResponseOutletStockDetailDTO,
} from "@erp/shared/outlet/stock/stock.schema";

const BASE = "/outlet/stock";
const INVALID = "Respons stok outlet tidak valid. Coba lagi.";

export type OutletStockListResult = {
    items: ResponseOutletStockDTO[];
    total: number;
    page: number;
    take: number;
};

// FE-only list wrapper; the paginated envelope is not a shared wire schema.
const ListResultSchema = z.object({
    items: z.array(ResponseOutletStockSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
});

export const list = async (query: QueryOutletStockDTO): Promise<OutletStockListResult> => {
    const value = await apiFetch<unknown>(BASE, {
        searchParams: {
            search: query.search,
            type: query.type,
            period_month: query.period_month,
            page: query.page,
            take: query.take,
            sortBy: query.sortBy,
            sortOrder: query.sortOrder,
        },
    });
    const parsed = ListResultSchema.safeParse(value);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};

export const detail = async (slug: string, query: QueryOutletStockDetailDTO): Promise<ResponseOutletStockDetailDTO> => {
    const value = await apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}`, {
        searchParams: {
            search: query.search,
            period_month: query.period_month,
            include_zero: query.include_zero,
            page: query.page,
            take: query.take,
            sortBy: query.sortBy,
            sortOrder: query.sortOrder,
        },
    });
    const parsed = ResponseOutletStockDetailSchema.safeParse(value);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};
