import { apiFetch } from "@/lib/api";
import type { QueryFGStockDTO, RequestAdjustFGStockDTO, ResponseFGStockDTO, ResponseFGStockSummaryDTO } from "./stock.schema";

const BASE = "/inventory/monitoring/fg/stock";

export const list = (params: QueryFGStockDTO): Promise<{ data: ResponseFGStockDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const summary = (): Promise<ResponseFGStockSummaryDTO> =>
    apiFetch(`${BASE}/summary`);

export const adjust = (body: RequestAdjustFGStockDTO): Promise<{ fg_id: number; location_id: number; qty: number; movement_id: number }> =>
    apiFetch(`${BASE}/adjust`, { method: "POST", json: body });
