import { apiFetch, ApiClientError } from "@/lib/api";
import {
    ResponseFGStockListSchema,
    ResponseFGStockSummaryListSchema,
    ResponseFGStockAdjustSchema,
    type QueryFGStockDTO,
    type RequestAdjustFGStockDTO,
    type ResponseFGStockListDTO,
    type QueryFGStockSummaryDTO,
    type ResponseFGStockSummaryListDTO,
    type ResponseFGStockAdjustDTO,
} from "@erp/shared/inventory/fg/stock/stock.schema";

const BASE = "/inventory/fg/stock";
const INVALID = "Respons stok FG tidak valid. Coba lagi.";

const toParams = (q: QueryFGStockDTO): Record<string, string> => {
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

const toSummaryParams = (q: QueryFGStockSummaryDTO): Record<string, string> => {
    const p: Record<string, string> = {};
    if (q.search) p.search = q.search;
    if (q.period_month) p.period_month = q.period_month;
    if (q.period_month_to) p.period_month_to = q.period_month_to;
    p.page = String(q.page ?? 1);
    p.take = String(q.take ?? 25);
    p.sortBy = (q.sortBy ?? "code") as string;
    p.sortOrder = (q.sortOrder ?? "asc") as string;
    return p;
};

export const list = async (params: QueryFGStockDTO): Promise<ResponseFGStockListDTO> => {
    const res = await apiFetch<unknown>(BASE, { searchParams: toParams(params) });
    const parsed = ResponseFGStockListSchema.safeParse(res);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};

export const summary = async (params: QueryFGStockSummaryDTO): Promise<ResponseFGStockSummaryListDTO> => {
    const res = await apiFetch<unknown>(`${BASE}/summary`, { searchParams: toSummaryParams(params) });
    const parsed = ResponseFGStockSummaryListSchema.safeParse(res);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};

export const adjust = async (body: RequestAdjustFGStockDTO): Promise<ResponseFGStockAdjustDTO> => {
    const res = await apiFetch<unknown>(`${BASE}/adjust`, { method: "POST", json: body });
    const parsed = ResponseFGStockAdjustSchema.safeParse(res);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};
