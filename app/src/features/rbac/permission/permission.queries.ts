import { queryOptions } from "@tanstack/react-query";
import * as permissionService from "./permission.service";

export const permissionQueries = {
    catalog: () =>
        queryOptions({
            queryKey: ["rbac.permission", "catalog"] as const,
            queryFn: () => permissionService.list(),
            staleTime: 10 * 60 * 1000,
        }),
};
