import { queryOptions } from "@tanstack/react-query";
import * as adjustmentService from "./adjustment.service";
import type { QueryAdjustmentDTO } from "./adjustment.schema";

export const inventoryFgAdjustmentQueries = {
    list: (params: QueryAdjustmentDTO) =>
        queryOptions({
            queryKey: ["inventory.transaction.adjustment.fg", "list", params],
            queryFn: () => adjustmentService.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["inventory.transaction.adjustment.fg", "detail", id],
            queryFn: () => adjustmentService.detail(id),
        }),
};
