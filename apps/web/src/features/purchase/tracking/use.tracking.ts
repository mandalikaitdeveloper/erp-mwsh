import { useCallback, useRef } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { purchaseTrackingKeys, trackingQueries } from "./tracking.queries";
import * as trackingService from "./tracking.service";

/* ─── READ ──────────────────────────────────────────────────────────────── */

export const useTrackingList = (query: QueryPurchaseTrackingDTO) => useQuery(trackingQueries.list(query));

export const useTrackingDetail = (poSlug: string) => useQuery(trackingQueries.detail(poSlug));

export const useTrackingShipments = (poSlug: string, query: QueryPurchaseTrackingShipmentDTO) =>
    useQuery(trackingQueries.shipments(poSlug, query));

/** Reads one shipment. Without a slug (new shipment mode) the query stays idle. */
export const useTrackingShipment = (poSlug: string, shipmentSlug: string | undefined) =>
    useQuery({
        queryKey: purchaseTrackingKeys.shipment(poSlug, shipmentSlug ?? ""),
        queryFn: shipmentSlug === undefined ? skipToken : () => trackingService.shipment(poSlug, shipmentSlug),
    });

export const useTrackingChanges = (poSlug: string, query: QueryPurchaseTrackingChangeDTO) =>
    useQuery(trackingQueries.changes(poSlug, query));

/** Reload action for the stale-save message: refetches every tracking query. */
export function useRefreshTracking(): () => Promise<void> {
    const queryClient = useQueryClient();
    return useCallback(() => queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all" }), [queryClient]);
}

/* ─── WRITE ─────────────────────────────────────────────────────────────── */

/**
 * One command key per form open. A retry of the same payload (also after a network error) reuses the key.
 * A changed payload, a success, or an `IDEMPOTENCY_CONFLICT` renews it.
 */
function useCommandKey() {
    const keyRef = useRef<string>(crypto.randomUUID());
    const payloadRef = useRef<string | null>(null);
    const reset = useCallback(() => {
        keyRef.current = crypto.randomUUID();
        payloadRef.current = null;
    }, []);
    const keyFor = useCallback((payload: unknown): string => {
        const serialized = JSON.stringify(payload);
        if (payloadRef.current !== null && payloadRef.current !== serialized) keyRef.current = crypto.randomUUID();
        payloadRef.current = serialized;
        return keyRef.current;
    }, []);
    const onError = useCallback(
        (error: ApiClientError) => {
            if (error.status === 409 && apiErrorCode(error) === PURCHASE_TRACKING_ERROR_CODE.IDEMPOTENCY_CONFLICT) reset();
        },
        [reset],
    );
    return { keyFor, reset, onError };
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
 * input until the user reloads through `useRefreshTracking` or closes the form.
 */
export function useFormTrackingProduction() {
    const queryClient = useQueryClient();
    const command = useCommandKey();
    return useMutation<ResponsePurchaseTrackingProductionDTO, ApiClientError, TrackingProductionVariables>({
        mutationFn: ({ poSlug, poItemSlug, body }) =>
            trackingService.setProduction(poSlug, poItemSlug, { ...body, idempotency_key: command.keyFor({ poSlug, poItemSlug, body }) }),
        onSuccess: () => {
            command.reset();
            void queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all" });
        },
        onError: command.onError,
    });
}

/** Shipment create and update, each with its own command key. */
export function useFormTrackingShipment() {
    const queryClient = useQueryClient();
    const createCommand = useCommandKey();
    const updateCommand = useCommandKey();
    const invalidate = () => queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all" });

    const create = useMutation<ResponsePurchaseTrackingShipmentDTO, ApiClientError, TrackingShipmentCreateVariables>({
        mutationFn: ({ poSlug, body }) =>
            trackingService.createShipment(poSlug, { ...body, idempotency_key: createCommand.keyFor({ poSlug, body }) }),
        onSuccess: () => {
            createCommand.reset();
            void invalidate();
        },
        onError: createCommand.onError,
    });
    const update = useMutation<ResponsePurchaseTrackingShipmentDTO, ApiClientError, TrackingShipmentUpdateVariables>({
        mutationFn: ({ poSlug, shipmentSlug, body }) =>
            trackingService.updateShipment(poSlug, shipmentSlug, {
                ...body,
                idempotency_key: updateCommand.keyFor({ poSlug, shipmentSlug, body }),
            }),
        onSuccess: () => {
            updateCommand.reset();
            void invalidate();
        },
        onError: updateCommand.onError,
    });

    return { create, update };
}
