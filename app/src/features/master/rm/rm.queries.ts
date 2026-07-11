import { queryOptions, keepPreviousData } from "@tanstack/react-query";
import { listRM } from "./rm.service";
import type { QueryRMDTO } from "./rm.schema";

export const rmMasterQueries = {
    list: (query: QueryRMDTO) =>
        queryOptions({
            queryKey: ["master.rm", "list", query] as const,
            queryFn: () => listRM(query),
            staleTime: 5 * 60 * 1000,
            placeholderData: keepPreviousData,
        }),
};
