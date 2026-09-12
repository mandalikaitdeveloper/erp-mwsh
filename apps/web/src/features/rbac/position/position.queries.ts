import { queryOptions } from "@tanstack/react-query";
import * as positionService from "./position.service";
import type { QueryPositionDTO } from "@erp/shared/rbac/position/position.schema";

export const positionQueries = {
    list: (params: QueryPositionDTO = {}) =>
        queryOptions({
            queryKey: ["rbac.position", "list", params] as const,
            queryFn: () => positionService.list(params),
            staleTime: 60_000,
        }),
    detail: (id: string) =>
        queryOptions({
            queryKey: ["rbac.position", "detail", id] as const,
            queryFn: () => positionService.detail(id),
            staleTime: 0,
        }),
};
