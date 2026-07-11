import { queryOptions } from "@tanstack/react-query";
import * as fgService from "./fg.service";
import type { QueryFGDTO } from "./fg.schema";

export const inventoryFgQueries = {
    list: (params: QueryFGDTO) =>
        queryOptions({
            queryKey: ["inventory.fg", params],
            queryFn: () => fgService.list(params),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: ["inventory.fg", slug],
            queryFn: () => fgService.detail(slug),
        }),
};
