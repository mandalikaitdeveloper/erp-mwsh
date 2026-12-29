import { ResponseSignOffSchema, type QueryProdevSignOffDTO, type ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { apiFetch } from "@/lib/api";

// The wire carries dates as ISO strings; the shared schema turns them into Date.
const parseView = (request: Promise<unknown>): Promise<ResponseSignOffDTO> => request.then((response) => ResponseSignOffSchema.parse(response));

const BASE = "/prodev/projections";
const path = (id: string): string => `${BASE}/${encodeURIComponent(id)}/sign-off`;

export const get = (id: string, params: QueryProdevSignOffDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(path(id), { searchParams: params }));
