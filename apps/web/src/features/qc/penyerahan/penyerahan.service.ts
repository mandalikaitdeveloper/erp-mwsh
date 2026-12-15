import { apiFetch } from "@/lib/api";
import {
  ResponseQCPenyerahanListSchema,
  ResponseQCPenyerahanPrintSchema,
  ResponseQCPenyerahanSchema,
  type QueryQCPenyerahanDTO,
  type RequestQCPenyerahanReverseDTO,
  type RequestQCPenyerahanSubmitDTO,
  type ResponseQCPenyerahanDTO,
  type ResponseQCPenyerahanListDTO,
  type ResponseQCPenyerahanPrintDTO,
} from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { parseQCResponse } from "../incoming/qc-response";

const BASE = "/qc/penyerahan";
const INVALID = "Respons Penyerahan QC tidak valid. Coba lagi.";

const path = (slug: string, ...rest: string[]): string =>
  [`${BASE}/${encodeURIComponent(slug)}`, ...rest.map(encodeURIComponent)].join("/");
const post = async (url: string, body: object): Promise<ResponseQCPenyerahanDTO> =>
  parseQCResponse(ResponseQCPenyerahanSchema, await apiFetch<unknown>(url, { method: "POST", json: body }), INVALID);

export const list = async (query: Partial<QueryQCPenyerahanDTO> = {}): Promise<ResponseQCPenyerahanListDTO> =>
  parseQCResponse(ResponseQCPenyerahanListSchema, await apiFetch<unknown>(BASE, { searchParams: query }), INVALID);

export const detail = async (slug: string): Promise<ResponseQCPenyerahanDTO> =>
  parseQCResponse(ResponseQCPenyerahanSchema, await apiFetch<unknown>(path(slug)), INVALID);

// "Cetak" of a POSTED or REVERSED document; a DRAFT answers 409 QC_PENYERAHAN_STATE_INVALID.
export const printData = async (slug: string): Promise<ResponseQCPenyerahanPrintDTO> =>
  parseQCResponse(ResponseQCPenyerahanPrintSchema, await apiFetch<unknown>(path(slug, "print-data")), INVALID);

// "Ajukan" of a DRAFT: posts at once (BR40).
export const submit = (slug: string, body: RequestQCPenyerahanSubmitDTO): Promise<ResponseQCPenyerahanDTO> =>
  post(path(slug, "submit"), body);

// "Balik" of a POSTED document, once, whole (BR42).
export const reverse = (slug: string, body: RequestQCPenyerahanReverseDTO): Promise<ResponseQCPenyerahanDTO> =>
  post(path(slug, "reverse"), body);
