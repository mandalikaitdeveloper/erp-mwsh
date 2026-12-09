import { apiFetch } from "@/lib/api";
import {
    ResponseItemStockTabSchema,
    type QueryItemStockTabDTO,
    type ResponseItemStockTabDTO,
} from "@erp/shared/warehouse/stock/tab/tab.schema";

// Detail Gudang tab "Stok" (api.md → Tab): both item types of one Warehouse for one month.
export const list = async (slug: string, query: QueryItemStockTabDTO): Promise<ResponseItemStockTabDTO> =>
    ResponseItemStockTabSchema.parse(await apiFetch<unknown>(`/warehouse/${encodeURIComponent(slug)}/stock`, {
        searchParams: query,
    }));
