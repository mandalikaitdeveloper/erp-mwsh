import { apiFetch } from "@/lib/api";
import type { QueryRMMovementDTO, RequestCorrectRMMovementDTO, ResponseRMMovementDTO } from "./movement.schema";

const BASE = "/inventory/monitoring/rm/movement";

export const list = (params: QueryRMMovementDTO): Promise<{ data: ResponseRMMovementDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const correct = (id: number, body: RequestCorrectRMMovementDTO): Promise<void> =>
    apiFetch(`${BASE}/correct/${id}`, { method: "POST", json: body });
