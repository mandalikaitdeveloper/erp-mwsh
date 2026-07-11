import { apiFetch } from "@/lib/api";
import type { ListRMData, QueryRMDTO } from "./rm.schema";

const BASE = "/master/rm";

export const listRM = (query: QueryRMDTO = {}): Promise<ListRMData> =>
    apiFetch(BASE, { searchParams: query });
