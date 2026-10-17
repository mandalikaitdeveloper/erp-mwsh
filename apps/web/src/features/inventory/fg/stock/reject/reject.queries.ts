import { queryOptions } from "@tanstack/react-query";
import type { QueryRejectFGDTO } from "@erp/shared/inventory/fg/stock/reject/reject.schema";
import * as rejectService from "./reject.service";

export const rejectQueries = {
    list: (params: QueryRejectFGDTO) =>
        queryOptions({
            queryKey: ["inventory.fg.stock.reject", params],
            queryFn: () => rejectService.list(params),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: ["inventory.fg.stock.reject", slug],
            queryFn: () => rejectService.detail(slug),
        }),
};
