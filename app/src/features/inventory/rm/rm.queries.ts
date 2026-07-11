import { queryOptions } from "@tanstack/react-query";
import * as rmService from "./rm.service";
import type { QueryRMDTO } from "./rm.schema";

export const inventoryRmQueries = {
    list: (params: QueryRMDTO) =>
        queryOptions({
            queryKey: ["inventory.rm", params],
            queryFn: () => rmService.list(params),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: ["inventory.rm", "detail", slug],
            queryFn: () => rmService.detail(slug),
        }),
};
