import { apiFetch } from "@/lib/api";
import type {
    QueryRMStockDTO,
    RequestAdjustRMStockDTO,
    ResponseRMStockListDTO,
    QueryRMStockSummaryDTO,
    ResponseRMStockSummaryListDTO,
    ResponseRMStockAdjustDTO,
} from "@erp/shared/inventory/rm/stock/stock.schema";

const BASE = "/inventory/rm/stock";

const toParams = (q: QueryRMStockDTO): Record<string, string> => {
    const p: Record<string, string> = {};
    if (q.search) p.search = q.search;
    if (q.location_slug) p.location_slug = q.location_slug;
    if (q.period_month) p.period_month = q.period_month;
    if (q.stock_condition) p.stock_condition = q.stock_condition;
    p.page = String(q.page ?? 1);
    p.take = String(q.take ?? 25);
    p.sortBy = (q.sortBy ?? "updated_at") as string;
    p.sortOrder = (q.sortOrder ?? "desc") as string;
    return p;
};

const toSummaryParams = (q: QueryRMStockSummaryDTO): Record<string, string> => {
    const p: Record<string, string> = {};
    if (q.search) p.search = q.search;
    p.page = String(q.page ?? 1);
    p.take = String(q.take ?? 25);
    p.sortBy = (q.sortBy ?? "barcode") as string;
    p.sortOrder = (q.sortOrder ?? "asc") as string;
    return p;
};

export const list = (params: QueryRMStockDTO): Promise<ResponseRMStockListDTO> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const summary = (params: QueryRMStockSummaryDTO): Promise<ResponseRMStockSummaryListDTO> =>
    apiFetch(`${BASE}/summary`, { searchParams: toSummaryParams(params) });

export const adjust = (body: RequestAdjustRMStockDTO): Promise<ResponseRMStockAdjustDTO> =>
    apiFetch(`${BASE}/adjust`, { method: "POST", json: body });
