import { queryOptions } from "@tanstack/react-query";
import * as myTasksService from "./my-tasks.service";

// Own root key (N10): the transfer and opname mutations invalidate it with `type: "all"`.
export const warehouseMyTasksKeys = {
    all: ["warehouse.my-tasks"] as const,
};

export const myTasksQueries = {
    count: () =>
        queryOptions({
            queryKey: [...warehouseMyTasksKeys.all, "count"],
            queryFn: () => myTasksService.count(),
        }),
};
