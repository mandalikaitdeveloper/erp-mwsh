import type { PaginatedResponse } from "@erp/shared/types";
import {
  RequestReportFgItemSchema,
  ResponseReportFgItemSchema,
  type BulkStatusItemDTO,
  type QueryItemDTO,
  type RequestCreateFgItemDTO,
  type RequestReportFgItemDTO,
  type RequestUpdateFgItemDTO,
  type ResponseBulkStatusItemDTO,
  type ResponseCleanTrashItemDTO,
  type ResponseItemDTO,
  type ResponseReportFgItemDTO,
} from "@erp/shared/item/item.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import { toItemSearchParams } from "../item-query-params";

const BASE = "/item/fg";

// ─── READ ──────────────────────────────────────────────────────────
export const list = (params: QueryItemDTO = {}): Promise<PaginatedResponse<ResponseItemDTO, QueryItemDTO>> =>
  apiFetch(BASE, { searchParams: toItemSearchParams(params) });

export const detail = (id: string): Promise<ResponseItemDTO> =>
  apiFetch(`${BASE}/${id}`);

// ─── WRITE ─────────────────────────────────────────────────────────
export const create = (body: RequestCreateFgItemDTO): Promise<ResponseItemDTO> =>
  apiFetch(BASE, { method: "POST", json: body });

export const update = (id: string, body: RequestUpdateFgItemDTO): Promise<ResponseItemDTO> =>
  apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });

// ─── ACTION (Trash lifecycle and bulk status) ──────────────────────
// Trash and restore answer with the item. Clean Trash and bulk status answer with a changed count (N7).
export const trash = (id: string): Promise<ResponseItemDTO> =>
  apiFetch(`${BASE}/${id}`, { method: "DELETE" });

export const restore = (id: string): Promise<ResponseItemDTO> =>
  apiFetch(`${BASE}/${id}/restore`, { method: "PATCH" });

export const cleanTrash = (): Promise<ResponseCleanTrashItemDTO> =>
  apiFetch(`${BASE}/trash`, { method: "DELETE" });

export const bulkStatus = (body: BulkStatusItemDTO): Promise<ResponseBulkStatusItemDTO> =>
  apiFetch(`${BASE}/status`, { method: "PATCH", json: body });

// ─── REPORT (export-csv: CSV blob and print JSON) ──────────────────
export const reportCsv = async (body: RequestReportFgItemDTO): Promise<Blob> =>
  apiFetchBlob(`${BASE}/report/csv`, { method: "POST", json: RequestReportFgItemSchema.parse(body) });

export const report = async (body: RequestReportFgItemDTO): Promise<ResponseReportFgItemDTO> =>
  ResponseReportFgItemSchema.parse(await apiFetch<unknown>(`${BASE}/report/print`, {
    method: "POST",
    json: RequestReportFgItemSchema.parse(body),
  }));
