import { ResponseSignOffSchema, type QueryRmSignOffDTO, type ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { apiFetch } from "@/lib/api";

// The wire carries dates as ISO strings; the shared schema turns them into Date.
const parseView = (request: Promise<unknown>): Promise<ResponseSignOffDTO> => request.then((response) => ResponseSignOffSchema.parse(response));

const BASE = "/forecast/rm/sign-off";

export const getRm = (params: QueryRmSignOffDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(BASE, { searchParams: params }));
