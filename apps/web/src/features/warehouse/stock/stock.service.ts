import { apiFetch, ApiClientError } from "@/lib/api";
import {
    ResponseWarehouseStockSchema,
    type QueryWarehouseStockDTO,
    type ResponseWarehouseStockDTO,
} from "@erp/shared/warehouse/stock/stock.schema";

const INVALID = "Respons stok gudang tidak valid. Coba lagi.";

export const list = async (slug: string, query: QueryWarehouseStockDTO): Promise<ResponseWarehouseStockDTO> => {
    const value = await apiFetch<unknown>(`/warehouse/${encodeURIComponent(slug)}/stock`, {
        searchParams: {
            item_type: query.item_type,
            period_month: query.period_month,
            search: query.search,
            include_zero: query.include_zero,
            page: query.page,
            take: query.take,
            sortBy: query.sortBy,
            sortOrder: query.sortOrder,
        },
    });
    const parsed = ResponseWarehouseStockSchema.safeParse(value);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};
