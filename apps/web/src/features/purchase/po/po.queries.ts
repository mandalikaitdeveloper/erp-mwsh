import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type {
    QueryPurchaseOrderDTO,
    QueryPurchaseOrderLineDTO,
    QueryPurchaseOrderApprovalDTO,
} from "@erp/shared/purchase/po/po.schema";
import * as poService from "./po.service";

export const purchasePoKeys = {
    all: ["purchase-po"] as const,
    list: (query: QueryPurchaseOrderDTO) => [...purchasePoKeys.all, "list", query] as const,
    lines: (query: QueryPurchaseOrderLineDTO) => [...purchasePoKeys.all, "lines", query] as const,
    approvals: (query: QueryPurchaseOrderApprovalDTO) => [...purchasePoKeys.all, "approvals", query] as const,
    detail: (slug: string) => [...purchasePoKeys.all, "detail", slug] as const,
    // Prefix (slug only) for invalidation; the query itself is keyed per PO version.
    approvalPreview: (slug: string) => [...purchasePoKeys.all, "approval-preview", slug] as const,
    approvalPreviewAt: (slug: string, version: number) => [...purchasePoKeys.approvalPreview(slug), version] as const,
};

export const poQueries = {
    // The rate to lock can change any minute; always refetch when the approve dialog opens.
    approvalPreview: (slug: string, version: number) =>
        queryOptions({
            queryKey: purchasePoKeys.approvalPreviewAt(slug, version),
            queryFn: () => poService.getPurchaseOrderApprovalPreview(slug),
            staleTime: 0,
        }),
    list: (query: QueryPurchaseOrderDTO) =>
        queryOptions({
            queryKey: purchasePoKeys.list(query),
            queryFn: () => poService.list(query),
            placeholderData: keepPreviousData,
        }),
    lines: (query: QueryPurchaseOrderLineDTO) =>
        queryOptions({
            queryKey: purchasePoKeys.lines(query),
            queryFn: () => poService.listLines(query),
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
};
