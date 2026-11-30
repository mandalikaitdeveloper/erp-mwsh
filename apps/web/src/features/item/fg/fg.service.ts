import type { PaginatedResponse } from "@erp/shared/types";
import {
  RequestReportFgItemSchema,
  ResponseReportFgItemSchema,
  type BulkOthersItemDTO,
  type BulkPlanPurchaseItemDTO,
  type BulkStatusItemDTO,
  type QueryFgItemDTO,
  type RequestCreateFgItemDTO,
  type RequestReportFgItemDTO,
  type RequestUpdateFgItemDTO,
  type ResponseBulkOthersItemDTO,
  type ResponseBulkPlanPurchaseItemDTO,
  type ResponseBulkStatusItemDTO,
  type ResponseCleanTrashItemDTO,
  type ResponseItemDTO,
  type ResponseReportFgItemDTO,
} from "@erp/shared/item/item.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import { toItemSearchParams } from "../item-query-params";

const BASE = "/item/fg";

// ─── READ ──────────────────────────────────────────────────────────
export const list = (params: QueryFgItemDTO = {}): Promise<PaginatedResponse<ResponseItemDTO, QueryFgItemDTO>> =>
  apiFetch(BASE, { searchParams: toItemSearchParams(params) });

export const detail = (id: string): Promise<ResponseItemDTO> =>
  apiFetch(`${BASE}/${id}`);

// ─── WRITE ─────────────────────────────────────────────────────────
// A lost answer to a save becomes ApiOutcomeUnknownError, so the panel shows the uncertain outcome (DS-M07).
export const create = (body: RequestCreateFgItemDTO): Promise<ResponseItemDTO> =>
  apiFetch(BASE, { method: "POST", json: body, throwOnUnknownOutcome: true });

export const update = (id: string, body: RequestUpdateFgItemDTO): Promise<ResponseItemDTO> =>
  apiFetch(`${BASE}/${id}`, { method: "PUT", json: body, throwOnUnknownOutcome: true });

// ─── ACTION (Trash lifecycle and bulk status) ──────────────────────
// Trash and restore answer with the item. Clean Trash and bulk status answer with a changed count (N7).
// BR36, AC84: a Trash that also deletes the recipe sends delete_recipe and the item version the screen saw.
// A lost answer of that Trash throws ApiOutcomeUnknownError (FS12).
export const trash = (id: string, recipe?: { version: number }): Promise<ResponseItemDTO> =>
  recipe === undefined
    ? apiFetch(`${BASE}/${id}`, { method: "DELETE" })
    : apiFetch(`${BASE}/${id}`, {
      method: "DELETE",
      searchParams: { delete_recipe: true, version: recipe.version },
      throwOnUnknownOutcome: true,
    });

export const restore = (id: string): Promise<ResponseItemDTO> =>
  apiFetch(`${BASE}/${id}/restore`, { method: "PATCH" });

export const cleanTrash = (): Promise<ResponseCleanTrashItemDTO> =>
  apiFetch(`${BASE}/trash`, { method: "DELETE" });

export const bulkStatus = (body: BulkStatusItemDTO): Promise<ResponseBulkStatusItemDTO> =>
  apiFetch(`${BASE}/status`, { method: "PATCH", json: body });

// BR22: bulk Others on or off. BR26: permanent delete of one item in Sampah. Both answer with a count.
export const bulkOthers = (body: BulkOthersItemDTO): Promise<ResponseBulkOthersItemDTO> =>
  apiFetch(`${BASE}/others`, { method: "PATCH", json: body });

// BR10: bulk "Rencanakan Pembelian" on or off for 1 to 500 selected FG items. Answers with a count.
export const bulkPlanPurchase = (body: BulkPlanPurchaseItemDTO): Promise<ResponseBulkPlanPurchaseItemDTO> =>
  apiFetch(`${BASE}/plan-purchase`, { method: "PATCH", json: body });

export const permanentDelete = (id: string): Promise<{ count: number }> =>
  apiFetch(`${BASE}/${id}/permanent`, { method: "DELETE" });

// ─── REPORT (export-csv: CSV blob and print JSON) ──────────────────
export const reportCsv = async (body: RequestReportFgItemDTO): Promise<Blob> =>
  apiFetchBlob(`${BASE}/report/csv`, { method: "POST", json: RequestReportFgItemSchema.parse(body) });

export const report = async (body: RequestReportFgItemDTO): Promise<ResponseReportFgItemDTO> =>
  ResponseReportFgItemSchema.parse(await apiFetch<unknown>(`${BASE}/report/print`, {
    method: "POST",
    json: RequestReportFgItemSchema.parse(body),
  }));
