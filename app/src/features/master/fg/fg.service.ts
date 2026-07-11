import { apiFetch } from "@/lib/api";
import type { ListFGData, QueryFGDTO } from "./fg.schema";

const BASE = "/master/fg";

export const listFG = (query: QueryFGDTO = {}): Promise<ListFGData> =>
    apiFetch(BASE, { searchParams: query });
