import { apiFetch } from "@/lib/api";
import {
  ResponseQCPenyerahanListSchema,
  ResponseQCPenyerahanLotListSchema,
  ResponseQCPenyerahanSchema,
  type QueryQCPenyerahanDTO,
  type QueryQCPenyerahanLotDTO,
  type RequestQCPenyerahanDTO,
  type RequestQCPenyerahanReceiveDTO,
  type RequestQCPenyerahanReverseDTO,
  type ResponseQCPenyerahanDTO,
  type ResponseQCPenyerahanListDTO,
  type ResponseQCPenyerahanLotListDTO,
} from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { parseQCResponse } from "../incoming/qc-response";

const BASE = "/qc/penyerahan";
const INVALID = "Respons penyerahan tidak valid. Coba lagi.";

const path = (slug: string): string => `${BASE}/${encodeURIComponent(slug)}`;

/** "Siap Diserahkan": the lots on HOLD and the RELEASE lots with a quantity left (BR13). */
export const listLots = async (query: Partial<QueryQCPenyerahanLotDTO> = {}): Promise<ResponseQCPenyerahanLotListDTO> =>
  parseQCResponse(ResponseQCPenyerahanLotListSchema, await apiFetch<unknown>(`${BASE}/lots`, { searchParams: query }), INVALID);

/** "Riwayat": every document (BR18). */
export const list = async (query: Partial<QueryQCPenyerahanDTO> = {}): Promise<ResponseQCPenyerahanListDTO> =>
  parseQCResponse(ResponseQCPenyerahanListSchema, await apiFetch<unknown>(BASE, { searchParams: query }), INVALID);

export const detail = async (slug: string): Promise<ResponseQCPenyerahanDTO> =>
  parseQCResponse(ResponseQCPenyerahanSchema, await apiFetch<unknown>(path(slug)), INVALID);

/** A lost answer is an ApiOutcomeUnknownError, so the hook keeps the attempt with its key (FS12). */
export const create = async (body: RequestQCPenyerahanDTO, isCurrent: () => boolean): Promise<ResponseQCPenyerahanDTO> =>
  parseQCResponse(ResponseQCPenyerahanSchema, await apiFetch<unknown>(BASE, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true }), INVALID);

export const receive = async (slug: string, body: RequestQCPenyerahanReceiveDTO, isCurrent: () => boolean): Promise<ResponseQCPenyerahanDTO> =>
  parseQCResponse(ResponseQCPenyerahanSchema, await apiFetch<unknown>(`${path(slug)}/receive`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true }), INVALID);

export const reverse = async (slug: string, body: RequestQCPenyerahanReverseDTO, isCurrent: () => boolean): Promise<ResponseQCPenyerahanDTO> =>
  parseQCResponse(ResponseQCPenyerahanSchema, await apiFetch<unknown>(`${path(slug)}/reverse`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true }), INVALID);
