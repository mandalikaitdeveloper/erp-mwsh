import { queryOptions } from "@tanstack/react-query";
import * as myTasksService from "./my-tasks.service";

// Own root key (N10): the transfer and opname mutations invalidate it with `type: "all"`.
export const warehouseMyTasksKeys = {
    all: ["warehouse.my-tasks"] as const,
};

export const myTasksQueries = {
    // The pathname in the key makes each page change a new query, so the count refetches (A3, N10).
    count: (pathname: string) =>
        queryOptions({
            queryKey: [...warehouseMyTasksKeys.all, "count", pathname],
            queryFn: () => myTasksService.count(),
        }),
};
