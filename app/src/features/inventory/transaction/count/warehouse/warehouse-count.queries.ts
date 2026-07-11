import { queryOptions } from "@tanstack/react-query";
import * as countService from "./warehouse-count.service";
import type { QueryWarehouseCountDTO, WarehouseCountEntityTypeDTO } from "./warehouse-count.schema";

// Query key is scoped by entity_type so the FG and RM views keep independent caches.
export const warehouseCountQueries = {
    list: (entityType: WarehouseCountEntityTypeDTO, params: QueryWarehouseCountDTO) =>
        queryOptions({
            queryKey: ["inventory.transaction.count.warehouse", entityType, "list", params],
            queryFn: () => countService.list({ ...params, entity_type: entityType }),
        }),
    detail: (entityType: WarehouseCountEntityTypeDTO, id: number) =>
        queryOptions({
            queryKey: ["inventory.transaction.count.warehouse", entityType, "detail", id],
            queryFn: () => countService.detail(id),
        }),
};
