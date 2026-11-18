import { useCallback, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import {
    PURCHASE_TRACKING_ERROR_CODE,
    type QueryPurchaseTrackingChangeDTO,
    type QueryPurchaseTrackingDTO,
    type QueryPurchaseTrackingShipmentDTO,
    type RequestPurchaseTrackingProductionDTO,
    type RequestPurchaseTrackingShipmentCreateDTO,
    type RequestPurchaseTrackingShipmentUpdateDTO,
    type ResponsePurchaseTrackingProductionDTO,
    type ResponsePurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { purchaseTrackingKeys, trackingQueries } from "./tracking.queries";
import { useTrackingAuthScope } from "./tracking-scope";
import { trackingSearchForTab } from "./tracking-search";
import * as trackingService from "./tracking.service";

/* ─── READ ──────────────────────────────────────────────────────────────── */
// Every read is keyed by the authorization scope of the current identity (tracking-scope.ts) and stays idle without a session.

export const useTrackingList = (query: QueryPurchaseTrackingDTO) => useQuery(trackingQueries.list(useTrackingAuthScope(), query));

export const useTrackingDetail = (poSlug: string) => useQuery(trackingQueries.detail(useTrackingAuthScope(), poSlug));

export const useTrackingShipments = (poSlug: string, query: QueryPurchaseTrackingShipmentDTO) =>
    useQuery(trackingQueries.shipments(useTrackingAuthScope(), poSlug, query));

/** Reads one shipment. Without a slug (new shipment mode) the query stays idle. */
export const useTrackingShipment = (poSlug: string, shipmentSlug: string | undefined) =>
    useQuery(trackingQueries.shipment(useTrackingAuthScope(), poSlug, shipmentSlug));

export const useTrackingChanges = (poSlug: string, query: QueryPurchaseTrackingChangeDTO) =>
    useQuery(trackingQueries.changes(useTrackingAuthScope(), poSlug, query));

/**
 * URL state of the list report (FD04). Every filter change returns to page 1, a tab change also clears the status of
 * the other tab, and the search input is debounced into the URL and follows it on back and forward navigation.
 */
export function useTrackingTableState(query: QueryPurchaseTrackingDTO, navigate: (next: QueryPurchaseTrackingDTO) => void) {
    const patch = useCallback((next: Partial<QueryPurchaseTrackingDTO>) => navigate({ ...query, page: 1, ...next }), [query, navigate]);
    const commitSearch = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(query.search ?? "", commitSearch);
    const setTab = useCallback((tab: QueryPurchaseTrackingDTO["tab"]) => navigate(trackingSearchForTab(query, tab)), [query, navigate]);
    const setPage = useCallback((page: number) => navigate({ ...query, page }), [query, navigate]);
    const reset = useCallback(() => {
        input.setValue("");
        navigate({ tab: query.tab, page: 1, take: query.take });
    }, [input, query.tab, query.take, navigate]);
    return { patch, setTab, setPage, reset, search: input.value, setSearch: input.setValue };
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
    return { send };
}

type WithoutKey<T> = Omit<T, "idempotency_key">;

export type TrackingProductionVariables = {
    poSlug: string;
    poItemSlug: string;
    body: WithoutKey<RequestPurchaseTrackingProductionDTO>;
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
