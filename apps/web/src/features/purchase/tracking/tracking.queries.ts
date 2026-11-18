import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type {
    QueryPurchaseTrackingChangeDTO,
    QueryPurchaseTrackingDTO,
    QueryPurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import * as trackingService from "./tracking.service";

export const purchaseTrackingKeys = {
    all: ["purchase-tracking"] as const,
    list: (query: QueryPurchaseTrackingDTO) => [...purchaseTrackingKeys.all, "list", query] as const,
    detail: (poSlug: string) => [...purchaseTrackingKeys.all, "detail", poSlug] as const,
    shipments: (poSlug: string, query: QueryPurchaseTrackingShipmentDTO) =>
        [...purchaseTrackingKeys.all, "shipments", poSlug, query] as const,
    shipment: (poSlug: string, shipmentSlug: string) => [...purchaseTrackingKeys.all, "shipment", poSlug, shipmentSlug] as const,
    changes: (poSlug: string, query: QueryPurchaseTrackingChangeDTO) =>
        [...purchaseTrackingKeys.all, "changes", poSlug, query] as const,
};

export const trackingQueries = {
    list: (query: QueryPurchaseTrackingDTO) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.list(query),
            queryFn: () => trackingService.list(query),
            placeholderData: keepPreviousData,
        }),
    detail: (poSlug: string) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.detail(poSlug),
            queryFn: () => trackingService.detail(poSlug),
        }),
    shipments: (poSlug: string, query: QueryPurchaseTrackingShipmentDTO) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.shipments(poSlug, query),
            queryFn: () => trackingService.shipments(poSlug, query),
            placeholderData: keepPreviousData,
        }),
    shipment: (poSlug: string, shipmentSlug: string) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.shipment(poSlug, shipmentSlug),
            queryFn: () => trackingService.shipment(poSlug, shipmentSlug),
        }),
    changes: (poSlug: string, query: QueryPurchaseTrackingChangeDTO) =>
        queryOptions({
            queryKey: purchaseTrackingKeys.changes(poSlug, query),
            queryFn: () => trackingService.changes(poSlug, query),
            placeholderData: keepPreviousData,
        }),
};
