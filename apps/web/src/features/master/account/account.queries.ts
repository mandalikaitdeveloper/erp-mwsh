import { queryOptions } from "@tanstack/react-query";
import * as accountService from "./account.service";
import type { QueryAccountDTO } from "./account.schema";

const FIVE_MIN = 5 * 60_000;

export const masterAccountQueries = {
    list: (params?: QueryAccountDTO) =>
        queryOptions({
            queryKey: ["master.account", params ?? {}],
            queryFn: () => accountService.list(params),
            staleTime: FIVE_MIN,
        }),
    pics: () =>
        queryOptions({
            queryKey: ["master.account", { status: "ACTIVE", exclude_role: "DEVELOPER", take: 500 }],
            queryFn: () =>
                accountService.list({ status: "ACTIVE", exclude_role: "DEVELOPER", take: 500 }),
            staleTime: FIVE_MIN,
        }),
};
