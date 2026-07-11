import { apiFetch } from "@/lib/api";
import type {
    QueryPeriodMovementsDTO,
    QueryPeriodSnapshotDTO,
    RequestClosePeriodDTO,
    ResponseClosePeriodDTO,
    ResponseMovementItemDTO,
    ResponsePeriodDTO,
    ResponseSnapshotDTO,
} from "./period.schema";

const BASE = "/inventory/period";

export const close = (body: RequestClosePeriodDTO): Promise<ResponseClosePeriodDTO> =>
    apiFetch(`${BASE}/close`, { method: "POST", json: body });

export const list = (location_id: number): Promise<ResponsePeriodDTO[]> =>
    apiFetch(`${BASE}/${location_id}`);

export const getSnapshot = (
    location_id: number,
    params: QueryPeriodSnapshotDTO,
): Promise<ResponseSnapshotDTO> =>
    apiFetch(`${BASE}/${location_id}/snapshot`, { searchParams: params });

export const listMovements = (
    location_id: number,
    params: QueryPeriodMovementsDTO,
): Promise<{ data: ResponseMovementItemDTO[]; len: number }> =>
    apiFetch(`${BASE}/${location_id}/movements`, { searchParams: params });
