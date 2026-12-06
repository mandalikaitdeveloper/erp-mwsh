import { z } from "zod";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import {
    ResponseItemStockOutletAdjustSchema,
    ResponseItemStockOutletCardSchema,
    ResponseItemStockOutletConditionSchema,
    ResponseItemStockOutletListSchema,
    ResponseItemStockOutletOptionSchema,
    ResponseItemStockOutletReportSchema,
    type QueryItemStockOutletCardDTO,
    type QueryItemStockOutletDTO,
    type QueryItemStockOutletOptionDTO,
    type QueryItemStockOutletReportDTO,
    type RequestItemStockOutletAdjustDTO,
    type RequestItemStockOutletConditionDTO,
    type RequestItemStockOutletConditionReverseDTO,
    type ResponseItemStockOutletAdjustDTO,
    type ResponseItemStockOutletCardDTO,
    type ResponseItemStockOutletConditionDTO,
    type ResponseItemStockOutletListDTO,
    type ResponseItemStockOutletOptionDTO,
    type ResponseItemStockOutletReportDTO,
} from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";

// `/api/app/warehouse/item-stock/outlet` (docs/modules/warehouse/item-stock/api.md → S7f delta). The read parses its answer with the shared schema.
const BASE = "/warehouse/item-stock/outlet";
const documentPath = (slug: string) => `${BASE}/condition/${encodeURIComponent(slug)}`;

// The report takes the list filters and a format, and no page: it covers every row of the view (BR36).
type ReportFilters = Omit<QueryItemStockOutletReportDTO, "format">;

export const list = async (query: QueryItemStockOutletDTO): Promise<ResponseItemStockOutletListDTO> =>
    ResponseItemStockOutletListSchema.parse(await apiFetch<unknown>(BASE, { searchParams: query }));

export const options = async (query: QueryItemStockOutletOptionDTO): Promise<ResponseItemStockOutletOptionDTO[]> =>
    z.array(ResponseItemStockOutletOptionSchema).parse(await apiFetch<unknown>(`${BASE}/options`, { searchParams: query }));

export const card = async (itemId: string, query: QueryItemStockOutletCardDTO): Promise<ResponseItemStockOutletCardDTO> =>
    ResponseItemStockOutletCardSchema.parse(await apiFetch<unknown>(`${BASE}/${encodeURIComponent(itemId)}/card`, { searchParams: query }));

export const reportCsv = async (filters: ReportFilters): Promise<Blob> =>
    apiFetchBlob(`${BASE}/report`, { searchParams: { ...filters, format: "csv" } });

export const report = async (filters: ReportFilters): Promise<ResponseItemStockOutletReportDTO> =>
    ResponseItemStockOutletReportSchema.parse(await apiFetch<unknown>(`${BASE}/report`, { searchParams: { ...filters, format: "print" } }));

export const conditionDetail = async (slug: string): Promise<ResponseItemStockOutletConditionDTO> =>
    ResponseItemStockOutletConditionSchema.parse(await apiFetch<unknown>(documentPath(slug)));

// Each write is an S11 command: a lost answer becomes ApiOutcomeUnknownError, because the key makes the resend safe (FS12).
export const adjust = async (body: RequestItemStockOutletAdjustDTO, isCurrent?: () => boolean): Promise<ResponseItemStockOutletAdjustDTO> =>
    ResponseItemStockOutletAdjustSchema.parse(await apiFetch<unknown>(`${BASE}/adjust`, { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));

export const createCondition = async (body: RequestItemStockOutletConditionDTO, isCurrent?: () => boolean): Promise<ResponseItemStockOutletConditionDTO> =>
    ResponseItemStockOutletConditionSchema.parse(await apiFetch<unknown>(`${BASE}/condition`, { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));

export const reverseCondition = async (slug: string, body: RequestItemStockOutletConditionReverseDTO, isCurrent?: () => boolean): Promise<ResponseItemStockOutletConditionDTO> =>
    ResponseItemStockOutletConditionSchema.parse(await apiFetch<unknown>(`${documentPath(slug)}/reverse`, { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));
