import { apiFetch } from "@/lib/api";
import {
    QueryPurchaseTrackingChangeSchema,
    QueryPurchaseTrackingSchema,
    QueryPurchaseTrackingShipmentSchema,
    ResponsePurchaseTrackingChangeListSchema,
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingListSchema,
    ResponsePurchaseTrackingProductionSchema,
    ResponsePurchaseTrackingShipmentListSchema,
    ResponsePurchaseTrackingShipmentSchema,
    type QueryPurchaseTrackingChangeDTO,
    type QueryPurchaseTrackingDTO,
    type QueryPurchaseTrackingShipmentDTO,
    type RequestPurchaseTrackingProductionDTO,
    type RequestPurchaseTrackingShipmentCreateDTO,
    type RequestPurchaseTrackingShipmentUpdateDTO,
    type ResponsePurchaseTrackingChangeListDTO,
    type ResponsePurchaseTrackingDetailDTO,
    type ResponsePurchaseTrackingListDTO,
    type ResponsePurchaseTrackingProductionDTO,
    type ResponsePurchaseTrackingShipmentDTO,
    type ResponsePurchaseTrackingShipmentListDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";

const BASE = "/purchase/tracking";
const poPath = (poSlug: string): string => `${BASE}/${encodeURIComponent(poSlug)}`;

type QueryParams = Record<string, string | number | boolean | null | undefined>;

export const list = async (query: QueryPurchaseTrackingDTO): Promise<ResponsePurchaseTrackingListDTO> => {
    const parsed = QueryPurchaseTrackingSchema.parse(query);
    const searchParams: QueryParams = {
        tab: parsed.tab,
        category: parsed.category,
        status: parsed.status,
        search: parsed.search,
        page: parsed.page,
        take: parsed.take,
    };
    return apiFetch<ResponsePurchaseTrackingListDTO>(BASE, { searchParams }).then((response) =>
        ResponsePurchaseTrackingListSchema.parse(response),
    );
};

export const detail = (poSlug: string): Promise<ResponsePurchaseTrackingDetailDTO> =>
    apiFetch<ResponsePurchaseTrackingDetailDTO>(poPath(poSlug)).then((response) =>
        ResponsePurchaseTrackingDetailSchema.parse(response),
    );

export const shipments = async (
    poSlug: string,
    query: QueryPurchaseTrackingShipmentDTO,
): Promise<ResponsePurchaseTrackingShipmentListDTO> => {
    const parsed = QueryPurchaseTrackingShipmentSchema.parse(query);
    return apiFetch<ResponsePurchaseTrackingShipmentListDTO>(`${poPath(poSlug)}/shipments`, {
        searchParams: { page: parsed.page, take: parsed.take },
    }).then((response) => ResponsePurchaseTrackingShipmentListSchema.parse(response));
};

export const shipment = (poSlug: string, shipmentSlug: string): Promise<ResponsePurchaseTrackingShipmentDTO> =>
    apiFetch<ResponsePurchaseTrackingShipmentDTO>(`${poPath(poSlug)}/shipments/${encodeURIComponent(shipmentSlug)}`).then(
        (response) => ResponsePurchaseTrackingShipmentSchema.parse(response),
    );

export const changes = async (
    poSlug: string,
    query: QueryPurchaseTrackingChangeDTO,
): Promise<ResponsePurchaseTrackingChangeListDTO> => {
    const parsed = QueryPurchaseTrackingChangeSchema.parse(query);
    return apiFetch<ResponsePurchaseTrackingChangeListDTO>(`${poPath(poSlug)}/changes`, {
        searchParams: { page: parsed.page, take: parsed.take },
    }).then((response) => ResponsePurchaseTrackingChangeListSchema.parse(response));
};

export const setProduction = (
    poSlug: string,
    poItemSlug: string,
    body: RequestPurchaseTrackingProductionDTO,
): Promise<ResponsePurchaseTrackingProductionDTO> =>
    apiFetch<ResponsePurchaseTrackingProductionDTO>(`${poPath(poSlug)}/items/${encodeURIComponent(poItemSlug)}/production`, {
        method: "PUT",
        json: body,
    }).then((response) => ResponsePurchaseTrackingProductionSchema.parse(response));

export const createShipment = (
    poSlug: string,
    body: RequestPurchaseTrackingShipmentCreateDTO,
): Promise<ResponsePurchaseTrackingShipmentDTO> =>
    apiFetch<ResponsePurchaseTrackingShipmentDTO>(`${poPath(poSlug)}/shipments`, { method: "POST", json: body }).then(
        (response) => ResponsePurchaseTrackingShipmentSchema.parse(response),
    );

export const updateShipment = (
    poSlug: string,
    shipmentSlug: string,
    body: RequestPurchaseTrackingShipmentUpdateDTO,
): Promise<ResponsePurchaseTrackingShipmentDTO> =>
    apiFetch<ResponsePurchaseTrackingShipmentDTO>(`${poPath(poSlug)}/shipments/${encodeURIComponent(shipmentSlug)}`, {
        method: "PATCH",
        json: body,
    }).then((response) => ResponsePurchaseTrackingShipmentSchema.parse(response));
