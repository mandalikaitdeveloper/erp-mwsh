import { apiFetch } from "@/lib/api";
import type { QueryRMStockDTO, RequestAdjustRMStockDTO, ResponseRMStockDTO, ResponseRMStockSummaryDTO } from "./stock.schema";

const BASE = "/inventory/monitoring/rm/stock";

export const list = (params: QueryRMStockDTO): Promise<{ data: ResponseRMStockDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const summary = (): Promise<ResponseRMStockSummaryDTO> =>
    apiFetch(`${BASE}/summary`);

export const adjust = (body: RequestAdjustRMStockDTO): Promise<{ rm_id: number; location_id: number; qty: number; movement_id: number }> =>
    apiFetch(`${BASE}/adjust`, { method: "POST", json: body });
