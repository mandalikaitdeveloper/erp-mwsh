import { apiFetch } from "@/lib/api";
import type {
    RunForecastRequestDTO, QueryForecastDTO, UpdateManualForecastRequestDTO,
    UpsertSafetyRatioRequestDTO, FinalizeForecastRequestDTO, DeleteForecastByPeriodQueryDTO,
    ForecastSettingRequestDTO, ForecastSettingResponseDTO, ResponseForecastDTO,
} from "@erp/shared/forecast/forecast.schema";

const BASE = "/forecast";

export type ForecastListResult = { items: ResponseForecastDTO[]; total: number; page: number; take: number };

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (q: QueryForecastDTO = {}): QueryParams => ({
    search: q.search as string | undefined, status: q.status as string | undefined,
    sortBy: q.sortBy as string | undefined, sortOrder: q.sortOrder as string | undefined,
    page: q.page as number | undefined, take: q.take as number | undefined,
    horizon: q.horizon as number | undefined, start_month: q.start_month as number | undefined,
    start_year: q.start_year as number | undefined,
});

export const list = (params: QueryForecastDTO = {}): Promise<ForecastListResult> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const run = (body: RunForecastRequestDTO): Promise<{ message: string; processed_records: number; skipped_fgs: string[] }> =>
    apiFetch(`${BASE}/run`, { method: "POST", json: body });

export const manualUpdate = (body: UpdateManualForecastRequestDTO): Promise<{ message: string }> =>
    apiFetch(`${BASE}/manual-update`, { method: "PATCH", json: body });

export const upsertSafetyRatio = (body: UpsertSafetyRatioRequestDTO): Promise<{ message: string }> =>
    apiFetch(`${BASE}/safety-ratio`, { method: "PATCH", json: body });

export const finalize = (body: FinalizeForecastRequestDTO): Promise<{ count: number }> =>
    apiFetch(`${BASE}/finalize`, { method: "PATCH", json: body });

export const deleteByPeriod = (params: DeleteForecastByPeriodQueryDTO): Promise<{ count: number }> =>
    apiFetch(`${BASE}/period`, { method: "DELETE", searchParams: { month: params.month as number, year: params.year as number } });

export const resetByFg = (fg_id: string): Promise<{ forecast: number; safety_stock: number }> =>
    apiFetch(`${BASE}/reset/${fg_id}`, { method: "DELETE" });

export const getSetting = (): Promise<ForecastSettingResponseDTO> => apiFetch(`${BASE}/settings`);

export const updateSetting = (body: ForecastSettingRequestDTO): Promise<ForecastSettingResponseDTO> =>
    apiFetch(`${BASE}/settings`, { method: "PUT", json: body });
