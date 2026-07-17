import { apiFetch } from "@/lib/api";
import type { QuerySizeDTO, ResponseSizeDTO } from "./size.schema";

const BASE = "/master/size";

export type SizeListResult = {
    items: ResponseSizeDTO[];
    total: number;
    page: number;
    take: number;
};

export const list = (params: QuerySizeDTO = {}): Promise<SizeListResult> =>
    apiFetch(BASE, { searchParams: params });
