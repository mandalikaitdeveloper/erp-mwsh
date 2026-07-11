import { queryOptions } from "@tanstack/react-query";
import * as adjustmentService from "./adjustment.service";
import type { QueryAdjustmentDTO } from "./adjustment.schema";

export const inventoryOutletAdjustmentQueries = {
    list: (params: QueryAdjustmentDTO) =>
        queryOptions({
            queryKey: ["inventory.transaction.adjustment.outlet", "list", params],
            queryFn: () => adjustmentService.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["inventory.transaction.adjustment.outlet", "detail", id],
            queryFn: () => adjustmentService.detail(id),
        }),
};
