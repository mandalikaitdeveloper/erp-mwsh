import { hashKey, infiniteQueryOptions, queryOptions, skipToken, type QueryClient, type QueryKey, type Query, type QueryFunctionContext } from "@tanstack/react-query";
import { nextListPage } from "@erp/shared/lib/boundary";
import { ApiClientError } from "@/lib/api";
import { isTerminalTrackingError } from "./tracking-errors";
import type {
    QueryPurchaseTrackingChangeDTO,
    QueryPurchaseTrackingDeliveryDTO,
    QueryPurchaseTrackingDTO,
    QueryPurchaseTrackingProductionItemDTO,
    QueryPurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import * as trackingService from "./tracking.service";
import type { ReadGuard } from "./tracking.service";

/** Rows per page of the three infinite lists (termin-tracking ui.md → List loading mode, AC34). */
export const TRACKING_FEED_PAGE_SIZE = 50;

/** The filters of an infinite list. The page is the page param of the feed. */
export type TrackingProductionFeedQuery = Omit<QueryPurchaseTrackingProductionItemDTO, "page" | "take">;
export type TrackingDeliveryFeedQuery = Omit<QueryPurchaseTrackingDeliveryDTO, "page" | "take">;
export type TrackingHistoryFeedQuery = Omit<QueryPurchaseTrackingDTO, "page" | "take">;
/** The tab `PO Terbuka` is the tab `active` of the PO list, with the card filter (PU4 BR4). */
export type TrackingOpenFeedQuery = Omit<QueryPurchaseTrackingDTO, "page" | "take">;

/** Entries per page of `Riwayat ETA` on the detail (PU4 ui.md → List loading mode). */
export const TRACKING_ETA_HISTORY_PAGE_SIZE = 50;

/**
 * Every key carries the authorization scope of the identity that asked (`tracking-scope.ts`), so a row cached for one
 * account, act-as session or set of grants is never read for another. There is no placeholder data: a page, tab,
 * filter or PO change shows its own loading state and never the rows of the previous request.
 */
export const purchaseTrackingKeys = {
    all: ["purchase-tracking"] as const,
    // The three S3 feeds are infinite: the page is a page param, never part of the key.
    productionFeed: (scope: string, query: TrackingProductionFeedQuery) => [...purchaseTrackingKeys.all, scope, "production-items", query] as const,
    deliveryFeed: (scope: string, query: TrackingDeliveryFeedQuery) => [...purchaseTrackingKeys.all, scope, "deliveries", query] as const,
    historyFeed: (scope: string, query: TrackingHistoryFeedQuery) => [...purchaseTrackingKeys.all, scope, "history-feed", query] as const,
    openFeed: (scope: string, query: TrackingOpenFeedQuery) => [...purchaseTrackingKeys.all, scope, "open-feed", query] as const,
    // Infinite too (`Muat lebih banyak`): the page is a page param, never part of the key.
    etaHistory: (scope: string, poSlug: string) => [...purchaseTrackingKeys.all, scope, "eta-history", poSlug] as const,
    detail: (scope: string, poSlug: string) => [...purchaseTrackingKeys.all, scope, "detail", poSlug] as const,
    shipments: (scope: string, poSlug: string, query: QueryPurchaseTrackingShipmentDTO) =>
        [...purchaseTrackingKeys.all, scope, "shipments", poSlug, query] as const,
    shipment: (scope: string, poSlug: string, shipmentSlug: string | undefined) =>
        [...purchaseTrackingKeys.all, scope, "shipment", poSlug, shipmentSlug ?? ""] as const,
    changes: (scope: string, poSlug: string, query: QueryPurchaseTrackingChangeDTO) =>
        [...purchaseTrackingKeys.all, scope, "changes", poSlug, query] as const,
    destinationWarehouses: () => [...purchaseTrackingKeys.all, "destination-warehouses"] as const,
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
 * - `held` (the list subject only): PO slugs whose access is uncertain or denied. The worklist hides their rows until a
 *   fresh authorized read confirms access: a fresh list read (the server decides what the list shows) or a fresh PO detail
 *   read of that PO.
 */
type AccessState = {
    denied: boolean;
    suspect: boolean;
    epoch: number;
    held?: readonly string[];
    /** Held slugs that a list answer of `epoch` confirmed while an older candidate still blocked the release (list subject only). */
    confirmed?: { epoch: number; slugs: readonly string[] };
};

/** What a read needs from the Query context: the client, the key, and the abort signal. A feed page passes its own context too. */
type ReadContext = Pick<QueryFunctionContext, "client" | "queryKey" | "signal">;

export const trackingDeniedKey =(scope: string, subject: Subject) => [...purchaseTrackingKeys.all, scope, "denied", subjectName(subject)] as const;

export const trackingListSubject: Subject = { kind: "list" };
export const trackingPoSubject = (poSlug: string): Subject => ({ kind: "po", poSlug });

export const TRACKING_RESPONSE_DISCARDED_MESSAGE = "Respons diabaikan karena akses berubah. Coba lagi.";

const PO_KINDS: readonly unknown[] = ["detail", "shipments", "shipment", "changes", "eta-history"];
// The worklist and the infinite feeds of the S3 screens and the open tab: every read that lists rows of many POs.
const LIST_KINDS: readonly unknown[] = ["history-feed", "production-items", "deliveries", "open-feed"];

export type TrackingPoReadKind = "detail" | "shipments" | "shipment" | "changes" | "eta-history";

/**
 * The cached reads of one PO that a refresh after a write must bring up to date. Only the listed kinds and only the
 * given activity type are returned, so a disabled read (a `skipToken` entry such as the empty shipment key of a new
 * shipment) is never a refresh target. The keys are read when called, not when a hook renders.
 */
export function trackingPoReadKeys(
    client: QueryClient,
    scope: string,
    poSlug: string,
    kinds: readonly TrackingPoReadKind[],
    type: "active" | "all" = "active",
): QueryKey[] {
    return client
        .getQueryCache()
        .findAll({ queryKey: [...purchaseTrackingKeys.all, scope], type })
        .filter((query) => {
            const [root, queryScope, kind, queryPoSlug] = query.queryKey;
            return root === purchaseTrackingKeys.all[0] && queryScope === scope && queryPoSlug === poSlug &&
                kinds.some((candidate) => candidate === kind) && !query.isDisabled();
        })
        .map((query) => query.queryKey);
}

const accessOf = (client: QueryClient, scope: string, subject: Subject): AccessState =>
    client.getQueryData<AccessState>(trackingDeniedKey(scope, subject)) ?? { denied: false, suspect: false, epoch: 0 };

/**
 * A terminal read error (401, 403, 404) ends access to its subject. The denial is recorded, every other cached read of
 * the same PO is reset (it drops its data and its in-flight request), and the epoch moves on. Display resumes only after
 * a read that started after the last evidence succeeds. Every terminal error moves the epoch, also when the subject is
 * already denied, so a read that started after the first denial but before this error cannot restore the data either.
 * Several reads of one PO fail together; only the first one resets.
 */
function markDenied(context: ReadContext, scope: string, subject: Subject): void {
    const client = context.client;
    const state = accessOf(client, scope, subject);
    writeAccess(client, scope, subject, { ...state, denied: true, suspect: false, epoch: state.epoch + 1 });
    if (subject.kind !== "po") return;
    // Every denial reaches the worklist, also when the PO was already denied: a list read that started after the first
    // denial but before this one must be dropped too, so the list epoch moves each time.
    // A first denial resets the pages; a repeated one invalidates them, so a page that was loaded in between (the PO may
    // have been listed again after its marker was cleared) cannot pass for fresh and release the hold.
    reachLists(client, scope, state.denied ? "invalidate" : "reset", subject.poSlug);
    if (state.denied) return;
    const own = hashKey(context.queryKey);
    void client.resetQueries({
        predicate: (query) =>
            query.queryKey[0] === purchaseTrackingKeys.all[0] &&
            query.queryKey[1] === scope &&
            PO_KINDS.includes(query.queryKey[2]) &&
            query.queryKey[3] === subject.poSlug &&
            hashKey(query.queryKey) !== own,
    });
}

/**
 * The access marker lives as long as its scope. It has no observer in a loader and none after the screen unmounts, so
 * Query's own garbage collection must not remove it while data of the PO is still cached. The query is built with an
 * infinite `gcTime` of its own (no client-wide default is registered, so nothing outlives the scope); the scope cleanup
 * (`useTrackingScopeCleanup`) removes the markers of every other scope.
 */
function writeAccess(client: QueryClient, scope: string, subject: Subject, state: AccessState): void {
    const key = trackingDeniedKey(scope, subject);
    client.getQueryCache().build(client, client.defaultQueryOptions({ queryKey: key, gcTime: Infinity }));
    client.setQueryData<AccessState>(key, state);
}

/**
 * A decision about one PO also reaches the worklist: the pages cached in this scope may show the PO. The list epoch moves,
 * so a list read that started before the decision is dropped instead of repopulating the pages, and the PO is held: the
 * worklist hides its row until a fresh authorized read confirms access. A first denial resets the pages, a suspicion only
 * revalidates them, and a repeated denial only moves the epoch.
 */
function reachLists(client: QueryClient, scope: string, how: "reset" | "invalidate", poSlug: string): void {
    const lists = accessOf(client, scope, trackingListSubject);
    const held = lists.held?.includes(poSlug) ? lists.held : [...(lists.held ?? []), poSlug];
    writeAccess(client, scope, trackingListSubject, { ...lists, epoch: lists.epoch + 1, held });
    // The three S3 feeds list rows of the same POs: a decision about a PO reaches them as well.
    const filters = {
        predicate: (query: Query) =>
            query.queryKey[0] === purchaseTrackingKeys.all[0] && query.queryKey[1] === scope && LIST_KINDS.includes(query.queryKey[2]),
    };
    if (how === "reset") void client.resetQueries(filters);
    else if (how === "invalidate") void client.invalidateQueries({ ...filters, refetchType: "active" });
}

/**
 * An ambiguous answer (a shipment 404): the PO may be denied or only the shipment missing. Cached PO data is withheld and
 * the PO detail is revalidated at once; the fresh PO read decides (success clears the suspicion, a 404 denies).
 */
function markSuspect(context: ReadContext, scope: string, subject: Subject): void {
    if (subject.kind !== "po") return;
    const client = context.client;
    const state = accessOf(client, scope, subject);
    writeAccess(client, scope, subject, { ...state, suspect: !state.denied, epoch: state.epoch + 1 });
    void client.invalidateQueries({ queryKey: purchaseTrackingKeys.detail(scope, subject.poSlug), refetchType: "active" });
    reachLists(client, scope, "invalidate", subject.poSlug);
}

/** The PO slugs the worklist must still hide (see `AccessState.held`). */
export function heldPosOf(client: QueryClient, scope: string): readonly string[] {
    return accessOf(client, scope, trackingListSubject).held ?? [];
}

/**
 * A fresh list read releases a held PO only when no other cached page can still show it. The pages that were invalidated
 * by the decision and not refreshed since (`isInvalidated` with data) may still contain the row, and one of them could be
 * shown again if its own revalidation fails; the hold stays for the slugs those pages contain. A page that was removed
 * (a denial resets the pages) has no data and holds nothing back. The page that is being read now is the fresh answer.
 * It runs only for an accepted answer (see `inScope`): a cancelled or dropped fetch never reaches it.
 */
function releaseHeldPos(client: QueryClient, scope: string, ownHash: string, answer: unknown): void {
    const lists = accessOf(client, scope, trackingListSubject);
    if (!lists.held?.length) return;
    // A fetch accepted before the decision can still commit its old answer: nothing is released over it. A fetch that started
    // after the decision does not block (it carries the current epoch), so an answer of this page confirms the slugs it
    // lists once the stale candidates below are replaced or discarded. The confirmation is kept for the current epoch and
    // the hold is evaluated again when the last older candidate commits, aborts or leaves the cache (`reevaluateHold`).
    if (staleListCommitPending(client, scope, ownHash)) {
        const listed = new Set(rowSlugsOf(answer));
        const slugs = new Set(lists.confirmed?.epoch === lists.epoch ? lists.confirmed.slugs : []);
        for (const slug of lists.held) if (listed.has(slug)) slugs.add(slug);
        writeAccess(client, scope, trackingListSubject, { ...lists, confirmed: { epoch: lists.epoch, slugs: [...slugs] } });
        return;
    }
    const stale = staleListSlugs(client, scope, ownHash);
    const held = lists.held.filter((slug) => stale.has(slug));
    if (held.length !== lists.held.length) writeAccess(client, scope, trackingListSubject, { ...lists, held });
}

/** The slugs that the cached pages invalidated by a decision (and not refreshed since) can still show. */
function staleListSlugs(client: QueryClient, scope: string, ownHash: string): Set<string> {
    const stale = new Set<string>();
    for (const query of client.getQueryCache().findAll({ predicate: (candidate) => candidate.queryKey[1] === scope && LIST_KINDS.includes(candidate.queryKey[2]) })) {
        if (hashKey(query.queryKey) === ownHash) continue;
        if (!query.state.isInvalidated) continue;
        for (const slug of rowSlugsOf(query.state.data)) stale.add(slug);
    }
    return stale;
}

/** The answers inside a cached value: the pages of a feed, or the value itself (one answer). */
const pagesOf = (data: unknown): unknown[] => {
    if (data === undefined || data === null) return [];
    const pages = typeof data === "object" ? (data as { pages?: unknown }).pages : undefined;
    return Array.isArray(pages) ? pages : [data];
};

export type ListRowOfPo = { slug?: string; po?: { slug?: string } };
type ListRow = ListRowOfPo;

/** The PO a row of the three feeds belongs to: `po.slug` for item and shipment rows, `slug` for a PO row. */
export const rowPoSlug = (row: ListRow): string | undefined => row.po?.slug ?? row.slug;

/** The PO slugs listed by an answer or a feed value. */
function rowSlugsOf(data: unknown): string[] {
    return pagesOf(data).flatMap((page) => (page as { items?: readonly ListRow[] }).items ?? []).flatMap((row) => rowPoSlug(row) ?? []);
}

/**
 * Evaluates the hold again after an older candidate is gone (it committed, aborted or left the cache). A slug that a list
 * answer of the current epoch confirmed is released as soon as no older fetch can still commit and no invalidated page still
 * shows it.
 */
function reevaluateHold(client: QueryClient, scope: string): void {
    const lists = accessOf(client, scope, trackingListSubject);
    if (!lists.held?.length || lists.confirmed?.epoch !== lists.epoch) return;
    if (staleListCommitPending(client, scope, "")) return;
    const stale = staleListSlugs(client, scope, "");
    const confirmed = new Set(lists.confirmed.slugs);
    const held = lists.held.filter((slug) => !confirmed.has(slug) || stale.has(slug));
    if (held.length === lists.held.length) return;
    const left = lists.confirmed.slugs.filter((slug) => held.includes(slug));
    writeAccess(client, scope, trackingListSubject, { ...lists, held, confirmed: { epoch: lists.epoch, slugs: left } });
}

/**
 * A read that started after the last evidence succeeded and was accepted (not cancelled, same epoch). Any PO read ends a
 * denial; only the PO detail ends a suspicion and releases the PO from the worklist hold. A worklist read releases the
 * holds that no other cached page can still show (`releaseHeldPos`).
 */
function markAuthorized(client: QueryClient, scope: string, subject: Subject, confirmsPo: boolean, ownHash: string, answer: unknown): void {
    const state = accessOf(client, scope, subject);
    const next: AccessState = { ...state, denied: false, suspect: confirmsPo ? false : state.suspect };
    if (next.denied !== state.denied || next.suspect !== state.suspect) writeAccess(client, scope, subject, next);
    if (subject.kind === "list") releaseHeldPos(client, scope, ownHash, answer);
    if (subject.kind === "po" && confirmsPo) {
        const lists = accessOf(client, scope, trackingListSubject);
        if (lists.held?.includes(subject.poSlug)) {
            writeAccess(client, scope, trackingListSubject, { ...lists, held: lists.held.filter((slug) => slug !== subject.poSlug) });
        }
    }
}

/**
 * A read whose answer passed every check in the query function, waiting for Query to commit it to the cache. Nothing about
 * access is released at that point: Query can still cancel the fetch between the end of the query function and the cache
 * write, and then the old data stays in the cache. The release happens in `watchCommits`, when the commit really happens.
 */
type AcceptedRead = { hash: string; scope: string; subject: Subject; epoch: number; confirmsPo: boolean; result: unknown };
const acceptedReads = new WeakMap<QueryClient, Set<AcceptedRead>>();
const watchedClients = new WeakSet<QueryClient>();
/** The list epoch in which a committed answer was accepted, by the identity of the answer (see `invalidateRestoredSnapshot`). */
const committedEpochs = new WeakMap<object, number>();

/**
 * Cancelling a fetch with `revert` makes Query restore the state from before that fetch (a `setState` event of the cache),
 * and that state is marked valid again: an invalidation that arrived during the fetch (a denial) is lost. It happens at the
 * moment of the cancel, also while the request still waits for the API. A restored worklist answer that was not accepted in
 * the current list epoch can still show a held row, so it is marked invalid again at once, before any release reads it.
 * Only the worklist pages carry a list epoch; the other reads are not touched.
 */
function invalidateRestoredSnapshot(client: QueryClient, query: Query): void {
    const scope = query.queryKey[1];
    if (typeof scope !== "string" || !LIST_KINDS.includes(query.queryKey[2])) return;
    const lists = accessOf(client, scope, trackingListSubject);
    if (!lists.held?.length) return;
    const data = query.state.data;
    if (query.state.isInvalidated || typeof data !== "object" || data === null) return;
    if (committedEpochs.get(data) !== lists.epoch) query.invalidate();
}

/**
 * Every accepted read that may still commit, one record per fetch (not per query): a replacement fetch of the same query does
 * not cancel an older fetch whose answer is already resolved and only waits for the cache write, so the evidence of the older
 * fetch (the epoch it was accepted in) must live until that commit happened or can no longer happen.
 */
function acceptedOf(client: QueryClient): Set<AcceptedRead> {
    let set = acceptedReads.get(client);
    if (!set) {
        set = new Set();
        acceptedReads.set(client, set);
    }
    return set;
}

/**
 * Releases what a successful read earns (a denial, a suspicion, a hold) only after Query committed its answer to the cache,
 * and only if no evidence against access arrived since that fetch accepted its answer (the epoch is unchanged). The commit
 * is matched to its fetch by the identity of the committed data (the tracking queries do not share structure), so several
 * fetches of one query that commit one after the other each keep their own epoch. A commit that cannot be matched, or that
 * carries an older epoch, is invalidated at once: the cache still tells that the page can show a row whose access is in
 * doubt. The cache listener runs synchronously with the commit; a fetch that never commits, and a manual `setQueryData`,
 * produce no release.
 */
function watchCommits(client: QueryClient): void {
    if (watchedClients.has(client)) return;
    watchedClients.add(client);
    client.getQueryCache().subscribe((event) => {
        const accepted = acceptedOf(client);
        // A query that leaves the cache (a scope change, a reset) takes its pending records with it.
        if (event.type === "removed") {
            for (const record of accepted) if (record.hash === event.query.queryHash) accepted.delete(record);
            if (event.query.queryKey[0] === purchaseTrackingKeys.all[0] && typeof event.query.queryKey[1] === "string") {
                reevaluateHold(client, event.query.queryKey[1]);
            }
            return;
        }
        if (event.type === "updated" && event.action.type === "setState" && event.query.queryKey[0] === purchaseTrackingKeys.all[0]) {
            invalidateRestoredSnapshot(client, event.query);
            return;
        }
        if (event.type !== "updated" || event.action.type !== "success" || event.action.manual) return;
        // Only the tracking reads (not the access markers, not other modules of the same client).
        const kind = event.query.queryKey[2];
        if (event.query.queryKey[0] !== purchaseTrackingKeys.all[0] || (!LIST_KINDS.includes(kind) && !PO_KINDS.includes(kind))) return;
        const hash = event.query.queryHash;
        const committed = (event.action as { data?: unknown }).data;
        // A feed commits one value that holds one answer per page; a refetch of several pages accepted one read per page. A
        // value of a single answer (a PO read) is its own only "page".
        const answers = pagesOf(committed);
        const matched = [...accepted].filter((record) => record.hash === hash && answers.includes(record.result));
        const scopeOfQuery = typeof event.query.queryKey[1] === "string" ? event.query.queryKey[1] : "";
        const [read] = matched;
        if (!read) {
            event.query.invalidate();
            reevaluateHold(client, scopeOfQuery);
            return;
        }
        for (const record of matched) accepted.delete(record);
        if (read.subject.kind === "list" && typeof committed === "object" && committed !== null) {
            committedEpochs.set(committed, Math.min(...matched.map((record) => record.epoch)));
        }
        if (matched.some((record) => accessOf(client, record.scope, record.subject).epoch !== record.epoch)) {
            // The answer passed the checks before newer evidence against access arrived and was committed after it. Query now
            // holds data from before that evidence, marked as fresh. Mark it invalid at once, so the cache still tells that
            // it can show a row whose access is in doubt: a success of another page then cannot release the hold over it,
            // and its own failed revalidation cannot bring the row back.
            event.query.invalidate();
            reevaluateHold(client, read.scope);
            return;
        }
        // Only the pages this commit read count as a fresh answer; pages that were cached before stay as they are.
        markAuthorized(client, read.scope, read.subject, read.confirmsPo, hash, { pages: matched.map((record) => record.result) });
        reevaluateHold(client, read.scope);
    });
}

/**
 * True while a worklist fetch of another page was accepted before the latest evidence against access and has not committed
 * (or been given up) yet: it can still commit an old answer, so nothing may be released over it. A fetch that started after
 * the evidence is not such a fetch (it carries the current epoch), and a fetch that was still running when the evidence
 * arrived is dropped by the epoch check and never commits.
 */
function staleListCommitPending(client: QueryClient, scope: string, ownHash: string): boolean {
    const epoch = accessOf(client, scope, trackingListSubject).epoch;
    for (const record of acceptedOf(client)) {
        if (record.scope === scope && record.subject.kind === "list" && record.hash !== ownHash && record.epoch !== epoch) return true;
    }
    return false;
}

/** Test support: how many accepted reads still wait for their commit (a leak check). */
export const pendingAcceptedReads = (client: QueryClient): number => acceptedOf(client).size;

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
): (context: ReadContext) => Promise<T> {
    const assertScope = () => {
        if (current !== undefined && current() !== scope) throw new ApiClientError(401, TRACKING_SCOPE_CHANGED_MESSAGE);
    };
    const guard: [] | [ReadGuard] = current === undefined ? [] : [() => current() === scope];
    return async (context) => {
        assertScope();
        watchCommits(context.client);
        // Reading the signal makes Query abort it when the fetch is cancelled (an invalidation with a refetch, a reset).
        const signal = context.signal;
        const hash = hashKey(context.queryKey);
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
        // A cancelled fetch is dropped by Query; it must not be accepted.
        if (signal.aborted) throw new ApiClientError(503, TRACKING_RESPONSE_DISCARDED_MESSAGE);
        if (accessOf(context.client, scope, subject).epoch !== startedIn) throw new ApiClientError(503, TRACKING_RESPONSE_DISCARDED_MESSAGE);
        // The answer is accepted; what it earns is released when Query commits it (see `watchCommits`), not here.
        const pending = acceptedOf(context.client);
        const record: AcceptedRead = { hash, scope, subject, epoch: startedIn, confirmsPo: access.confirmsPo === true || subject.kind === "list", result };
        pending.add(record);
        // The record belongs to this fetch and only removes itself. Aborting a fetch whose answer is already resolved does
        // not stop its commit: the cache write is still queued and may land after a replacement fetch started. So the record
        // is dropped one task after the abort, when any such queued write has happened; a fetch that really never commits
        // leaves no record behind.
        // The hold is evaluated again then: the last older candidate may be the one that is gone.
        signal.addEventListener("abort", () => {
            setTimeout(() => {
                pending.delete(record);
                reevaluateHold(context.client, scope);
            }, 0);
        }, { once: true });
        return result;
    };
}

/** A shipment 404 is ambiguous (no such shipment, or the PO left the scope); 401 and 403 still deny the PO. */
const shipmentAccess: ReadAccess = { ambiguous: (error) => error instanceof ApiClientError && error.status === 404 };

/**
 * The tracking reads do not share structure with their previous data: a commit then always carries the object its fetch
 * accepted, and `watchCommits` matches a commit to its fetch by that identity.
 */
const OWN_DATA = { structuralSharing: false } as const;

/**
 * A page read of one of the three feeds. It is a read of the worklist subject: the identity check, the epoch rule, and the
 * hold of POs with uncertain access (`inScope`, `watchCommits`) apply to it as they did to the paged worklist.
 */
function feedPage<T>(scope: string, current: CurrentTrackingScope | undefined, context: ReadContext, run: (guard: [] | [ReadGuard]) => Promise<T>): Promise<T> {
    return inScope(scope, current, trackingListSubject, run)(context);
}

export const trackingQueries = {
    productionFeed: (scope: string, query: TrackingProductionFeedQuery, current?: CurrentTrackingScope) =>
        infiniteQueryOptions({
            ...OWN_DATA,
            queryKey: purchaseTrackingKeys.productionFeed(scope, query),
            initialPageParam: 1,
            queryFn:
                scope === ""
                    ? skipToken
                    : (context) => feedPage(scope, current, context, (guard) => trackingService.productionItems({ ...query, page: context.pageParam, take: TRACKING_FEED_PAGE_SIZE }, ...guard)),
            getNextPageParam: (lastPage) => nextListPage(lastPage),
            staleTime: TRACKING_PO_STALE_MS,
        }),
    deliveryFeed: (scope: string, query: TrackingDeliveryFeedQuery, current?: CurrentTrackingScope) =>
        infiniteQueryOptions({
            ...OWN_DATA,
            queryKey: purchaseTrackingKeys.deliveryFeed(scope, query),
            initialPageParam: 1,
            queryFn:
                scope === ""
                    ? skipToken
                    : (context) => feedPage(scope, current, context, (guard) => trackingService.deliveries({ ...query, page: context.pageParam, take: TRACKING_FEED_PAGE_SIZE }, ...guard)),
            getNextPageParam: (lastPage) => nextListPage(lastPage),
            staleTime: TRACKING_PO_STALE_MS,
        }),
    /** The tab `Riwayat`: the history tab of the PO list, read page by page. */
    historyFeed: (scope: string, query: TrackingHistoryFeedQuery, current?: CurrentTrackingScope) =>
        infiniteQueryOptions({
            ...OWN_DATA,
            queryKey: purchaseTrackingKeys.historyFeed(scope, query),
            initialPageParam: 1,
            queryFn:
                scope === ""
                    ? skipToken
                    : (context) => feedPage(scope, current, context, (guard) => trackingService.list({ ...query, page: context.pageParam, take: TRACKING_FEED_PAGE_SIZE }, ...guard)),
            getNextPageParam: (lastPage) => nextListPage(lastPage),
            staleTime: TRACKING_PO_STALE_MS,
        }),
    /** The tab `PO Terbuka`: the tab `active` of the PO list with the card filter, read page by page. */
    openFeed: (scope: string, query: TrackingOpenFeedQuery, current?: CurrentTrackingScope) =>
        infiniteQueryOptions({
            ...OWN_DATA,
            queryKey: purchaseTrackingKeys.openFeed(scope, query),
            initialPageParam: 1,
            queryFn:
                scope === ""
                    ? skipToken
                    : (context) => feedPage(scope, current, context, (guard) => trackingService.list({ ...query, page: context.pageParam, take: TRACKING_FEED_PAGE_SIZE }, ...guard)),
            getNextPageParam: (lastPage) => nextListPage(lastPage),
            staleTime: TRACKING_PO_STALE_MS,
        }),
    /** `Riwayat ETA` of one PO: a read of the PO subject, paged by `Muat lebih banyak`. */
    etaHistory: (scope: string, poSlug: string, current?: CurrentTrackingScope) =>
        infiniteQueryOptions({
            ...OWN_DATA,
            queryKey: purchaseTrackingKeys.etaHistory(scope, poSlug),
            initialPageParam: 1,
            queryFn:
                scope === ""
                    ? skipToken
                    : (context) =>
                          inScope(scope, current, trackingPoSubject(poSlug), (guard) =>
                              trackingService.etaHistory(poSlug, { page: context.pageParam, take: TRACKING_ETA_HISTORY_PAGE_SIZE }, ...guard),
                          )(context),
            getNextPageParam: (lastPage) => nextListPage(lastPage),
            staleTime: TRACKING_PO_STALE_MS,
        }),
    detail: (scope: string, poSlug: string, current?: CurrentTrackingScope) =>
        queryOptions({
            ...OWN_DATA,
            queryKey: purchaseTrackingKeys.detail(scope, poSlug),
            queryFn: scope === "" ? skipToken : inScope(scope, current, trackingPoSubject(poSlug), (guard) => trackingService.detail(poSlug, ...guard), { confirmsPo: true }),
            staleTime: TRACKING_PO_STALE_MS,
        }),
    shipments: (scope: string, poSlug: string, query: QueryPurchaseTrackingShipmentDTO, current?: CurrentTrackingScope) =>
        queryOptions({
            ...OWN_DATA,
            queryKey: purchaseTrackingKeys.shipments(scope, poSlug, query),
            queryFn: scope === "" ? skipToken : inScope(scope, current, trackingPoSubject(poSlug), (guard) => trackingService.shipments(poSlug, query, ...guard)),
        }),
    /** Without a shipment slug (new shipment mode) the query stays idle. */
    shipment: (scope: string, poSlug: string, shipmentSlug: string | undefined, current?: CurrentTrackingScope) =>
        queryOptions({
            ...OWN_DATA,
            queryKey: purchaseTrackingKeys.shipment(scope, poSlug, shipmentSlug),
            // The read belongs to the sheet: after a save it must not outlive the sheet with the old revision.
            gcTime: 0,
            queryFn:
                scope === "" || shipmentSlug === undefined
                    ? skipToken
                    : inScope(scope, current, trackingPoSubject(poSlug), (guard) => trackingService.shipment(poSlug, shipmentSlug, ...guard), shipmentAccess),
        }),
    changes: (scope: string, poSlug: string, query: QueryPurchaseTrackingChangeDTO, current?: CurrentTrackingScope) =>
        queryOptions({
            ...OWN_DATA,
            queryKey: purchaseTrackingKeys.changes(scope, poSlug, query),
            queryFn: scope === "" ? skipToken : inScope(scope, current, trackingPoSubject(poSlug), (guard) => trackingService.changes(poSlug, query, ...guard)),
        }),
    destinationWarehouses: () =>
        queryOptions({
            queryKey: purchaseTrackingKeys.destinationWarehouses(),
            queryFn: () => trackingService.destinationWarehouses(),
        }),
};

/** True while access to the subject is denied in this scope. A cached read of a denied subject must not be shown. */
export const isTrackingDenied = (queryClient: QueryClient, scope: string, subject: Subject): boolean =>
    accessOf(queryClient, scope, subject).denied;

/** True while cached data of the subject must not be shown: access is denied, or only a fresh PO read can confirm it. */
export const isTrackingWithheld = (queryClient: QueryClient, scope: string, subject: Subject): boolean => {
    const state = accessOf(queryClient, scope, subject);
    // The worklist is withheld while it holds a PO of uncertain access: its cached pages may still show that row.
    // The worklist is withheld while it holds a PO of uncertain access: its cached pages may still show that row.
    return state.denied || state.suspect || (state.held?.length ?? 0) > 0;
};

/**
 * Loads what a route shows and returns nothing, so the router keeps no copy of a PO or shipment in its own loader
 * data (the Query cache is the only holder, and the scope cleanup empties it). A temporary failure while complete
 * data of the active scope is cached does not fail the route: the page stays, with its draft, and the component shows
 * its own retry. A missing cache, a 401, 403 or 404, or an earlier denial of the subject reaches the route error
 * boundary: a temporary failure after a denial never makes the cached data displayable again. When `keepPage` is set
 * (a search change on a list that is already shown), a temporary failure keeps the page too, even without cached data
 * for the new query: the list shows its own error and retry, and the search text stays.
 */
export async function loadTrackingRoute(
    queryClient: QueryClient,
    queryKey: readonly unknown[],
    run: () => Promise<unknown>,
    denied: () => boolean = () => false,
    keepPage = false,
): Promise<void> {
    try {
        await run();
    } catch (error) {
        if (isTerminalTrackingError(error) || denied()) throw error;
        if (!keepPage && queryClient.getQueryData(queryKey) === undefined) throw error;
    }
}
