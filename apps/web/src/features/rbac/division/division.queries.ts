import { queryOptions } from "@tanstack/react-query";
import { RBAC_KEYS } from "../rbac-keys";
import * as divisionService from "./division.service";

export const divisionQueries = {
    tree: () =>
        queryOptions({
            queryKey: [...RBAC_KEYS.division, "tree"] as const,
            queryFn: () => divisionService.tree(),
            staleTime: 30_000,
        }),
};
