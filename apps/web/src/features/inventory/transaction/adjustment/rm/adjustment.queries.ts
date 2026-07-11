import { queryOptions } from "@tanstack/react-query";
import * as adjustmentService from "./adjustment.service";
import type { QueryAdjustmentDTO } from "./adjustment.schema";

export const inventoryRmAdjustmentQueries = {
    list: (params: QueryAdjustmentDTO) =>
        queryOptions({
            queryKey: ["inventory.transaction.adjustment.rm", "list", params],
            queryFn: () => adjustmentService.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["inventory.transaction.adjustment.rm", "detail", id],
            queryFn: () => adjustmentService.detail(id),
        }),
};
