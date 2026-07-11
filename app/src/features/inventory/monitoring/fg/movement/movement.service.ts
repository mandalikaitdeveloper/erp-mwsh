import { apiFetch } from "@/lib/api";
import type { QueryFGMovementDTO, RequestCorrectFGMovementDTO, ResponseFGMovementDTO } from "./movement.schema";

const BASE = "/inventory/monitoring/fg/movement";

export const list = (params: QueryFGMovementDTO): Promise<{ data: ResponseFGMovementDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const correct = (id: number, body: RequestCorrectFGMovementDTO): Promise<void> =>
    apiFetch(`${BASE}/correct/${id}`, { method: "POST", json: body });
