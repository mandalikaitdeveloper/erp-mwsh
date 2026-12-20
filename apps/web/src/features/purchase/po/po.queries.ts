import { nextListPage } from "@erp/shared/lib/boundary";
import { infiniteQueryOptions, keepPreviousData, queryOptions } from "@tanstack/react-query";
import type {
    QueryPurchaseOrderDTO,
    QueryPurchaseOrderLineDTO,
    QueryPurchaseOrderApprovalDTO,
} from "@erp/shared/purchase/po/po.schema";
import type { QueryPurchaseOrderItemOptionsDTO } from "@erp/shared/purchase/po/item-options.schema";
import * as poService from "./po.service";

/** Rows per fetched page of the lines feed; the "Termasuk Prodev" lookup asks once per page of this size. */
export const PO_LINES_PAGE_SIZE = 25;

export const purchasePoKeys = {
    all: ["purchase-po"] as const,
    prodevSources: (slugs: readonly string[]) => [...purchasePoKeys.all, "prodev-sources", slugs] as const,
    itemOptions: (query: QueryPurchaseOrderItemOptionsDTO) => [...purchasePoKeys.all, "item-options", query] as const,
    list: (query: QueryPurchaseOrderDTO) => [...purchasePoKeys.all, "list", query] as const,
    feed: (query: Omit<QueryPurchaseOrderDTO, "page" | "take"> = {}) => [...purchasePoKeys.all, "feed", query] as const,
    lines: (query: QueryPurchaseOrderLineDTO) => [...purchasePoKeys.all, "lines", query] as const,
    linesFeed: (query: Omit<QueryPurchaseOrderLineDTO, "page" | "take">) => [...purchasePoKeys.all, "lines-feed", query] as const,
    approvals: (query: QueryPurchaseOrderApprovalDTO) => [...purchasePoKeys.all, "approvals", query] as const,
    detail: (slug: string) => [...purchasePoKeys.all, "detail", slug] as const,
    rejectPhoto: (slug: string, photoSlug: string) => [...purchasePoKeys.detail(slug), "reject-photo", photoSlug] as const,
    settings: () => [...purchasePoKeys.all, "settings"] as const,
    approvalPolicy: () => [...purchasePoKeys.all, "approval-policy"] as const,
    // Prefix (slug only) for invalidation; the query itself is keyed per PO version.
    approvalPreview: (slug: string) => [...purchasePoKeys.all, "approval-preview", slug] as const,
    approvalPreviewAt: (slug: string, version: number) => [...purchasePoKeys.approvalPreview(slug), version] as const,
};

export const poQueries = {
    // The link ends after a few minutes, so each open reads a new one and the cache keeps none.
    rejectPhoto: (slug: string, photoSlug: string) =>
        queryOptions({
            queryKey: purchasePoKeys.rejectPhoto(slug, photoSlug),
            queryFn: () => poService.rejectFollowupPhotoLink(slug, photoSlug),
            staleTime: 0,
            gcTime: 0,
        }),
    prodevSources: (slugs: readonly string[]) =>
        queryOptions({
            queryKey: purchasePoKeys.prodevSources(slugs),
            queryFn: () => poService.prodevSources(slugs),
            staleTime: 30_000,
        }),
    // The units and the master price of one supplier change rarely; the editor keeps the options while it is open.
    itemOptions: (query: QueryPurchaseOrderItemOptionsDTO) =>
        queryOptions({
            queryKey: purchasePoKeys.itemOptions(query),
            queryFn: () => poService.itemOptions(query),
            staleTime: 30_000,
        }),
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
    feed: (query: Omit<QueryPurchaseOrderDTO, "page" | "take"> = {}) =>
        infiniteQueryOptions({
            queryKey: purchasePoKeys.feed(query),
            initialPageParam: 1,
            queryFn: ({ pageParam }) => poService.list({ ...query, page: pageParam as number, take: 25 }),
            getNextPageParam: (lastPage) => nextListPage(lastPage),
            staleTime: 30_000,
        }),
    lines: (query: QueryPurchaseOrderLineDTO) =>
        queryOptions({
            queryKey: purchasePoKeys.lines(query),
            queryFn: () => poService.listLines(query),
            placeholderData: keepPreviousData,
        }),
    linesFeed: (query: Omit<QueryPurchaseOrderLineDTO, "page" | "take">) =>
        infiniteQueryOptions({
            queryKey: purchasePoKeys.linesFeed(query),
            initialPageParam: 1,
            queryFn: ({ pageParam }) => poService.listLines({ ...query, page: pageParam as number, take: PO_LINES_PAGE_SIZE }),
            getNextPageParam: (lastPage) => nextListPage(lastPage),
            staleTime: 30_000,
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
    // The effective mode can change at runtime (Pengaturan System), so navigation rechecks it every minute.
    settings: () =>
        queryOptions({
            queryKey: purchasePoKeys.settings(),
            queryFn: () => poService.getPurchaseSettings(),
            staleTime: 60_000,
        }),
    // The revision gates submit and settings writes: always read it fresh, never from a stale cache.
    approvalPolicy: () =>
        queryOptions({
            queryKey: purchasePoKeys.approvalPolicy(),
            queryFn: () => poService.getApprovalPolicy(),
            staleTime: 0,
        }),
};
