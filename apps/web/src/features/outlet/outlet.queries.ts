import { queryOptions } from "@tanstack/react-query";
import * as outletService from "./outlet.service";
import type { QueryOutletDTO } from "@erp/shared/outlet/outlet.schema";

export const outletQueries = {
    list: (params: QueryOutletDTO) =>
        queryOptions({
            queryKey: ["outlets", params],
            queryFn: () => outletService.list(params),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: ["outlets", slug],
            queryFn: () => outletService.detail(slug),
        }),
};
