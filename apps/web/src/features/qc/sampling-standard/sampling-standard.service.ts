import {
    ResponseQCSamplingStandardListSchema,
    ResponseQCSamplingStandardSchema,
    type QueryQCSamplingStandardDeleteDTO,
    type QueryQCSamplingStandardDTO,
    type RequestQCSamplingStandardCreateDTO,
    type RequestQCSamplingStandardPublishDTO,
    type RequestQCSamplingStandardSaveDTO,
    type ResponseQCSamplingStandardDTO,
    type ResponseQCSamplingStandardListDTO,
} from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { apiFetch, type RequestOptions } from "@/lib/api";
import { parseQCResponse } from "../incoming/qc-response";

const BASE = "/qc/sampling-standard";
const INVALID = "Respons standar sampling tidak valid. Coba lagi.";
const path = (slug: string) => `${BASE}/${encodeURIComponent(slug)}`;

export async function list(query: Partial<QueryQCSamplingStandardDTO>): Promise<ResponseQCSamplingStandardListDTO> {
    const page = await apiFetch<unknown>(BASE, { searchParams: query });
    return parseQCResponse(ResponseQCSamplingStandardListSchema, page, INVALID);
}

export async function detail(slug: string): Promise<ResponseQCSamplingStandardDTO> {
    return parseQCResponse(ResponseQCSamplingStandardSchema, await apiFetch<unknown>(path(slug)), INVALID);
}

async function write(url: string, options: RequestOptions, isCurrent: () => boolean): Promise<ResponseQCSamplingStandardDTO> {
    const result = await apiFetch<unknown>(url, { ...options, isCurrent, throwOnUnknownOutcome: true });
    return parseQCResponse(ResponseQCSamplingStandardSchema, result, INVALID);
}

export function create(body: RequestQCSamplingStandardCreateDTO, isCurrent: () => boolean): Promise<ResponseQCSamplingStandardDTO> {
    return write(BASE, { method: "POST", json: body }, isCurrent);
}

export function save(slug: string, body: RequestQCSamplingStandardSaveDTO, isCurrent: () => boolean): Promise<ResponseQCSamplingStandardDTO> {
    return write(path(slug), { method: "PUT", json: body }, isCurrent);
}

export function publish(slug: string, body: RequestQCSamplingStandardPublishDTO, isCurrent: () => boolean): Promise<ResponseQCSamplingStandardDTO> {
    return write(path(slug) + "/publish", { method: "POST", json: body }, isCurrent);
}

export function remove(slug: string, query: QueryQCSamplingStandardDeleteDTO, isCurrent: () => boolean): Promise<ResponseQCSamplingStandardDTO> {
    return write(path(slug), { method: "DELETE", searchParams: query }, isCurrent);
}
