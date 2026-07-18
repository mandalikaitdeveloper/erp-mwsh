import { apiFetch } from "@/lib/api";
import type {
    QueryFGStockDTO,
    RequestAdjustFGStockDTO,
    ResponseFGStockListDTO,
    ResponseFGStockSummaryDTO,
    ResponseFGStockAdjustDTO,
} from "@erp/shared/inventory/fg/stock/stock.schema";

const BASE = "/inventory/fg/stock";

const toParams = (q: QueryFGStockDTO): Record<string, string | number | boolean | undefined> => ({
    search: q.search,
    location_id: q.location_id,
    page: q.page,
    take: q.take,
    sortBy: q.sortBy,
    sortOrder: q.sortOrder,
});

export const list = (params: QueryFGStockDTO): Promise<ResponseFGStockListDTO> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const summary = (): Promise<ResponseFGStockSummaryDTO> =>
    apiFetch(`${BASE}/summary`);

export const adjust = (body: RequestAdjustFGStockDTO): Promise<ResponseFGStockAdjustDTO> =>
    apiFetch(`${BASE}/adjust`, { method: "POST", json: body });
