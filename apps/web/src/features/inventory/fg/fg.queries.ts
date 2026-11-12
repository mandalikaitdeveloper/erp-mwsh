import { queryOptions } from "@tanstack/react-query";
import * as fgService from "./fg.service";
import type { QueryFGDTO } from "./fg.schema";

export const INVENTORY_FG_KEY = "inventory.fg";

export const inventoryFgQueries = {
    list: (params: QueryFGDTO) =>
        queryOptions({
            queryKey: [INVENTORY_FG_KEY, params],
            queryFn: () => fgService.list(params),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: [INVENTORY_FG_KEY, slug],
            queryFn: () => fgService.detail(slug),
        }),
};
