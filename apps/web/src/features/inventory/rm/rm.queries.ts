import { queryOptions } from "@tanstack/react-query";
import * as rmService from "./rm.service";
import type { QueryRMDTO } from "./rm.schema";

export const inventoryRmQueries = {
    list: (params: QueryRMDTO) =>
        queryOptions({
            queryKey: ["inventory.rm", params],
            queryFn: () => rmService.list(params),
        }),
    // FG paired RM link P3: the RM whose barcode is exactly the FG code, live or in Trash (at most one).
    pairProposal: (barcode: string) =>
        queryOptions({
            queryKey: ["inventory.rm", "pair-proposal", barcode],
            queryFn: () => rmService.list({ barcode, take: 1, page: 1 }),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: ["inventory.rm", "detail", slug],
            queryFn: () => rmService.detail(slug),
        }),
};
