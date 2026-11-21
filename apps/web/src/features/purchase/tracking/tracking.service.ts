import type { ZodType } from "zod";
import { ApiClientError, apiFetch } from "@/lib/api";
import {
    QueryPurchaseTrackingChangeSchema,
    QueryPurchaseTrackingSchema,
    QueryPurchaseTrackingShipmentSchema,
    ResponsePurchaseTrackingArrivalSchema,
    ResponsePurchaseTrackingChangeListSchema,
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingListSchema,
    ResponsePurchaseTrackingProductionSchema,
    ResponsePurchaseTrackingShipmentListSchema,
    ResponsePurchaseTrackingShipmentSchema,
    type QueryPurchaseTrackingChangeDTO,
    type QueryPurchaseTrackingDTO,
    type QueryPurchaseTrackingShipmentDTO,
    type RequestPurchaseTrackingArrivalDTO,
    type RequestPurchaseTrackingProductionDTO,
    type RequestPurchaseTrackingShipmentCreateDTO,
    type RequestPurchaseTrackingShipmentUpdateDTO,
    type ResponsePurchaseTrackingArrivalDTO,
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

/**
 * Identity guard of a read: false once the identity that asked is gone. A guarded read that gets a 401 does not
 * refresh, replay or end the current session (`apiFetch` → `isCurrent`). Reads without a guard keep the standard flow.
 */
export type ReadGuard = () => boolean;

/** One GET. Without a guard or parameters the call is exactly `apiFetch(path)`. */
function read(path: string, searchParams?: QueryParams, guard?: ReadGuard): Promise<unknown> {
    if (searchParams === undefined && guard === undefined) return apiFetch<unknown>(path);
    return apiFetch<unknown>(path, { ...(searchParams ? { searchParams } : {}), ...(guard ? { isCurrent: guard } : {}) });
}

export const list = async (query: QueryPurchaseTrackingDTO, guard?: ReadGuard): Promise<ResponsePurchaseTrackingListDTO> => {
    const parsed = QueryPurchaseTrackingSchema.parse(query);
    const searchParams: QueryParams = {
        tab: parsed.tab,
        category: parsed.category,
        status: parsed.status,
        search: parsed.search,
        page: parsed.page,
        take: parsed.take,
    };
    return readResponse(ResponsePurchaseTrackingListSchema, await read(BASE, searchParams, guard));
};

export const detail = async (poSlug: string, guard?: ReadGuard): Promise<ResponsePurchaseTrackingDetailDTO> =>
    readResponse(ResponsePurchaseTrackingDetailSchema, await read(poPath(poSlug), undefined, guard));

export const shipments = async (
    poSlug: string,
    query: QueryPurchaseTrackingShipmentDTO,
    guard?: ReadGuard,
): Promise<ResponsePurchaseTrackingShipmentListDTO> => {
    const parsed = QueryPurchaseTrackingShipmentSchema.parse(query);
    const response = await read(`${poPath(poSlug)}/shipments`, { page: parsed.page, take: parsed.take }, guard);
    return readResponse(ResponsePurchaseTrackingShipmentListSchema, response);
};

export const shipment = async (poSlug: string, shipmentSlug: string, guard?: ReadGuard): Promise<ResponsePurchaseTrackingShipmentDTO> =>
    readResponse(
        ResponsePurchaseTrackingShipmentSchema,
        await read(`${poPath(poSlug)}/shipments/${encodeURIComponent(shipmentSlug)}`, undefined, guard),
    );

export const changes = async (
    poSlug: string,
    query: QueryPurchaseTrackingChangeDTO,
    guard?: ReadGuard,
): Promise<ResponsePurchaseTrackingChangeListDTO> => {
    const parsed = QueryPurchaseTrackingChangeSchema.parse(query);
    const response = await read(`${poPath(poSlug)}/changes`, { page: parsed.page, take: parsed.take }, guard);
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

/** Tandai Tiba: sets the arrival and creates the QC incoming of the shipment in one command (receipt flow BR2, BR9). */
export const arrival = async (
    poSlug: string,
    shipmentSlug: string,
    body: RequestPurchaseTrackingArrivalDTO,
): Promise<ResponsePurchaseTrackingArrivalDTO> =>
    readResponse(
        ResponsePurchaseTrackingArrivalSchema,
        await apiFetch<unknown>(`${poPath(poSlug)}/shipments/${encodeURIComponent(shipmentSlug)}/arrival`, { method: "POST", json: body }),
    );
