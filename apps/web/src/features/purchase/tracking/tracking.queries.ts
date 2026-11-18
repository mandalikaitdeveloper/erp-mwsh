import { queryOptions, skipToken, type QueryClient } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import { isTerminalTrackingError } from "./tracking-errors";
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

/** The effective scope at this moment. Hooks and loaders pass a reader of the store they run on. */
export type CurrentTrackingScope = () => string;

export const TRACKING_SCOPE_CHANGED_MESSAGE = "Identitas sesi berubah. Muat ulang halaman.";

/**
 * Runs a request only while the effective identity still equals the scope of its key. A session can change (act-as
 * starts or ends, an account signs in) before an observer of the old key refetches, and `apiFetch` sends the
 * credentials of the new session. Checking before the dispatch stops that request, and checking again before the
 * result is accepted stops an answer that was computed for another identity. The error is a 401, so Query does not
 * retry it.
 */
function inScope<T>(scope: string, current: CurrentTrackingScope | undefined, run: () => Promise<T>): () => Promise<T> {
    return async () => {
        const assertScope = () => {
            if (current !== undefined && current() !== scope) throw new ApiClientError(401, TRACKING_SCOPE_CHANGED_MESSAGE);
        };
        assertScope();
        const result = await run();
        assertScope();
        return result;
    };
}

export const trackingQueries = {
    list: (scope: string, query: QueryPurchaseTrackingDTO, current?: CurrentTrackingScope) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.list(scope, query),
            queryFn: scope === "" ? skipToken : inScope(scope, current, () => trackingService.list(query)),
            staleTime: TRACKING_PO_STALE_MS,
        }),
    detail: (scope: string, poSlug: string, current?: CurrentTrackingScope) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.detail(scope, poSlug),
            queryFn: scope === "" ? skipToken : inScope(scope, current, () => trackingService.detail(poSlug)),
            staleTime: TRACKING_PO_STALE_MS,
        }),
    shipments: (scope: string, poSlug: string, query: QueryPurchaseTrackingShipmentDTO, current?: CurrentTrackingScope) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.shipments(scope, poSlug, query),
            queryFn: scope === "" ? skipToken : inScope(scope, current, () => trackingService.shipments(poSlug, query)),
        }),
    /** Without a shipment slug (new shipment mode) the query stays idle. */
    shipment: (scope: string, poSlug: string, shipmentSlug: string | undefined, current?: CurrentTrackingScope) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.shipment(scope, poSlug, shipmentSlug),
            queryFn: scope === "" || shipmentSlug === undefined ? skipToken : inScope(scope, current, () => trackingService.shipment(poSlug, shipmentSlug)),
        }),
    changes: (scope: string, poSlug: string, query: QueryPurchaseTrackingChangeDTO, current?: CurrentTrackingScope) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.changes(scope, poSlug, query),
            queryFn: scope === "" ? skipToken : inScope(scope, current, () => trackingService.changes(poSlug, query)),
        }),
};

/**
 * Loads what a route shows and returns nothing, so the router keeps no copy of a PO or shipment in its own loader
 * data (the Query cache is the only holder, and the scope cleanup empties it). A temporary failure while complete
 * data of the active scope is cached does not fail the route: the page stays, with its draft, and the component shows
 * its own retry. A missing cache, a 401, 403 or 404 reaches the route error boundary.
 */
export async function loadTrackingRoute(queryClient: QueryClient, queryKey: readonly unknown[], run: () => Promise<unknown>): Promise<void> {
    try {
        await run();
    } catch (error) {
        if (isTerminalTrackingError(error) || queryClient.getQueryData(queryKey) === undefined) throw error;
    }
}
