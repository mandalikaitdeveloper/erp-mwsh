import { queryOptions } from "@tanstack/react-query";
import * as unitService from "./unit.service";
import type { QueryUnitDTO } from "@erp/shared/master/unit/unit.schema";

export const inventoryUnitQueries = {
    list: (params: QueryUnitDTO) =>
        queryOptions({
            queryKey: ["inventory.unit", params],
            queryFn: () => unitService.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["inventory.unit", id],
            queryFn: () => unitService.detail(id),
        }),
};
