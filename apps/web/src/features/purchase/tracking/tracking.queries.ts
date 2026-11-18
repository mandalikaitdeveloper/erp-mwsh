import { queryOptions, skipToken } from "@tanstack/react-query";
import type {
    QueryPurchaseTrackingChangeDTO,
    QueryPurchaseTrackingDTO,
    QueryPurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import * as trackingService from "./tracking.service";

/**
 * Every key carries the authorization scope of the identity that asked (`tracking-scope.ts`), so a row cached for one
 * account, act-as session or set of grants is never read for another. There is no placeholder data: a page, tab,
 * filter or PO change shows its own loading state and never the rows of the previous request.
 */
export const purchaseTrackingKeys = {
    all: ["purchase-tracking"] as const,
    list: (scope: string, query: QueryPurchaseTrackingDTO) => [...purchaseTrackingKeys.all, scope, "list", query] as const,
    detail: (scope: string, poSlug: string) => [...purchaseTrackingKeys.all, scope, "detail", poSlug] as const,
    shipments: (scope: string, poSlug: string, query: QueryPurchaseTrackingShipmentDTO) =>
        [...purchaseTrackingKeys.all, scope, "shipments", poSlug, query] as const,
    shipment: (scope: string, poSlug: string, shipmentSlug: string | undefined) =>
        [...purchaseTrackingKeys.all, scope, "shipment", poSlug, shipmentSlug ?? ""] as const,
    changes: (scope: string, poSlug: string, query: QueryPurchaseTrackingChangeDTO) =>
        [...purchaseTrackingKeys.all, scope, "changes", poSlug, query] as const,
};

/**
 * A PO list and detail show status, payment and receipt facts that other modules change (a receipt or its reversal, a
 * payment). A short stale time makes the next visit refetch them (AC9, AC39) without a double request while the route
 * loader and the component mount together.
 */
export const TRACKING_PO_STALE_MS = 5_000;

/**
 * Spread into a route loader query. Entering a tracking route always revalidates what it shows, also inside the stale
 * window, so a receipt reversal or a payment done elsewhere a moment ago is visible at once. The mounted component
 * keeps the short stale time, so the loader and the component do not fetch twice for one entry.
 */
export const TRACKING_REVALIDATE = { staleTime: 0 } as const;

export const trackingQueries = {
    list: (scope: string, query: QueryPurchaseTrackingDTO) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.list(scope, query),
            queryFn: scope === "" ? skipToken : () => trackingService.list(query),
            staleTime: TRACKING_PO_STALE_MS,
        }),
    detail: (scope: string, poSlug: string) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.detail(scope, poSlug),
            queryFn: scope === "" ? skipToken : () => trackingService.detail(poSlug),
            staleTime: TRACKING_PO_STALE_MS,
        }),
    shipments: (scope: string, poSlug: string, query: QueryPurchaseTrackingShipmentDTO) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.shipments(scope, poSlug, query),
            queryFn: scope === "" ? skipToken : () => trackingService.shipments(poSlug, query),
        }),
    /** Without a shipment slug (new shipment mode) the query stays idle. */
    shipment: (scope: string, poSlug: string, shipmentSlug: string | undefined) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.shipment(scope, poSlug, shipmentSlug),
            queryFn: scope === "" || shipmentSlug === undefined ? skipToken : () => trackingService.shipment(poSlug, shipmentSlug),
        }),
    changes: (scope: string, poSlug: string, query: QueryPurchaseTrackingChangeDTO) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.changes(scope, poSlug, query),
            queryFn: scope === "" ? skipToken : () => trackingService.changes(poSlug, query),
        }),
};
