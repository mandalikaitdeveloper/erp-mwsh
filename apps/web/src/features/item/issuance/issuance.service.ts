import {
  RequestItemIssuanceLockSchema,
  type QueryItemIssuanceDTO,
  type QueryItemIssuanceEntryDTO,
  type QueryItemIssuanceItemsDTO,
  type QueryItemIssuanceRekapDTO,
  type RequestItemIssuanceLockDTO,
  type RequestSaveItemIssuanceFgDTO,
  type RequestSaveItemIssuanceRmDTO,
  type ResponseItemIssuanceDTO,
  type ResponseItemIssuanceEntryFgDTO,
  type ResponseItemIssuanceEntryRmDTO,
  type ResponseItemIssuanceLockDTO,
  type ResponseItemIssuanceLookupDTO,
  type ResponseItemIssuanceRekapDTO,
  type ResponseSaveItemIssuanceFgDTO,
  type ResponseSaveItemIssuanceRmDTO,
} from "@erp/shared/item/issuance/issuance.schema";
import {
  RequestItemIssuanceRekapReportFgSchema,
  RequestItemIssuanceRekapReportRmSchema,
  RequestItemIssuanceReportFgSchema,
  RequestItemIssuanceReportRmSchema,
  ResponseItemIssuanceRekapReportFgSchema,
  ResponseItemIssuanceRekapReportRmSchema,
  ResponseItemIssuanceReportFgSchema,
  ResponseItemIssuanceReportRmSchema,
  type RequestItemIssuanceRekapReportFgDTO,
  type RequestItemIssuanceRekapReportRmDTO,
  type RequestItemIssuanceReportFgDTO,
  type RequestItemIssuanceReportRmDTO,
  type ResponseItemIssuanceRekapReportFgDTO,
  type ResponseItemIssuanceRekapReportRmDTO,
  type ResponseItemIssuanceReportFgDTO,
  type ResponseItemIssuanceReportRmDTO,
} from "@erp/shared/item/issuance/issuance.report.schema";
import type { PaginatedResponse } from "@erp/shared";
import type { ResponseIssuanceChannelDTO } from "@erp/shared/inventory/issuance/channel/channel.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";

// URL segment of the item type: `/api/app/item/issuance/{type}/...` (docs/modules/item/issuance/api.md).
export type ItemIssuanceType = "fg" | "rm";

const base = (type: ItemIssuanceType) => `/item/issuance/${type}`;

// ─── READ ──────────────────────────────────────────────────────────
export const list = (type: ItemIssuanceType, params: QueryItemIssuanceDTO): Promise<ResponseItemIssuanceDTO> =>
  apiFetch<ResponseItemIssuanceDTO>(base(type), { searchParams: params });

export const rekap = (type: ItemIssuanceType, params: QueryItemIssuanceRekapDTO): Promise<ResponseItemIssuanceRekapDTO> =>
  apiFetch<ResponseItemIssuanceRekapDTO>(`${base(type)}/rekap`, { searchParams: params });

export const entry = (
  type: ItemIssuanceType,
  params: QueryItemIssuanceEntryDTO,
): Promise<ResponseItemIssuanceEntryFgDTO | ResponseItemIssuanceEntryRmDTO> =>
  apiFetch<ResponseItemIssuanceEntryFgDTO | ResponseItemIssuanceEntryRmDTO>(`${base(type)}/entry`, { searchParams: params });

// The Catat page and the lock panel pick an item here (`:write`, N8).
export const eligibleItems = (type: ItemIssuanceType, params: QueryItemIssuanceItemsDTO): Promise<ResponseItemIssuanceLookupDTO[]> =>
  apiFetch<ResponseItemIssuanceLookupDTO[]>(`${base(type)}/items`, { searchParams: params });

// Channel lookup of the filters, the lock panel, and the import page. The endpoint stays in the issuance module;
// after the be merge its `requireAnyPerm` takes the new read keys (plan N3).
type ChannelLookupParams = { is_active?: boolean; page?: number; take?: number };

export const channels = (
  params: ChannelLookupParams = {},
): Promise<PaginatedResponse<ResponseIssuanceChannelDTO, ChannelLookupParams>> =>
  apiFetch<PaginatedResponse<ResponseIssuanceChannelDTO, ChannelLookupParams>>("/inventory/issuance/channels", { searchParams: params });

// ─── WRITE ─────────────────────────────────────────────────────────
// Absolute values: a repeat gives the same result (BR1). A lost answer becomes ApiOutcomeUnknownError.
export const save = (
  type: ItemIssuanceType,
  body: RequestSaveItemIssuanceFgDTO | RequestSaveItemIssuanceRmDTO,
): Promise<ResponseSaveItemIssuanceFgDTO | ResponseSaveItemIssuanceRmDTO> =>
  apiFetch<ResponseSaveItemIssuanceFgDTO | ResponseSaveItemIssuanceRmDTO>(base(type), {
    method: "PUT",
    json: body,
    throwOnUnknownOutcome: true,
  });

// ─── ACTION ────────────────────────────────────────────────────────
// Lock and unlock set an absolute state (BR7). A lost answer becomes ApiOutcomeUnknownError (DS-M07).
export const lock = (type: ItemIssuanceType, body: RequestItemIssuanceLockDTO): Promise<ResponseItemIssuanceLockDTO> =>
  apiFetch<ResponseItemIssuanceLockDTO>(`${base(type)}/lock`, {
    method: "POST",
    json: RequestItemIssuanceLockSchema.parse(body),
    throwOnUnknownOutcome: true,
  });

// ─── REPORT (export-csv, print-report) ─────────────────────────────
const periodRequest = { fg: RequestItemIssuanceReportFgSchema, rm: RequestItemIssuanceReportRmSchema } as const;
const periodResponse = { fg: ResponseItemIssuanceReportFgSchema, rm: ResponseItemIssuanceReportRmSchema } as const;
const rekapRequest = { fg: RequestItemIssuanceRekapReportFgSchema, rm: RequestItemIssuanceRekapReportRmSchema } as const;
const rekapResponse = { fg: ResponseItemIssuanceRekapReportFgSchema, rm: ResponseItemIssuanceRekapReportRmSchema } as const;

export const reportCsv = async (
  type: ItemIssuanceType,
  body: RequestItemIssuanceReportFgDTO | RequestItemIssuanceReportRmDTO,
): Promise<Blob> =>
  apiFetchBlob(`${base(type)}/report/csv`, { method: "POST", json: periodRequest[type].parse(body) });

export const report = async (
  type: ItemIssuanceType,
  body: RequestItemIssuanceReportFgDTO | RequestItemIssuanceReportRmDTO,
): Promise<ResponseItemIssuanceReportFgDTO | ResponseItemIssuanceReportRmDTO> =>
  periodResponse[type].parse(await apiFetch<unknown>(`${base(type)}/report/print`, {
    method: "POST",
    json: periodRequest[type].parse(body),
  }));

export const rekapReportCsv = async (
  type: ItemIssuanceType,
  body: RequestItemIssuanceRekapReportFgDTO | RequestItemIssuanceRekapReportRmDTO,
): Promise<Blob> =>
  apiFetchBlob(`${base(type)}/rekap/report/csv`, { method: "POST", json: rekapRequest[type].parse(body) });

export const rekapReport = async (
  type: ItemIssuanceType,
  body: RequestItemIssuanceRekapReportFgDTO | RequestItemIssuanceRekapReportRmDTO,
): Promise<ResponseItemIssuanceRekapReportFgDTO | ResponseItemIssuanceRekapReportRmDTO> =>
  rekapResponse[type].parse(await apiFetch<unknown>(`${base(type)}/rekap/report/print`, {
    method: "POST",
    json: rekapRequest[type].parse(body),
  }));
