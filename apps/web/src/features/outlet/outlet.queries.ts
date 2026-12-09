import { queryOptions } from "@tanstack/react-query";
import * as outletService from "./outlet.service";
import type { QueryOutletDTO } from "@erp/shared/outlet/outlet.schema";

export const OUTLET_KEY = "outlets";

export const outletQueries = {
    list: (params: QueryOutletDTO) =>
        queryOptions({
            queryKey: [OUTLET_KEY, params],
            queryFn: () => outletService.list(params),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: [OUTLET_KEY, slug],
            queryFn: () => outletService.detail(slug),
        }),
};
