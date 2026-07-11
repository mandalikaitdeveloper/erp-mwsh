import { queryOptions, keepPreviousData } from "@tanstack/react-query";
import { listFG } from "./fg.service";
import type { QueryFGDTO } from "./fg.schema";

export const fgMasterQueries = {
    list: (query: QueryFGDTO) =>
        queryOptions({
            queryKey: ["master.fg", "list", query] as const,
            queryFn: () => listFG(query),
            staleTime: 5 * 60 * 1000,
            placeholderData: keepPreviousData,
        }),
};
