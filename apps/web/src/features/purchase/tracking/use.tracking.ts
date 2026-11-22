import { useCallback, useEffect, useMemo, useRef } from "react";
import { skipToken, useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { getRouteApi, useRouter, useRouterState } from "@tanstack/react-router";
import { useStore } from "jotai";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import {
    PURCHASE_TRACKING_ERROR_CODE,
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
import { heldPosOf, purchaseTrackingKeys, trackingDeniedKey, trackingListSubject, trackingPoSubject, trackingQueries } from "./tracking.queries";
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

/**
 * One command key per form. The key is created when a command is first sent, never on render. A retry of the same
 * payload (also after a network error or a failed save with unchanged input) reuses it. A changed payload rotates it.
 * A command releases the key only when that same key is still the active one, so an older response cannot release the
 * key of a newer command.
 */
function useCommandKey() {
    const active = useRef<{ key: string; payload: string } | null>(null);
    const keyFor = useCallback((payload: unknown): string => {
        const serialized = JSON.stringify(payload);
        if (active.current === null || active.current.payload !== serialized) active.current = { key: crypto.randomUUID(), payload: serialized };
        return active.current.key;
    }, []);
    const release = useCallback((key: string) => {
        if (active.current?.key === key) active.current = null;
    }, []);
    /** Drops the active key, so the next command starts with a new one (a dialog that opens again). */
    const reset = useCallback(() => {
        active.current = null;
    }, []);
    /** Sends one command with its key. A success or an `IDEMPOTENCY_CONFLICT` releases that key. */
    const send = useCallback(
        async <T,>(payload: unknown, run: (key: string) => Promise<T>): Promise<T> => {
            const key = keyFor(payload);
            try {
                const result = await run(key);
                release(key);
                return result;
            } catch (error) {
                if (error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === PURCHASE_TRACKING_ERROR_CODE.IDEMPOTENCY_CONFLICT) release(key);
                throw error;
            }
        },
        [keyFor, release],
    );
    return { send, reset };
}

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

/** Shipment create and update, each with its own command key. */
export function useFormTrackingShipment() {
    const queryClient = useQueryClient();
    const createCommand = useCommandKey();
    const updateCommand = useCommandKey();
    const invalidate = () => queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all" });

    const create = useMutation<ResponsePurchaseTrackingShipmentDTO, ApiClientError, TrackingShipmentCreateVariables>({
        mutationFn: (variables) =>
            createCommand.send(variables, (key) => trackingService.createShipment(variables.poSlug, { ...variables.body, idempotency_key: key })),
        onSuccess: () => void invalidate(),
    });
    const update = useMutation<ResponsePurchaseTrackingShipmentDTO, ApiClientError, TrackingShipmentUpdateVariables>({
        mutationFn: (variables) =>
            updateCommand.send(variables, (key) =>
                trackingService.updateShipment(variables.poSlug, variables.shipmentSlug, { ...variables.body, idempotency_key: key }),
            ),
        onSuccess: () => void invalidate(),
    });

    return { create, update };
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
