import { queryOptions, keepPreviousData } from "@tanstack/react-query";
import { listOutlet } from "./outlet.service";
import type { QueryOutletDTO } from "./outlet.service";

export const outletMasterQueries = {
    list: (query: QueryOutletDTO) =>
        queryOptions({
            queryKey: ["master.outlet", "list", query] as const,
            queryFn: () => listOutlet(query),
            staleTime: 5 * 60 * 1000,
            placeholderData: keepPreviousData,
        }),
};
