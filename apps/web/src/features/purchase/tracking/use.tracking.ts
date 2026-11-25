import { useCallback, useEffect, useMemo } from "react";
import { skipToken, useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { getRouteApi, useRouter, useRouterState } from "@tanstack/react-router";
import { useStore } from "jotai";
import { ApiClientError } from "@/lib/api";
import { useCommandOutcome, type CommandAttempt } from "@/hooks/use-command-outcome";
import { useCommandKey } from "@/hooks/use-command-key";
import {
    type QueryPurchaseTrackingChangeDTO,
    type QueryPurchaseTrackingDTO,
    type QueryPurchaseTrackingShipmentDTO,
    type RequestPurchaseTrackingArrivalDTO,
    type RequestPurchaseTrackingProductionDTO,
    type RequestPurchaseTrackingShipmentCreateDTO,
    type RequestPurchaseTrackingShipmentUpdateDTO,
    type ResponsePurchaseTrackingArrivalDTO,
    type ResponsePurchaseTrackingProductionDTO,
    type ResponsePurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import { heldPosOf, purchaseTrackingKeys, trackingDeniedKey, trackingListSubject, trackingPoReadKeys, trackingPoSubject, trackingQueries } from "./tracking.queries";
import { TRACKING_DENIED_MESSAGE } from "./tracking-errors";
import { trackingAuthScopeFromStore, useTrackingAuthScope } from "./tracking-scope";
import { trackingSearchForTab, withRawSearch } from "./tracking-search";
import * as trackingService from "./tracking.service";

/* ─── READ ──────────────────────────────────────────────────────────────── */
// Every read is keyed by the authorization scope of the current identity (tracking-scope.ts) and stays idle without a session.

/** The scope of the current identity and a reader of it. A request validates the reader when it is dispatched. */
function useScope() {
    const scope = useTrackingAuthScope();
    const store = useStore();
    const current = useCallback(() => trackingAuthScopeFromStore(store), [store]);
    return { scope, current };
}

/**
 * Applies the access denial of a subject (`trackingDeniedKey`) to a read. While access is denied, whatever the cache still
 * holds for the read is hidden: the result is the same terminal error a 404 gives, so every screen shows the denial.
 * It ends when a fresh authorized read of the subject succeeds. A denial found by one read of a PO (shipments, journal)
 * therefore reaches the detail read of that PO too, and a later temporary error cannot bring the data back.
 * A suspicion (a shipment 404 is ambiguous) withholds the cached PO detail only (`withholdOnSuspect`): the detail shows its
 * loading state, or its own temporary error with a retry, until a fresh PO detail read confirms access.
 */
function useAccess<T extends UseQueryResult<unknown, Error>>(
    query: T,
    scope: string,
    subject: Parameters<typeof trackingDeniedKey>[1],
    withholdOnSuspect = false,
): T {
    const marker = useQuery<{ denied: boolean; suspect: boolean; epoch: number }>({ queryKey: trackingDeniedKey(scope, subject), queryFn: skipToken, staleTime: Infinity, gcTime: Infinity });
    if (marker.data?.denied !== true) {
        if (!(withholdOnSuspect && marker.data?.suspect === true)) return query;
        return {
            ...query,
            data: undefined,
            isSuccess: false,
            isPending: !query.isError,
            status: query.isError ? "error" : "pending",
        // reason: T is the caller's UseQueryResult variant; a pending state that keeps the spread members matches no member of that union.
        } as unknown as T;
    }
    // The spread keeps `refetch` and the other members; the data and status become the terminal error.
    return {
        ...query,
        data: undefined,
        error: new ApiClientError(404, TRACKING_DENIED_MESSAGE),
        isError: true,
        isPending: false,
        isLoading: false,
        isSuccess: false,
        status: "error",
    // reason: T is the caller's UseQueryResult variant; the terminal error state (isError true, data cleared) is not provably a T.
    } as unknown as T;
}

/**
 * The worklist hides the rows of POs whose access is uncertain or denied (`held` of the list marker) until a fresh
 * authorized read confirms access: a fresh PO detail read of that PO, or fresh list reads once no other cached page can
 * still show the row. The server total stays as it is: it counts the whole worklist, and the pager must still reach the
 * next page; a hidden row only means that this page shows one row less.
 */
export const useTrackingList = (query: QueryPurchaseTrackingDTO) => {
    const { scope, current } = useScope();
    const result = useAccess(useQuery(trackingQueries.list(scope, query, current)), scope, trackingListSubject);
    // The marker re-renders this hook when a hold is added or ended; the hold itself is read from the cache (`heldPosOf`),
    // where a page stops counting only after Query committed a successful answer to it.
    useQuery<{ held?: readonly string[] }>({ queryKey: trackingDeniedKey(scope, trackingListSubject), queryFn: skipToken, staleTime: Infinity, gcTime: Infinity });
    const queryClient = useQueryClient();
    const held = heldPosOf(queryClient, scope);
    // `uncertain`: while any hold is active the screen must not show a result count (the cached answer is not confirmed),
    // but the pager keeps the server total, so the next page stays reachable.
    const uncertain = held.length > 0;
    const data = result.data;
    if (data === undefined || !uncertain) return { ...result, uncertain };
    const items = data.items.filter((row) => !held.includes(row.slug));
    if (items.length === data.items.length) return { ...result, uncertain };
    return { ...result, data: { ...data, items }, uncertain };
};

export const useTrackingDetail = (poSlug: string) => {
    const { scope, current } = useScope();
    return useAccess(useQuery(trackingQueries.detail(scope, poSlug, current)), scope, trackingPoSubject(poSlug), true);
};

export const useTrackingShipments = (poSlug: string, query: QueryPurchaseTrackingShipmentDTO) => {
    const { scope, current } = useScope();
    return useAccess(useQuery(trackingQueries.shipments(scope, poSlug, query, current)), scope, trackingPoSubject(poSlug));
};

/** Reads one shipment. Without a slug (new shipment mode) the query stays idle. */
export const useTrackingShipment = (poSlug: string, shipmentSlug: string | undefined) => {
    const { scope, current } = useScope();
    return useAccess(useQuery(trackingQueries.shipment(scope, poSlug, shipmentSlug, current)), scope, trackingPoSubject(poSlug));
};

export const useTrackingChanges = (poSlug: string, query: QueryPurchaseTrackingChangeDTO) => {
    const { scope, current } = useScope();
    return useAccess(useQuery(trackingQueries.changes(scope, poSlug, query, current)), scope, trackingPoSubject(poSlug));
};

/**
 * The list search that a detail or shipment route hands to its links back to the list. The router reads a bare
 * `?search=1e3` as the number 1000, so the search text is taken from the raw URL (the same rule as the list).
 */
export function useTrackingListSearch(parsed: QueryPurchaseTrackingDTO): QueryPurchaseTrackingDTO {
    const searchStr = useRouterState({ select: (state) => state.location.searchStr });
    return useMemo(() => withRawSearch(parsed, searchStr), [parsed, searchStr]);
}

const listRoute = getRouteApi("/(application)/purchase/tracking/");

/**
 * URL state of the list report (FD04). It reads the validated search of the list route and writes it back. Every
 * change is applied to the router's latest search, never to a copy captured in an earlier render, so a debounced
 * search cannot undo a filter chosen after it started. Every filter change returns to page 1, a tab change also clears
 * the status of the other tab, and the search input is debounced into the URL and follows it on back and forward.
 */
export function useTrackingTableState() {
    const router = useRouter();
    const parsed = listRoute.useSearch();
    const searchStr = useRouterState({ select: (state) => state.location.searchStr });
    const query = useMemo(() => withRawSearch(parsed, searchStr), [parsed, searchStr]);
    const navigate = listRoute.useNavigate();
    const go = useCallback(
        (update: (previous: QueryPurchaseTrackingDTO) => QueryPurchaseTrackingDTO) => {
            void navigate({ search: (previous) => update(withRawSearch(previous, router.state.location.searchStr)) });
        },
        [navigate, router],
    );
    const patch = useCallback((next: Partial<QueryPurchaseTrackingDTO>) => go((previous) => ({ ...previous, page: 1, ...next })), [go]);
    const commitSearch = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(query.search ?? "", commitSearch);
    const setTab = useCallback((tab: QueryPurchaseTrackingDTO["tab"]) => go((previous) => trackingSearchForTab(previous, tab)), [go]);
    const setPage = useCallback((page: number) => go((previous) => ({ ...previous, page })), [go]);
    const reset = useCallback(() => {
        input.setValue("");
        go((previous) => ({ tab: previous.tab, page: 1, take: previous.take }));
    }, [input, go]);
    return { query, patch, setTab, setPage, reset, search: input.value, setSearch: input.setValue };
}

/**
 * Reload action for the stale-save message: refetches every active tracking query and rejects when one fails, so the
 * caller keeps the form and offers the action again.
 */
export function useRefreshTracking(): () => Promise<void> {
    const queryClient = useQueryClient();
    return useCallback(
        () => queryClient.refetchQueries({ queryKey: purchaseTrackingKeys.all, type: "active" }, { throwOnError: true }),
        [queryClient],
    );
}

/* ─── WRITE ─────────────────────────────────────────────────────────────── */

type WithoutKey<T> = Omit<T, "idempotency_key">;

export type TrackingProductionVariables = {
    poSlug: string;
    poItemSlug: string;
    body: WithoutKey<RequestPurchaseTrackingProductionDTO>;
};
export type TrackingArrivalVariables = {
    poSlug: string;
    shipmentSlug: string;
    body: WithoutKey<RequestPurchaseTrackingArrivalDTO>;
    /** Files of the Surat Jalan area. The selection id tells two choices of one file apart for the key (FS10). */
    sj_files: readonly QCFileSelection[];
    packing_list_files: readonly QCFileSelection[];
};
export type TrackingShipmentCreateVariables = { poSlug: string; body: WithoutKey<RequestPurchaseTrackingShipmentCreateDTO> };
export type TrackingShipmentUpdateVariables = {
    poSlug: string;
    shipmentSlug: string;
    body: WithoutKey<RequestPurchaseTrackingShipmentUpdateDTO>;
};

type TrackingShipmentCreateCommand = { kind: "create"; variables: TrackingShipmentCreateVariables };
type TrackingShipmentUpdateCommand = { kind: "update"; variables: TrackingShipmentUpdateVariables };
type TrackingShipmentCommand = TrackingShipmentCreateCommand | TrackingShipmentUpdateCommand;
export type TrackingShipmentCommandAttempt = CommandAttempt<TrackingShipmentCommand, string>;
export const TRACKING_SHIPMENT_CREATE_POST_REPLAY_CODES = ["PO_NOT_EDITABLE"] as const;
export const TRACKING_SHIPMENT_UPDATE_POST_REPLAY_CODES = ["STALE_VERSION", "PO_NOT_EDITABLE", "REASON_REQUIRED"] as const;

export const trackingShipmentIdentity = (scope: string, poSlug: string, shipmentSlug?: string): string =>
    JSON.stringify([scope, poSlug, shipmentSlug ?? null]);

/**
 * Production progress save. A stale save (409 `STALE_VERSION`) does not refetch: the dialog keeps the attempted
 * input until the user reloads through the reload action or closes the form.
 */
export function useFormTrackingProduction() {
    const queryClient = useQueryClient();
    const command = useCommandKey();
    return useMutation<ResponsePurchaseTrackingProductionDTO, ApiClientError, TrackingProductionVariables>({
        mutationFn: (variables) =>
            command.send(variables, (key) =>
                trackingService.setProduction(variables.poSlug, variables.poItemSlug, { ...variables.body, idempotency_key: key }),
            ),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all" });
        },
    });
}

type TrackingShipmentOutcomeOptions = {
    poSlug: string;
    shipmentSlug?: string;
    pendingAttempt: TrackingShipmentCommandAttempt | null;
    onPendingAttemptChange: (attempt: TrackingShipmentCommandAttempt | null) => void;
    onRefreshResult?: (fresh: boolean) => void;
};

/** The shipment an attempt belongs to: no slug for a new shipment, the slug of the edited shipment otherwise. */
export const trackingShipmentAttemptTarget = (attempt: TrackingShipmentCommandAttempt): { shipmentSlug?: string } =>
    attempt.payload.kind === "update" ? { shipmentSlug: attempt.payload.variables.shipmentSlug } : {};

const isAttemptOf = (attempt: TrackingShipmentCommandAttempt, poSlug: string, shipmentSlug: string | undefined): boolean =>
    attempt.payload.variables.poSlug === poSlug && trackingShipmentAttemptTarget(attempt).shipmentSlug === shipmentSlug;

/** Shipment create and update use the shared outcome layer; the detail page owns the pending command attempt. */
export function useFormTrackingShipment(options: TrackingShipmentOutcomeOptions) {
    const { current } = useScope();
    const queryClient = useQueryClient();
    const readIdentity = useCallback(
        () => trackingShipmentIdentity(current(), options.poSlug, options.shipmentSlug),
        [current, options.poSlug, options.shipmentSlug],
    );
    // Read when they are used, not when this hook renders: a page added to the cache later is still included.
    // "Periksa Data" reads the PO detail, the shipment list, and the shipment on edit (BR13).
    const checkQueryKeys = useCallback(() => {
        const scope = current();
        return [
            ...(options.shipmentSlug ? [purchaseTrackingKeys.shipment(scope, options.poSlug, options.shipmentSlug)] : []),
            purchaseTrackingKeys.detail(scope, options.poSlug),
            ...trackingPoReadKeys(queryClient, scope, options.poSlug, ["shipments"]),
        ];
    }, [current, options.poSlug, options.shipmentSlug, queryClient]);
    // A confirmed save also refreshes the change history of the PO.
    const refreshQueryKeys = useCallback(
        () => [...checkQueryKeys(), ...trackingPoReadKeys(queryClient, current(), options.poSlug, ["changes"])],
        [checkQueryKeys, current, options.poSlug, queryClient],
    );
    // The reads just refreshed stay as they are. Every other tracking read (the worklist, other pages) turns stale.
    const markOtherReadsStale = useCallback(() => {
        void queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all", refetchType: "none" });
    }, [queryClient]);
    // An attempt belongs to its own target: a hook of another shipment neither shows it nor clears it. The narrowed
    // attempts are memoized: a new object on every render would restart the identity check of the outcome layer.
    const attempt = options.pendingAttempt;
    const createAttempt = useMemo(
        () => attempt?.payload.kind === "create" && isAttemptOf(attempt, options.poSlug, options.shipmentSlug)
            ? { ...attempt, payload: attempt.payload }
            : null,
        [attempt, options.poSlug, options.shipmentSlug],
    );
    const updateAttempt = useMemo(
        () => attempt?.payload.kind === "update" && isAttemptOf(attempt, options.poSlug, options.shipmentSlug)
            ? { ...attempt, payload: attempt.payload }
            : null,
        [attempt, options.poSlug, options.shipmentSlug],
    );
    const create = useCommandOutcome<TrackingShipmentCreateCommand, ResponsePurchaseTrackingShipmentDTO, string>({
        execute: ({ variables }, key, isCurrent) =>
            trackingService.createShipment(variables.poSlug, { ...variables.body, idempotency_key: key }, isCurrent),
        readIdentity,
        pendingAttempt: createAttempt,
        onPendingAttemptChange: options.onPendingAttemptChange,
        postReplayCodes: TRACKING_SHIPMENT_CREATE_POST_REPLAY_CODES,
        refreshQueryKeys,
        checkQueryKeys,
        onRefreshResult: options.onRefreshResult,
        onCommit: markOtherReadsStale,
    });
    const update = useCommandOutcome<TrackingShipmentUpdateCommand, ResponsePurchaseTrackingShipmentDTO, string>({
        execute: ({ variables }, key, isCurrent) =>
            trackingService.updateShipment(
                variables.poSlug,
                variables.shipmentSlug,
                { ...variables.body, idempotency_key: key },
                isCurrent,
            ),
        readIdentity,
        pendingAttempt: updateAttempt,
        onPendingAttemptChange: options.onPendingAttemptChange,
        postReplayCodes: TRACKING_SHIPMENT_UPDATE_POST_REPLAY_CODES,
        refreshQueryKeys,
        checkQueryKeys,
        onRefreshResult: options.onRefreshResult,
        onCommit: markOtherReadsStale,
    });

    return {
        create: {
            ...create,
            submit: (variables: TrackingShipmentCreateVariables) => create.submit({ kind: "create", variables }),
        },
        update: {
            ...update,
            submit: (variables: TrackingShipmentUpdateVariables) => update.submit({ kind: "update", variables }),
        },
    };
}

/**
 * Tandai Tiba. One command key per dialog open (FS10): opening the dialog renews it, a retry of the same payload reuses
 * it, a changed payload or a success renews it. The chosen files are part of the payload for the key through their
 * selection ids (a `File` has no JSON form): a file added, removed, moved to the other area, or chosen again makes a
 * new key, while a retry of the same selection keeps it. The arrival creates a QC incoming and moves PO quantities, so
 * the PO and QC incoming caches refresh with the tracking caches.
 */
export function useFormTrackingArrival(open: boolean) {
    const queryClient = useQueryClient();
    const command = useCommandKey();
    const { reset } = command;
    useEffect(() => {
        if (open) reset();
    }, [open, reset]);
    return useMutation<ResponsePurchaseTrackingArrivalDTO, ApiClientError, TrackingArrivalVariables>({
        mutationFn: (variables) => {
            const keyed = {
                ...variables,
                sj_files: variables.sj_files.map(({ id }) => id),
                packing_list_files: variables.packing_list_files.map(({ id }) => id),
            };
            return command.send(keyed, (key) =>
                trackingService.arrival(variables.poSlug, variables.shipmentSlug, {
                    payload: { ...variables.body, idempotency_key: key },
                    sj_files: variables.sj_files,
                    packing_list_files: variables.packing_list_files,
                }),
            );
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all" });
            void queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" });
            void queryClient.invalidateQueries({ queryKey: qcIncomingKeys.all, type: "all" });
        },
    });
}
