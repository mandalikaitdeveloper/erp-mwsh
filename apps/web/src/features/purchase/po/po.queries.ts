import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type {
    QueryPurchaseOrderDTO,
    QueryPurchaseOrderSupplierOptionDTO,
    ResponsePurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";
import type { ResponsePurchaseOrderOpenByRmDTO } from "@erp/shared/purchase/po/open-by-rm.schema";
import type {
    QueryPurchaseOrderOpenLinesDTO,
    ResponsePurchaseOrderOpenLineDTO,
} from "@erp/shared/purchase/po/open-lines.schema";
import * as poService from "./po.service";
import type { PaginatedResponse } from "@erp/shared";

export const purchasePoKeys = {
    all: ["purchase-po"] as const,
    list: (query: QueryPurchaseOrderDTO) => [...purchasePoKeys.all, "list", query] as const,
    detail: (slug: string) => [...purchasePoKeys.all, "detail", slug] as const,
    openByRm: (rmSlug: string) => [...purchasePoKeys.all, "open-by-rm", rmSlug] as const,
    openLines: (query: QueryPurchaseOrderOpenLinesDTO) =>
        [...purchasePoKeys.all, "open-lines", query] as const,
    supplierOptions: (query: QueryPurchaseOrderSupplierOptionDTO) =>
        [...purchasePoKeys.all, "supplier-options", query] as const,
};

export const poQueries = {
    list: (query: QueryPurchaseOrderDTO) =>
        queryOptions({
            queryKey: purchasePoKeys.list(query),
            queryFn: () => poService.list(query),
            placeholderData: keepPreviousData,
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: purchasePoKeys.detail(slug),
            queryFn: () => poService.detail(slug),
        }),
    supplierOptions: (query: QueryPurchaseOrderSupplierOptionDTO) =>
        queryOptions({
            queryKey: purchasePoKeys.supplierOptions(query),
            queryFn: () => poService.listSupplierOptions(query),
        }),
    openByRm: (rmSlug: string) =>
        queryOptions({
            queryKey: purchasePoKeys.openByRm(rmSlug),
            queryFn: () => poService.openByRm(rmSlug),
        }),
    openLines: (query: QueryPurchaseOrderOpenLinesDTO) =>
        queryOptions({
            queryKey: purchasePoKeys.openLines(query),
            queryFn: () => poService.listOpenLines(query),
            placeholderData: keepPreviousData,
        }),
};

export type PurchasePoListData = PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderDTO>;
export type PurchasePoDetailData = ResponsePurchaseOrderDTO;
export type PurchasePoOpenByRmData = ResponsePurchaseOrderOpenByRmDTO;
export type PurchasePoOpenLinesData = PaginatedResponse<
    ResponsePurchaseOrderOpenLineDTO,
    QueryPurchaseOrderOpenLinesDTO
>;
