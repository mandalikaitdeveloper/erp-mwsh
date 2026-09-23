import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type {
    QueryPurchaseOrderDTO,
    QueryPurchaseOrderApprovalDTO,
    QueryPurchaseOrderSupplierOptionDTO,
} from "@erp/shared/purchase/po/po.schema";
import * as poService from "./po.service";

export const purchasePoKeys = {
    all: ["purchase-po"] as const,
    list: (query: QueryPurchaseOrderDTO) => [...purchasePoKeys.all, "list", query] as const,
    approvals: (query: QueryPurchaseOrderApprovalDTO) => [...purchasePoKeys.all, "approvals", query] as const,
    detail: (slug: string) => [...purchasePoKeys.all, "detail", slug] as const,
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
    approvals: (query: QueryPurchaseOrderApprovalDTO) =>
        queryOptions({
            queryKey: purchasePoKeys.approvals(query),
            queryFn: () => poService.listApprovals(query),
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
};
