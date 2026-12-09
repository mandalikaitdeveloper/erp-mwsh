import { queryOptions } from "@tanstack/react-query";
import * as rmService from "./rm.service";
import type { QueryRMDTO } from "./rm.schema";

// Root key of every inventory RM query. A cache helper addresses it by this constant (FA06).
export const INVENTORY_RM_KEY = "inventory.rm";

export const inventoryRmQueries = {
    list: (params: QueryRMDTO) =>
        queryOptions({
            queryKey: [INVENTORY_RM_KEY, params],
            queryFn: () => rmService.list(params),
        }),
    // FG paired RM link P3: the RM whose barcode is exactly the FG code, live or in Trash (at most one).
    pairProposal: (barcode: string) =>
        queryOptions({
            queryKey: [INVENTORY_RM_KEY, "pair-proposal", barcode],
            queryFn: () => rmService.list({ barcode, take: 1, page: 1 }),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: [INVENTORY_RM_KEY, "detail", slug],
            queryFn: () => rmService.detail(slug),
        }),
};
