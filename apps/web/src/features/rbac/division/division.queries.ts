import { queryOptions } from "@tanstack/react-query";
import * as divisionService from "./division.service";
import type { QueryDivisionDTO } from "./division.schema";

export const divisionQueries = {
    list: (params: QueryDivisionDTO = {}) =>
        queryOptions({
            queryKey: ["rbac.division", "list", params] as const,
            queryFn: () => divisionService.list(params),
            staleTime: 60_000,
        }),
};
