import { apiFetch } from "@/lib/api";
import type {
    QueryRMStockDTO,
    RequestAdjustRMStockDTO,
    ResponseRMStockListDTO,
    ResponseRMStockSummaryDTO,
    ResponseRMStockAdjustDTO,
} from "@erp/shared/inventory/rm/stock/stock.schema";

const BASE = "/inventory/rm/stock";

const toParams = (q: QueryRMStockDTO): Record<string, string | number | boolean | undefined> => ({
    search: q.search,
    location_id: q.location_id,
    page: q.page,
    take: q.take,
    sortBy: q.sortBy,
    sortOrder: q.sortOrder,
});

export const list = (params: QueryRMStockDTO): Promise<ResponseRMStockListDTO> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const summary = (): Promise<ResponseRMStockSummaryDTO> =>
    apiFetch(`${BASE}/summary`);

export const adjust = (body: RequestAdjustRMStockDTO): Promise<ResponseRMStockAdjustDTO> =>
    apiFetch(`${BASE}/adjust`, { method: "POST", json: body });
