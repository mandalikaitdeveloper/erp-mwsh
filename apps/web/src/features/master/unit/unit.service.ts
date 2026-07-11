import { apiFetch } from "@/lib/api";
import type { QueryUnitDTO, ResponseUnitDTO } from "./unit.schema";

const BASE = "/master/unit";

export type UnitListResult = {
    items: ResponseUnitDTO[];
    total: number;
    page: number;
    take: number;
};

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (q: QueryUnitDTO = {}): QueryParams => ({
    search: q.search,
    page: q.page,
    take: q.take,
});

export const list = (params: QueryUnitDTO = {}): Promise<UnitListResult> =>
    apiFetch(BASE, { searchParams: toParams(params) });
