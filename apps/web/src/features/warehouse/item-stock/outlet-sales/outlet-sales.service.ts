import { apiFetch, apiFetchBlob } from "@/lib/api";
import {
    RequestExecuteItemStockSalesImportSchema,
    RequestPreviewItemStockSalesImportSchema,
    ResponseEnqueueItemStockSalesImportSchema,
    ResponseItemStockSalesImportLineListSchema,
    ResponseItemStockSalesImportListSchema,
    ResponseItemStockSalesImportPreviewSchema,
    ResponseItemStockSalesImportSchema,
    ResponseItemStockSalesImportStatusSchema,
    type QueryItemStockSalesImportDTO,
    type QueryItemStockSalesImportLineDTO,
    type RequestCancelItemStockSalesImportDTO,
    type ResponseEnqueueItemStockSalesImportDTO,
    type ResponseItemStockSalesImportDTO,
    type ResponseItemStockSalesImportLineListDTO,
    type ResponseItemStockSalesImportListDTO,
    type ResponseItemStockSalesImportPreviewDTO,
    type ResponseItemStockSalesImportStatusDTO,
} from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";

// `/api/app/warehouse/item-stock/outlet/sales-import` (docs/modules/warehouse/item-stock/api.md → S7g delta). Each answer is parsed with the shared schema.
const BASE = "/warehouse/item-stock/outlet/sales-import";
const documentPath = (slug: string) => `${BASE}/${encodeURIComponent(slug)}`;

// `searchParams` takes text: a date of the validated query goes on the wire as `YYYY-MM-DD` (the zDate value is UTC midnight).
const wireDay = (value: Date | undefined): string | undefined => value?.toISOString().slice(0, 10);

// ─── Wizard: template, preview, execute, status ───────────────────────────
export const template = (): Promise<Blob> => apiFetchBlob(`${BASE}/template`);

/** The multipart form has two fields: the CSV and `sales_date`. The date is checked before the request and sent as typed. */
export async function preview(file: File, request: { sales_date: string }): Promise<ResponseItemStockSalesImportPreviewDTO> {
    RequestPreviewItemStockSalesImportSchema.parse(request);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("sales_date", request.sales_date);
    return ResponseItemStockSalesImportPreviewSchema.parse(await apiFetch<unknown>(`${BASE}/preview`, { method: "POST", formData }));
}

export const getPreview = async (importId: string): Promise<ResponseItemStockSalesImportPreviewDTO> =>
    ResponseItemStockSalesImportPreviewSchema.parse(await apiFetch<unknown>(`${BASE}/preview/${importId}`));

export async function execute(importId: string): Promise<ResponseEnqueueItemStockSalesImportDTO> {
    const json = RequestExecuteItemStockSalesImportSchema.parse({ import_id: importId });
    return ResponseEnqueueItemStockSalesImportSchema.parse(await apiFetch<unknown>(`${BASE}/execute`, { method: "POST", json }));
}

export const getStatus = async (importId: string): Promise<ResponseItemStockSalesImportStatusDTO> =>
    ResponseItemStockSalesImportStatusSchema.parse(await apiFetch<unknown>(`${BASE}/status/${importId}`));

// ─── Riwayat Impor Penjualan: list, import, lines ─────────────────────────
export const list = async (query: QueryItemStockSalesImportDTO): Promise<ResponseItemStockSalesImportListDTO> =>
    ResponseItemStockSalesImportListSchema.parse(
        await apiFetch<unknown>(BASE, { searchParams: { ...query, sales_date_from: wireDay(query.sales_date_from), sales_date_to: wireDay(query.sales_date_to) } }),
    );

export const detail = async (slug: string): Promise<ResponseItemStockSalesImportDTO> =>
    ResponseItemStockSalesImportSchema.parse(await apiFetch<unknown>(documentPath(slug)));

export const lines = async (slug: string, query: QueryItemStockSalesImportLineDTO): Promise<ResponseItemStockSalesImportLineListDTO> =>
    ResponseItemStockSalesImportLineListSchema.parse(await apiFetch<unknown>(`${documentPath(slug)}/lines`, { searchParams: query }));

// An S11 command: a lost answer becomes ApiOutcomeUnknownError, because the key makes the resend safe (FS12).
export const cancel = async (slug: string, body: RequestCancelItemStockSalesImportDTO, isCurrent?: () => boolean): Promise<ResponseItemStockSalesImportDTO> =>
    ResponseItemStockSalesImportSchema.parse(
        await apiFetch<unknown>(`${documentPath(slug)}/cancel`, { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }),
    );
