import { queryOptions } from "@tanstack/react-query";
import * as userService from "./user.service";
import type { QueryUserDTO } from "./user.schema";
import { USER_ROLE_OPTIONS_KEY } from "@/features/rbac/rbac-keys";

export const userQueries = {
    list: (params: QueryUserDTO = {}) =>
        queryOptions({
            queryKey: ["user.list", params],
            queryFn: () => userService.list(params),
        }),
    detail: (id: string) =>
        queryOptions({
            queryKey: ["user.detail", id],
            queryFn: () => userService.detail(id),
        }),
};

/** One key, defined in `rbac-keys.ts`, so the RBAC hooks invalidate exactly this query. */
export const roleOptionQueries = {
    options: () =>
        queryOptions({
            queryKey: USER_ROLE_OPTIONS_KEY,
            queryFn: userService.listRoleOptions,
            staleTime: 5 * 60 * 1000,
        }),
};
