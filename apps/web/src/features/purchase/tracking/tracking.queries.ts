import { hashKey, queryOptions, skipToken, type QueryClient, type QueryFunctionContext } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import { isTerminalTrackingError } from "./tracking-errors";
import type {
    QueryPurchaseTrackingChangeDTO,
    QueryPurchaseTrackingDTO,
    QueryPurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import * as trackingService from "./tracking.service";
import type { ReadGuard } from "./tracking.service";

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

type Subject = { kind: "list" } | { kind: "po"; poSlug: string };
const subjectName = (subject: Subject): string => (subject.kind === "list" ? "list" : `po:${subject.poSlug}`);

/**
 * Access state of a subject (the list, or one PO) in one scope.
 * - `denied`: a terminal read error (401, 403, 404) of the subject ended access. Everything cached for it is hidden.
 * - `suspect`: a read said something ambiguous about the PO (a shipment 404 can mean "no such shipment" or "the PO left
 *   my scope"). Cached PO data is withheld until a fresh PO detail read confirms access.
 * - `epoch`: counts every piece of evidence against access. A read remembers the epoch it started in, and its answer is
 *   dropped when more evidence arrived since, so a read that was already running or queued when access ended can never
 *   bring the data back.
 */
type AccessState = { denied: boolean; suspect: boolean; epoch: number };

export const trackingDeniedKey = (scope: string, subject: Subject) => [...purchaseTrackingKeys.all, scope, "denied", subjectName(subject)] as const;

export const trackingListSubject: Subject = { kind: "list" };
export const trackingPoSubject = (poSlug: string): Subject => ({ kind: "po", poSlug });

export const TRACKING_RESPONSE_DISCARDED_MESSAGE = "Respons diabaikan karena akses berubah. Coba lagi.";

const PO_KINDS: readonly unknown[] = ["detail", "shipments", "shipment", "changes"];

const accessOf = (client: QueryClient, scope: string, subject: Subject): AccessState =>
    client.getQueryData<AccessState>(trackingDeniedKey(scope, subject)) ?? { denied: false, suspect: false, epoch: 0 };

/**
 * A terminal read error (401, 403, 404) ends access to its subject. The denial is recorded, every other cached read of
 * the same PO is reset (it drops its data and its in-flight request), and the epoch moves on. Display resumes only after
 * a read that started after the last evidence succeeds. Every terminal error moves the epoch, also when the subject is
 * already denied, so a read that started after the first denial but before this error cannot restore the data either.
 * Several reads of one PO fail together; only the first one resets.
 */
function markDenied(context: QueryFunctionContext, scope: string, subject: Subject): void {
    const client = context.client;
    const state = accessOf(client, scope, subject);
    writeAccess(client, scope, subject, { denied: true, suspect: false, epoch: state.epoch + 1 });
    if (state.denied || subject.kind !== "po") return;
    const own = hashKey(context.queryKey);
    void client.resetQueries({
        predicate: (query) =>
            query.queryKey[0] === purchaseTrackingKeys.all[0] &&
            query.queryKey[1] === scope &&
            PO_KINDS.includes(query.queryKey[2]) &&
            query.queryKey[3] === subject.poSlug &&
            hashKey(query.queryKey) !== own,
    });
    // The worklist pages may still list this PO: they leave the cache too, and a list read that was running is dropped.
    reachLists(client, scope, "reset");
}

/**
 * The access marker lives as long as its scope. It has no observer in a loader and none after the screen unmounts, so
 * Query's own garbage collection must not remove it while data of the PO is still cached; the scope cleanup
 * (`useTrackingScopeCleanup`) removes the markers of every other scope.
 */
function writeAccess(client: QueryClient, scope: string, subject: Subject, state: AccessState): void {
    const key = trackingDeniedKey(scope, subject);
    client.setQueryDefaults(key, { gcTime: Infinity });
    client.setQueryData<AccessState>(key, state);
}

/**
 * A decision about one PO also reaches the worklist: the pages cached in this scope may show the PO. The list epoch moves,
 * so a list read that started before the decision is dropped instead of repopulating the pages. A denial resets the pages;
 * a suspicion only revalidates them.
 */
function reachLists(client: QueryClient, scope: string, how: "reset" | "invalidate"): void {
    const lists = accessOf(client, scope, trackingListSubject);
    writeAccess(client, scope, trackingListSubject, { ...lists, epoch: lists.epoch + 1 });
    const filters = { queryKey: [...purchaseTrackingKeys.all, scope, "list"] as const };
    if (how === "reset") void client.resetQueries(filters);
    else void client.invalidateQueries({ ...filters, refetchType: "active" });
}

/**
 * An ambiguous answer (a shipment 404): the PO may be denied or only the shipment missing. Cached PO data is withheld and
 * the PO detail is revalidated at once; the fresh PO read decides (success clears the suspicion, a 404 denies).
 */
function markSuspect(context: QueryFunctionContext, scope: string, subject: Subject): void {
    if (subject.kind !== "po") return;
    const client = context.client;
    const state = accessOf(client, scope, subject);
    writeAccess(client, scope, subject, { ...state, suspect: !state.denied, epoch: state.epoch + 1 });
    void client.invalidateQueries({ queryKey: purchaseTrackingKeys.detail(scope, subject.poSlug), refetchType: "active" });
    reachLists(client, scope, "invalidate");
}

/** A read that started after the last evidence succeeded. Any PO read ends a denial; only the PO detail ends a suspicion. */
function markAuthorized(context: QueryFunctionContext, scope: string, subject: Subject, confirmsPo: boolean): void {
    const state = accessOf(context.client, scope, subject);
    const next = { ...state, denied: false, suspect: confirmsPo ? false : state.suspect };
    if (next.denied !== state.denied || next.suspect !== state.suspect) writeAccess(context.client, scope, subject, next);
}

/**
 * Runs a request only while the effective identity still equals the scope of its key. A session can change (act-as
 * starts or ends, an account signs in) before an observer of the old key refetches, and `apiFetch` sends the
 * credentials of the new session. Checking before the dispatch stops that request, and checking again before the
 * result is accepted stops an answer that was computed for another identity. The error is a 401, so Query does not
 * retry it. The request also carries the same check as `isCurrent`, so a 401 of an old identity cannot refresh, replay
 * or end the session of the new one. The access state of the subject is recorded here (`markDenied`), and an answer that
 * began before the latest evidence against access is dropped. `ambiguous` marks the terminal errors that only make the PO
 * suspect (a shipment 404); `confirmsPo` marks the read whose success is a fresh authorization of the PO (its detail).
 */
type ReadAccess = { ambiguous?: (error: unknown) => boolean; confirmsPo?: boolean };

function inScope<T>(
    scope: string,
    current: CurrentTrackingScope | undefined,
    subject: Subject,
    run: (guard: [] | [ReadGuard]) => Promise<T>,
    access: ReadAccess = {},
): (context: QueryFunctionContext) => Promise<T> {
    const assertScope = () => {
        if (current !== undefined && current() !== scope) throw new ApiClientError(401, TRACKING_SCOPE_CHANGED_MESSAGE);
    };
    const guard: [] | [ReadGuard] = current === undefined ? [] : [() => current() === scope];
    return async (context) => {
        assertScope();
        const startedIn = accessOf(context.client, scope, subject).epoch;
        let result: T;
        try {
            result = await run(guard);
        } catch (error) {
            // An error of a request whose identity is gone says nothing about the access of the current one.
            if (isTerminalTrackingError(error) && (current === undefined || current() === scope)) {
                if (access.ambiguous?.(error)) markSuspect(context, scope, subject);
                else markDenied(context, scope, subject);
            }
            throw error;
        }
        assertScope();
        if (accessOf(context.client, scope, subject).epoch !== startedIn) throw new ApiClientError(503, TRACKING_RESPONSE_DISCARDED_MESSAGE);
        markAuthorized(context, scope, subject, access.confirmsPo === true || subject.kind === "list");
        return result;
    };
}

/** A shipment 404 is ambiguous (no such shipment, or the PO left the scope); 401 and 403 still deny the PO. */
const shipmentAccess: ReadAccess = { ambiguous: (error) => error instanceof ApiClientError && error.status === 404 };

export const trackingQueries = {
    list: (scope: string, query: QueryPurchaseTrackingDTO, current?: CurrentTrackingScope) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.list(scope, query),
            queryFn: scope === "" ? skipToken : inScope(scope, current, trackingListSubject, (guard) => trackingService.list(query, ...guard)),
            staleTime: TRACKING_PO_STALE_MS,
        }),
    detail: (scope: string, poSlug: string, current?: CurrentTrackingScope) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.detail(scope, poSlug),
            queryFn: scope === "" ? skipToken : inScope(scope, current, trackingPoSubject(poSlug), (guard) => trackingService.detail(poSlug, ...guard), { confirmsPo: true }),
            staleTime: TRACKING_PO_STALE_MS,
        }),
    shipments: (scope: string, poSlug: string, query: QueryPurchaseTrackingShipmentDTO, current?: CurrentTrackingScope) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.shipments(scope, poSlug, query),
            queryFn: scope === "" ? skipToken : inScope(scope, current, trackingPoSubject(poSlug), (guard) => trackingService.shipments(poSlug, query, ...guard)),
        }),
    /** Without a shipment slug (new shipment mode) the query stays idle. */
    shipment: (scope: string, poSlug: string, shipmentSlug: string | undefined, current?: CurrentTrackingScope) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.shipment(scope, poSlug, shipmentSlug),
            queryFn:
                scope === "" || shipmentSlug === undefined
                    ? skipToken
                    : inScope(scope, current, trackingPoSubject(poSlug), (guard) => trackingService.shipment(poSlug, shipmentSlug, ...guard), shipmentAccess),
        }),
    changes: (scope: string, poSlug: string, query: QueryPurchaseTrackingChangeDTO, current?: CurrentTrackingScope) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.changes(scope, poSlug, query),
            queryFn: scope === "" ? skipToken : inScope(scope, current, trackingPoSubject(poSlug), (guard) => trackingService.changes(poSlug, query, ...guard)),
        }),
};

/** True while access to the subject is denied in this scope. A cached read of a denied subject must not be shown. */
export const isTrackingDenied = (queryClient: QueryClient, scope: string, subject: Subject): boolean =>
    accessOf(queryClient, scope, subject).denied;

/** True while cached data of the subject must not be shown: access is denied, or only a fresh PO read can confirm it. */
export const isTrackingWithheld = (queryClient: QueryClient, scope: string, subject: Subject): boolean => {
    const state = accessOf(queryClient, scope, subject);
    return state.denied || state.suspect;
};

/**
 * Loads what a route shows and returns nothing, so the router keeps no copy of a PO or shipment in its own loader
 * data (the Query cache is the only holder, and the scope cleanup empties it). A temporary failure while complete
 * data of the active scope is cached does not fail the route: the page stays, with its draft, and the component shows
 * its own retry. A missing cache, a 401, 403 or 404, or an earlier denial of the subject reaches the route error
 * boundary: a temporary failure after a denial never makes the cached data displayable again.
 */
export async function loadTrackingRoute(
    queryClient: QueryClient,
    queryKey: readonly unknown[],
    run: () => Promise<unknown>,
    denied: () => boolean = () => false,
): Promise<void> {
    try {
        await run();
    } catch (error) {
        if (isTerminalTrackingError(error) || denied() || queryClient.getQueryData(queryKey) === undefined) throw error;
    }
}
