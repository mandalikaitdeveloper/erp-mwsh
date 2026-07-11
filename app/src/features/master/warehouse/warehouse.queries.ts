import { queryOptions, keepPreviousData } from "@tanstack/react-query";
import { listWarehouse } from "./warehouse.service";
import type { QueryWarehouseDTO } from "./warehouse.schema";

export const warehouseMasterQueries = {
    list: (query: QueryWarehouseDTO) =>
        queryOptions({
            queryKey: ["master.warehouse", "list", query] as const,
            queryFn: () => listWarehouse(query),
            staleTime: 5 * 60 * 1000,
            placeholderData: keepPreviousData,
        }),
};
