import { queryOptions } from "@tanstack/react-query";
import type {
    QueryPurchaseOrderDTO,
    ResponsePurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";
import type { ResponsePurchaseOrderOpenByRmDTO } from "@erp/shared/purchase/po/open-by-rm.schema";
import * as poService from "./po.service";
import type { PaginatedResponse } from "@erp/shared";
import type { ResponsePurchaseOrderListRowDTO } from "./po.service";

export const purchasePoKeys = {
    all: ["purchase-po"] as const,
    list: (query: QueryPurchaseOrderDTO) => [...purchasePoKeys.all, "list", query] as const,
    detail: (slug: string) => [...purchasePoKeys.all, "detail", slug] as const,
    openByRm: (rmSlug: string) => [...purchasePoKeys.all, "open-by-rm", rmSlug] as const,
};

export const poQueries = {
    list: (query: QueryPurchaseOrderDTO) =>
        queryOptions({
            queryKey: purchasePoKeys.list(query),
            queryFn: () => poService.list(query),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: purchasePoKeys.detail(slug),
            queryFn: () => poService.detail(slug),
        }),
    openByRm: (rmSlug: string) =>
        queryOptions({
            queryKey: purchasePoKeys.openByRm(rmSlug),
            queryFn: () => poService.openByRm(rmSlug),
        }),
};

export type PurchasePoListData = PaginatedResponse<ResponsePurchaseOrderListRowDTO, QueryPurchaseOrderDTO>;
export type PurchasePoDetailData = ResponsePurchaseOrderDTO;
export type PurchasePoOpenByRmData = ResponsePurchaseOrderOpenByRmDTO;