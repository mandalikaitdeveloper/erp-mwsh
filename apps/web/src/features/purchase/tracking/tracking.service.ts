import type { ZodType } from "zod";
import { ApiClientError, apiFetch } from "@/lib/api";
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

export const INVALID_RESPONSE_MESSAGE = "Respons server tidak dapat dibaca. Muat ulang halaman atau hubungi administrator.";

/** A response that breaks the contract is a generic API error. Validation details stay out of the UI. */
function readResponse<T>(schema: ZodType<T>, response: unknown): T {
    const parsed = schema.safeParse(response);
    if (!parsed.success) throw new ApiClientError(500, INVALID_RESPONSE_MESSAGE);
    return parsed.data;
}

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
    return readResponse(ResponsePurchaseTrackingListSchema, await apiFetch<unknown>(BASE, { searchParams }));
};

export const detail = async (poSlug: string): Promise<ResponsePurchaseTrackingDetailDTO> =>
    readResponse(ResponsePurchaseTrackingDetailSchema, await apiFetch<unknown>(poPath(poSlug)));

export const shipments = async (
    poSlug: string,
    query: QueryPurchaseTrackingShipmentDTO,
): Promise<ResponsePurchaseTrackingShipmentListDTO> => {
    const parsed = QueryPurchaseTrackingShipmentSchema.parse(query);
    const response = await apiFetch<unknown>(`${poPath(poSlug)}/shipments`, { searchParams: { page: parsed.page, take: parsed.take } });
    return readResponse(ResponsePurchaseTrackingShipmentListSchema, response);
};

export const shipment = async (poSlug: string, shipmentSlug: string): Promise<ResponsePurchaseTrackingShipmentDTO> =>
    readResponse(
        ResponsePurchaseTrackingShipmentSchema,
        await apiFetch<unknown>(`${poPath(poSlug)}/shipments/${encodeURIComponent(shipmentSlug)}`),
    );

export const changes = async (
    poSlug: string,
    query: QueryPurchaseTrackingChangeDTO,
): Promise<ResponsePurchaseTrackingChangeListDTO> => {
    const parsed = QueryPurchaseTrackingChangeSchema.parse(query);
    const response = await apiFetch<unknown>(`${poPath(poSlug)}/changes`, { searchParams: { page: parsed.page, take: parsed.take } });
    return readResponse(ResponsePurchaseTrackingChangeListSchema, response);
};

export const setProduction = async (
    poSlug: string,
    poItemSlug: string,
    body: RequestPurchaseTrackingProductionDTO,
): Promise<ResponsePurchaseTrackingProductionDTO> =>
    readResponse(
        ResponsePurchaseTrackingProductionSchema,
        await apiFetch<unknown>(`${poPath(poSlug)}/items/${encodeURIComponent(poItemSlug)}/production`, { method: "PUT", json: body }),
    );

export const createShipment = async (
    poSlug: string,
    body: RequestPurchaseTrackingShipmentCreateDTO,
): Promise<ResponsePurchaseTrackingShipmentDTO> =>
    readResponse(ResponsePurchaseTrackingShipmentSchema, await apiFetch<unknown>(`${poPath(poSlug)}/shipments`, { method: "POST", json: body }));

export const updateShipment = async (
    poSlug: string,
    shipmentSlug: string,
    body: RequestPurchaseTrackingShipmentUpdateDTO,
): Promise<ResponsePurchaseTrackingShipmentDTO> =>
    readResponse(
        ResponsePurchaseTrackingShipmentSchema,
        await apiFetch<unknown>(`${poPath(poSlug)}/shipments/${encodeURIComponent(shipmentSlug)}`, { method: "PATCH", json: body }),
    );
