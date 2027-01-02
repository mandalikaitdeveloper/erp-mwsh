import type { ZodType } from "zod";
import { ApiClientError, apiFetch } from "@/lib/api";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import {
    PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD,
    PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD,
    PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD,
    QueryPurchaseTrackingChangeSchema,
    QueryPurchaseTrackingDeliverySchema,
    QueryPurchaseTrackingEtaHistorySchema,
    QueryPurchaseTrackingProductionItemSchema,
    QueryPurchaseTrackingSchema,
    QueryPurchaseTrackingShipmentSchema,
    ResponsePurchaseTrackingChangeListSchema,
    ResponsePurchaseTrackingDeliveryListSchema,
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingEtaHistoryListSchema,
    ResponsePurchaseTrackingPoEtaResultSchema,
    ResponsePurchaseTrackingProductionItemListSchema,
    ResponsePurchaseTrackingListSchema,
    ResponsePurchaseTrackingBatchDeleteSchema,
    ResponsePurchaseTrackingBatchSchema,
    ResponsePurchaseTrackingProductionSchema,
    ResponsePurchaseTrackingRemarkResultSchema,
    ResponsePurchaseTrackingDestinationWarehouseListSchema,
    ResponsePurchaseTrackingShipmentListSchema,
    ResponsePurchaseTrackingShipmentSchema,
    type QueryPurchaseTrackingChangeDTO,
    type QueryPurchaseTrackingDeliveryDTO,
    type QueryPurchaseTrackingDTO,
    type QueryPurchaseTrackingEtaHistoryDTO,
    type QueryPurchaseTrackingProductionItemDTO,
    type QueryPurchaseTrackingShipmentDTO,
    type RequestPurchaseTrackingBatchCreateDTO,
    type RequestPurchaseTrackingBatchDeleteDTO,
    type RequestPurchaseTrackingBatchUpdateDTO,
    type RequestPurchaseTrackingPoEtaDaysDTO,
    type RequestPurchaseTrackingProductionDTO,
    type RequestPurchaseTrackingRemarkDTO,
    type RequestPurchaseTrackingShipmentCreateDTO,
    type RequestPurchaseTrackingShipmentUpdateDTO,
    type ResponsePurchaseTrackingChangeListDTO,
    type ResponsePurchaseTrackingDeliveryListDTO,
    type ResponsePurchaseTrackingDetailDTO,
    type ResponsePurchaseTrackingEtaHistoryListDTO,
    type ResponsePurchaseTrackingPoEtaResultDTO,
    type ResponsePurchaseTrackingProductionItemListDTO,
    type ResponsePurchaseTrackingListDTO,
    type ResponsePurchaseTrackingBatchDTO,
    type ResponsePurchaseTrackingBatchDeleteDTO,
    type ResponsePurchaseTrackingProductionDTO,
    type ResponsePurchaseTrackingRemarkResultDTO,
    type ResponsePurchaseTrackingDestinationWarehouseListDTO,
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
        tracking_status: parsed.tracking_status,
        indicator: parsed.indicator,
        search: parsed.search,
        page: parsed.page,
        take: parsed.take,
    };
    return readResponse(ResponsePurchaseTrackingListSchema, await read(BASE, searchParams, guard));
};

/** PO Tracking tab `Produksi` (BR23, BR24): outstanding PO items with the totals of every filtered row. */
export const productionItems = async (query: QueryPurchaseTrackingProductionItemDTO, guard?: ReadGuard): Promise<ResponsePurchaseTrackingProductionItemListDTO> => {
    const parsed = QueryPurchaseTrackingProductionItemSchema.parse(query);
    const searchParams: QueryParams = { category: parsed.category, search: parsed.search, page: parsed.page, take: parsed.take };
    return readResponse(ResponsePurchaseTrackingProductionItemListSchema, await read(`${BASE}/production-items`, searchParams, guard));
};

/** PO Delivery (BR25): one row per shipment. */
export const deliveries = async (query: QueryPurchaseTrackingDeliveryDTO, guard?: ReadGuard): Promise<ResponsePurchaseTrackingDeliveryListDTO> => {
    const parsed = QueryPurchaseTrackingDeliverySchema.parse(query);
    const searchParams: QueryParams = { tab: parsed.tab, category: parsed.category, search: parsed.search, page: parsed.page, take: parsed.take };
    return readResponse(ResponsePurchaseTrackingDeliveryListSchema, await read(`${BASE}/deliveries`, searchParams, guard));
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

/** GET /:poSlug/eta-history (PU4 BR7, BR8): ETA entries of the PO and its shipments, oldest first. */
export const etaHistory = async (poSlug: string, query: QueryPurchaseTrackingEtaHistoryDTO, guard?: ReadGuard): Promise<ResponsePurchaseTrackingEtaHistoryListDTO> => {
    const parsed = QueryPurchaseTrackingEtaHistorySchema.parse(query);
    const response = await read(`${poPath(poSlug)}/eta-history`, { page: parsed.page, take: parsed.take }, guard);
    return readResponse(ResponsePurchaseTrackingEtaHistoryListSchema, response);
};

/** PUT /:poSlug/eta: revises the PO ETA (PU4 BR8, BR22). A lost answer is an unknown outcome (FS12). */
export const revisePoEta = async (poSlug: string, body: RequestPurchaseTrackingPoEtaDaysDTO, guard?: ReadGuard): Promise<ResponsePurchaseTrackingPoEtaResultDTO> =>
    readResponse(
        ResponsePurchaseTrackingPoEtaResultSchema,
        await apiFetch<unknown>(`${poPath(poSlug)}/eta`, {
            method: "PUT",
            json: body,
            throwOnUnknownOutcome: true,
            ...(guard ? { isCurrent: guard } : {}),
        }),
    );

/** Active STANDARD warehouses (RM and FG) the shipment sheet offers (shipment-arrival BR3, BR13). Needs no Warehouse key. */
export const destinationWarehouses = async (): Promise<ResponsePurchaseTrackingDestinationWarehouseListDTO> =>
    readResponse(ResponsePurchaseTrackingDestinationWarehouseListSchema, await read(`${BASE}/destination-warehouses`));

export const setProduction = async (
    poSlug: string,
    poItemSlug: string,
    body: RequestPurchaseTrackingProductionDTO,
): Promise<ResponsePurchaseTrackingProductionDTO> =>
    readResponse(
        ResponsePurchaseTrackingProductionSchema,
        await apiFetch<unknown>(`${poPath(poSlug)}/items/${encodeURIComponent(poItemSlug)}/production`, { method: "PUT", json: body }),
    );

// Production batches (production batches plan): add, set the progress of, and remove one batch of a PO item.
const batchPath = (poSlug: string, poItemSlug: string): string => `${poPath(poSlug)}/items/${encodeURIComponent(poItemSlug)}/batches`;

export const createBatch = async (poSlug: string, poItemSlug: string, body: RequestPurchaseTrackingBatchCreateDTO): Promise<ResponsePurchaseTrackingBatchDTO> =>
    readResponse(ResponsePurchaseTrackingBatchSchema, await apiFetch<unknown>(batchPath(poSlug, poItemSlug), { method: "POST", json: body }));

export const setBatch = async (poSlug: string, poItemSlug: string, batchSlug: string, body: RequestPurchaseTrackingBatchUpdateDTO): Promise<ResponsePurchaseTrackingBatchDTO> =>
    readResponse(ResponsePurchaseTrackingBatchSchema, await apiFetch<unknown>(`${batchPath(poSlug, poItemSlug)}/${encodeURIComponent(batchSlug)}`, { method: "PUT", json: body }));

export const deleteBatch = async (poSlug: string, poItemSlug: string, batchSlug: string, body: RequestPurchaseTrackingBatchDeleteDTO): Promise<ResponsePurchaseTrackingBatchDeleteDTO> =>
    readResponse(ResponsePurchaseTrackingBatchDeleteSchema, await apiFetch<unknown>(`${batchPath(poSlug, poItemSlug)}/${encodeURIComponent(batchSlug)}`, { method: "DELETE", json: body }));

/**
 * One multipart request for a shipment save (shipment-arrival api.md → Shipment create and edit): the body as JSON text,
 * then the files of the two areas. A resend of the same input builds the same parts (FS10). The selection id only tells
 * two chosen files apart for the idempotency key; it never goes on the wire.
 */
export type ShipmentSaveInput<T> = {
    payload: T;
    sj_files: readonly QCFileSelection[];
    packing_list_files: readonly QCFileSelection[];
};

function shipmentForm(input: ShipmentSaveInput<unknown>): FormData {
    const formData = new FormData();
    formData.append(PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD, JSON.stringify(input.payload));
    for (const { file } of input.sj_files) formData.append(PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, file);
    for (const { file } of input.packing_list_files) formData.append(PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD, file);
    return formData;
}

export const createShipment = async (
    poSlug: string,
    input: ShipmentSaveInput<RequestPurchaseTrackingShipmentCreateDTO>,
    guard?: ReadGuard,
): Promise<ResponsePurchaseTrackingShipmentDTO> =>
    readResponse(
        ResponsePurchaseTrackingShipmentSchema,
        await apiFetch<unknown>(`${poPath(poSlug)}/shipments`, {
            method: "POST",
            formData: shipmentForm(input),
            throwOnUnknownOutcome: true,
            ...(guard ? { isCurrent: guard } : {}),
        }),
    );

export const updateShipment = async (
    poSlug: string,
    shipmentSlug: string,
    input: ShipmentSaveInput<RequestPurchaseTrackingShipmentUpdateDTO>,
    guard?: ReadGuard,
): Promise<ResponsePurchaseTrackingShipmentDTO> =>
    readResponse(
        ResponsePurchaseTrackingShipmentSchema,
        await apiFetch<unknown>(`${poPath(poSlug)}/shipments/${encodeURIComponent(shipmentSlug)}`, {
            method: "PATCH",
            formData: shipmentForm(input),
            throwOnUnknownOutcome: true,
            ...(guard ? { isCurrent: guard } : {}),
        }),
    );

/** PATCH /:poSlug/remark: replaces the PO remark `Keterangan` (BR21, BR22). */
export const setRemark = async (poSlug: string, body: RequestPurchaseTrackingRemarkDTO, guard?: ReadGuard): Promise<ResponsePurchaseTrackingRemarkResultDTO> =>
    readResponse(
        ResponsePurchaseTrackingRemarkResultSchema,
        await apiFetch<unknown>(`${poPath(poSlug)}/remark`, {
            method: "PATCH",
            json: body,
            throwOnUnknownOutcome: true,
            ...(guard ? { isCurrent: guard } : {}),
        }),
    );
