import { apiFetch, apiFetchBlob } from "@/lib/api";
import {
    RequestItemStockReportSchema,
    RequestItemStockSummaryReportSchema,
    ResponseAdjustItemStockSchema,
    ResponseItemStockLocationsSchema,
    ResponseItemStockReportSchema,
    ResponseItemStockSchema,
    ResponseItemStockSummarySchema,
    type QueryItemStockDTO,
    type QueryItemStockLocationsDTO,
    type QueryItemStockSummaryDTO,
    type RequestAdjustItemStockFgDTO,
    type RequestAdjustItemStockRmDTO,
    type RequestItemStockReportDTO,
    type RequestItemStockSummaryReportDTO,
    type ResponseAdjustItemStockDTO,
    type ResponseItemStockDTO,
    type ResponseItemStockLocationsDTO,
    type ResponseItemStockReportDTO,
    type ResponseItemStockSummaryDTO,
} from "@erp/shared/warehouse/stock/stock/stock.schema";

// URL segment of the item type: `/api/app/warehouse/stock/{fg|rm}` (docs/modules/warehouse/item-stock/api.md).
export type ItemStockType = "fg" | "rm";

const base = (type: ItemStockType) => `/warehouse/stock/${type}`;

// ─── READ ──────────────────────────────────────────────────────────
// Each read parses the answer with the shared schema. Dates and defaults come from the schema, not from the caller.
export const list = async (type: ItemStockType, query: QueryItemStockDTO): Promise<ResponseItemStockDTO> =>
    ResponseItemStockSchema.parse(await apiFetch<unknown>(base(type), { searchParams: query }));

export const summary = async (type: ItemStockType, query: QueryItemStockSummaryDTO): Promise<ResponseItemStockSummaryDTO> =>
    ResponseItemStockSummarySchema.parse(await apiFetch<unknown>(`${base(type)}/summary`, { searchParams: query }));

// The Warehouse lookup of the filter and the adjust panel. It holds live STANDARD Warehouses only (api.md).
// `purpose=disposal` also adds the live QC Warehouse; only the disposal form sends it (S4-2c, BR50). No purpose, no parameter.
export const locations = async (type: ItemStockType, purpose?: QueryItemStockLocationsDTO["purpose"]): Promise<ResponseItemStockLocationsDTO> =>
    ResponseItemStockLocationsSchema.parse(
        purpose
            ? await apiFetch<unknown>(`${base(type)}/locations`, { searchParams: { purpose } })
            : await apiFetch<unknown>(`${base(type)}/locations`),
    );

// ─── WRITE ─────────────────────────────────────────────────────────
// A replay answers 200 with `replayed: true`. The caller treats both answers as a success (BR9).
// A lost answer becomes ApiOutcomeUnknownError, because the key makes the retry safe (S11, FS12).
// The optional guard tells apiFetch when the identity that asked is gone (compare tracking.service.ts).
export const adjust = async (
    type: ItemStockType,
    body: RequestAdjustItemStockFgDTO | RequestAdjustItemStockRmDTO,
    isCurrent?: () => boolean,
): Promise<ResponseAdjustItemStockDTO> =>
    ResponseAdjustItemStockSchema.parse(await apiFetch<unknown>(`${base(type)}/adjust`, {
        method: "POST",
        json: body,
        throwOnUnknownOutcome: true,
        ...(isCurrent ? { isCurrent } : {}),
    }));

// ─── REPORT (export-csv, print-report) ─────────────────────────────
// CSV returns a file blob. Print returns the table report JSON for the print window.
// The functions are async, so an invalid body rejects instead of throwing before the call (FD03).
export const reportCsv = async (type: ItemStockType, body: RequestItemStockReportDTO): Promise<Blob> =>
    apiFetchBlob(`${base(type)}/report/csv`, { method: "POST", json: RequestItemStockReportSchema.parse(body) });

export const report = async (type: ItemStockType, body: RequestItemStockReportDTO): Promise<ResponseItemStockReportDTO> =>
    ResponseItemStockReportSchema.parse(await apiFetch<unknown>(`${base(type)}/report/print`, {
        method: "POST",
        json: RequestItemStockReportSchema.parse(body),
    }));

export const summaryReportCsv = async (type: ItemStockType, body: RequestItemStockSummaryReportDTO): Promise<Blob> =>
    apiFetchBlob(`${base(type)}/summary/report/csv`, { method: "POST", json: RequestItemStockSummaryReportSchema.parse(body) });

export const summaryReport = async (type: ItemStockType, body: RequestItemStockSummaryReportDTO): Promise<ResponseItemStockReportDTO> =>
    ResponseItemStockReportSchema.parse(await apiFetch<unknown>(`${base(type)}/summary/report/print`, {
        method: "POST",
        json: RequestItemStockSummaryReportSchema.parse(body),
    }));
