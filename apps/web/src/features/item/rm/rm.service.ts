import type { PaginatedResponse } from "@erp/shared/types";
import {
  RequestReportItemSchema,
  ResponseReportItemSchema,
  type BulkStatusItemDTO,
  type QueryItemDTO,
  type RequestCreateRmItemDTO,
  type RequestReportItemDTO,
  type RequestUpdateRmItemDTO,
  type ResponseItemDTO,
  type ResponseReportItemDTO,
} from "@erp/shared/item/item.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";

const BASE = "/item/rm";

// ─── READ ──────────────────────────────────────────────────────────
export const list = (params: QueryItemDTO = {}): Promise<PaginatedResponse<ResponseItemDTO, QueryItemDTO>> =>
  apiFetch(BASE, { searchParams: params });

export const detail = (id: string): Promise<ResponseItemDTO> =>
  apiFetch(`${BASE}/${id}`);

// ─── WRITE ─────────────────────────────────────────────────────────
export const create = (body: RequestCreateRmItemDTO): Promise<ResponseItemDTO> =>
  apiFetch(BASE, { method: "POST", json: body });

export const update = (id: string, body: RequestUpdateRmItemDTO): Promise<ResponseItemDTO> =>
  apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });

// ─── ACTION (Trash lifecycle and bulk status) ──────────────────────
// The contract does not define the response body of these four routes. The client reads none of it.
export const trash = (id: string): Promise<void> =>
  apiFetch(`${BASE}/${id}`, { method: "DELETE" });

export const restore = (id: string): Promise<void> =>
  apiFetch(`${BASE}/${id}/restore`, { method: "PATCH" });

export const cleanTrash = (): Promise<void> =>
  apiFetch(`${BASE}/trash`, { method: "DELETE" });

export const bulkStatus = (body: BulkStatusItemDTO): Promise<void> =>
  apiFetch(`${BASE}/status`, { method: "PATCH", json: body });

// ─── REPORT (export-csv: CSV blob and print JSON) ──────────────────
export const reportCsv = async (body: RequestReportItemDTO): Promise<Blob> =>
  apiFetchBlob(`${BASE}/report/csv`, { method: "POST", json: RequestReportItemSchema.parse(body) });

export const report = async (body: RequestReportItemDTO): Promise<ResponseReportItemDTO> =>
  ResponseReportItemSchema.parse(await apiFetch<unknown>(`${BASE}/report/print`, {
    method: "POST",
    json: RequestReportItemSchema.parse(body),
  }));
