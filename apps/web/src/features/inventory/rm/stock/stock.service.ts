import { apiFetch, ApiClientError } from "@/lib/api";
import {
    ResponseRMStockListSchema,
    ResponseRMStockSummaryListSchema,
    ResponseRMStockAdjustSchema,
    type QueryRMStockDTO,
    type RequestAdjustRMStockDTO,
    type ResponseRMStockListDTO,
    type QueryRMStockSummaryDTO,
    type ResponseRMStockSummaryListDTO,
    type ResponseRMStockAdjustDTO,
} from "@erp/shared/inventory/rm/stock/stock.schema";

const BASE = "/inventory/rm/stock";
const INVALID = "Respons stok RM tidak valid. Coba lagi.";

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
    if (q.period_month) p.period_month = q.period_month;
    if (q.period_month_to) p.period_month_to = q.period_month_to;
    p.page = String(q.page ?? 1);
    p.take = String(q.take ?? 25);
    p.sortBy = (q.sortBy ?? "barcode") as string;
    p.sortOrder = (q.sortOrder ?? "asc") as string;
    return p;
};

export const list = async (params: QueryRMStockDTO): Promise<ResponseRMStockListDTO> => {
    const res = await apiFetch<unknown>(BASE, { searchParams: toParams(params) });
    const parsed = ResponseRMStockListSchema.safeParse(res);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};

export const summary = async (params: QueryRMStockSummaryDTO): Promise<ResponseRMStockSummaryListDTO> => {
    const res = await apiFetch<unknown>(`${BASE}/summary`, { searchParams: toSummaryParams(params) });
    const parsed = ResponseRMStockSummaryListSchema.safeParse(res);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};

export const adjust = async (body: RequestAdjustRMStockDTO): Promise<ResponseRMStockAdjustDTO> => {
    const res = await apiFetch<unknown>(`${BASE}/adjust`, { method: "POST", json: body });
    const parsed = ResponseRMStockAdjustSchema.safeParse(res);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};
