import { queryOptions, keepPreviousData } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type { QueryRMDTO, ResponseRMDTO } from "./rm.schema";

type ListRMData = { data: ResponseRMDTO[]; len: number };
const listRM = (query: QueryRMDTO = {}): Promise<ListRMData> => apiFetch("/master/rm", { searchParams: query });

export const rmMasterQueries = {
    list: (query: QueryRMDTO) =>
        queryOptions({
            queryKey: ["master.rm", "list", query] as const,
            queryFn: () => listRM(query),
            staleTime: 5 * 60 * 1000,
            placeholderData: keepPreviousData,
        }),
};
