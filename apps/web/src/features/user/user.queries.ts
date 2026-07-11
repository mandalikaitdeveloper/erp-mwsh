import { queryOptions } from "@tanstack/react-query";
import * as userService from "./user.service";
import type { QueryUserDTO } from "./user.schema";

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
