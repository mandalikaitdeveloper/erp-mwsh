import type { Context, Next } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { z } from "zod";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { ForbiddenError } from "../../../../lib/errors.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ArrivalFilesInput } from "../../qc/incoming/internal/incoming-arrival-files.shared.js";
import { filesOf, readMultipartPayload } from "../../qc/incoming/internal/incoming-multipart.shared.js";
import {
    PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD,
    PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD,
    PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD,
    RequestPurchaseTrackingShipmentCreateSchema,
    RequestPurchaseTrackingShipmentUpdateSchema,
    type ParamPurchaseTrackingBatchDTO,
    type ParamPurchaseTrackingPoDTO,
    type ParamPurchaseTrackingProductionDTO,
    type ParamPurchaseTrackingShipmentDTO,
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
    type ResponsePurchaseTrackingShipmentDTO,
} from "./tracking.schema.js";
import * as trackingService from "./tracking.service.js";

type TrackingContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: TrackingContext) => {
    const query = getValidated<QueryPurchaseTrackingDTO>(c, "query");
    return sendSuccess(c, await trackingService.list(query, c.get("user")), 200);
};

export const listDeliveriesHandler = async (c: TrackingContext) => {
    const query = getValidated<QueryPurchaseTrackingDeliveryDTO>(c, "query");
    return sendSuccess(c, await trackingService.listDeliveries(query, c.get("user")), 200);
};

export const listProductionItemsHandler =async (c: TrackingContext) => {
    const query = getValidated<QueryPurchaseTrackingProductionItemDTO>(c, "query");
    return sendSuccess(c, await trackingService.listProductionItems(query, c.get("user")), 200);
};

export const listDestinationWarehousesHandler =async (c: TrackingContext) =>
    sendSuccess(c, await trackingService.listDestinationWarehouses(), 200);

export const detailHandler =async (c: TrackingContext) => {
    const { poSlug } = getValidated<ParamPurchaseTrackingPoDTO>(c, "param");
    return sendSuccess(c, await trackingService.detail(poSlug, c.get("user")), 200);
};

export const listShipmentsHandler = async (c: TrackingContext) => {
    const { poSlug } = getValidated<ParamPurchaseTrackingPoDTO>(c, "param");
    const query = getValidated<QueryPurchaseTrackingShipmentDTO>(c, "query");
    return sendSuccess(c, await trackingService.listShipments(poSlug, query, c.get("user")), 200);
};

export const shipmentHandler = async (c: TrackingContext) => {
    const { poSlug, shipmentSlug } = getValidated<ParamPurchaseTrackingShipmentDTO>(c, "param");
    return sendSuccess(c, await trackingService.getShipment(poSlug, shipmentSlug, c.get("user")), 200);
};

export const listChangesHandler = async (c: TrackingContext) => {
    const { poSlug } = getValidated<ParamPurchaseTrackingPoDTO>(c, "param");
    const query = getValidated<QueryPurchaseTrackingChangeDTO>(c, "query");
    return sendSuccess(c, await trackingService.listChanges(poSlug, query, c.get("user")), 200);
};

// The activity event stays minimal: notes, references and before/after values live in the restricted change journal.
// A replay returns the first result and writes no second event.
export const setProductionHandler = async (c: TrackingContext) => {
    const { poSlug, poItemSlug } = getValidated<ParamPurchaseTrackingProductionDTO>(c, "param");
    const body = getValidated<RequestPurchaseTrackingProductionDTO>(c, "json");
    const { production, replayed } = await trackingService.setProduction(poSlug, poItemSlug, body, c.get("user"));
    if (!replayed) await logActivity(c, "UPDATE", `Set tracking production of PO ${poSlug} item ${poItemSlug}: ${production.stage}`);
    return sendSuccess(c, production, 200);
};

// Production batches (PB-BR1 to PB-BR12). Same rule as production: a replay returns the first result and writes no second event.
export const createBatchHandler = async (c: TrackingContext) => {
    const { poSlug, poItemSlug } = getValidated<ParamPurchaseTrackingProductionDTO>(c, "param");
    const body = getValidated<RequestPurchaseTrackingBatchCreateDTO>(c, "json");
    const { batch, replayed } = await trackingService.createBatch(poSlug, poItemSlug, body, c.get("user"));
    if (!replayed) await logActivity(c, "CREATE", `Add tracking batch ${batch.batch_no} of PO ${poSlug} item ${poItemSlug}`);
    return sendSuccess(c, batch, 201);
};

export const setBatchHandler = async (c: TrackingContext) => {
    const { poSlug, poItemSlug, batchSlug } = getValidated<ParamPurchaseTrackingBatchDTO>(c, "param");
    const body = getValidated<RequestPurchaseTrackingBatchUpdateDTO>(c, "json");
    const { batch, replayed } = await trackingService.setBatch(poSlug, poItemSlug, batchSlug, body, c.get("user"));
    if (!replayed) await logActivity(c, "UPDATE", `Set tracking batch ${batch.batch_no} of PO ${poSlug} item ${poItemSlug}: ${batch.stage}`);
    return sendSuccess(c, batch, 200);
};

export const deleteBatchHandler = async (c: TrackingContext) => {
    const { poSlug, poItemSlug, batchSlug } = getValidated<ParamPurchaseTrackingBatchDTO>(c, "param");
    const body = getValidated<RequestPurchaseTrackingBatchDeleteDTO>(c, "json");
    const { removed, replayed } = await trackingService.deleteBatch(poSlug, poItemSlug, batchSlug, body, c.get("user"));
    if (!replayed) await logActivity(c, "DELETE", `Remove tracking batch ${removed.batch_no} of PO ${poSlug} item ${poItemSlug}`);
    return sendSuccess(c, removed, 200);
};

// PATCH /:poSlug/remark (BR21). The activity event names the PO only; the old and new text live in the change journal (X8).
export const setRemarkHandler = async (c: TrackingContext) => {
    const { poSlug } = getValidated<ParamPurchaseTrackingPoDTO>(c, "param");
    const body = getValidated<RequestPurchaseTrackingRemarkDTO>(c, "json");
    const { remark, replayed } = await trackingService.setRemark(poSlug, body, c.get("user"));
    if (replayed) return sendSuccess(c, { remark, replayed: true }, 200);
    await logActivity(c, "UPDATE", `Set tracking remark of PO ${poSlug}`);
    return sendSuccess(c, { remark }, 200);
};

// GET /:poSlug/eta-history (PU4 BR7, BR8, BR21).
export const listEtaHistoryHandler = async (c: TrackingContext) => {
    const { poSlug } = getValidated<ParamPurchaseTrackingPoDTO>(c, "param");
    const query = getValidated<QueryPurchaseTrackingEtaHistoryDTO>(c, "query");
    return sendSuccess(c, await trackingService.listEtaHistory(poSlug, query, c.get("user")), 200);
};

// PUT /:poSlug/eta (PU4 BR8, BR22). The activity event names the PO only; the dates and the reason live in the change journal.
// A replay returns the first result and writes no second event.
export const revisePoEtaHandler = async (c: TrackingContext) => {
    const { poSlug } = getValidated<ParamPurchaseTrackingPoDTO>(c, "param");
    const body = getValidated<RequestPurchaseTrackingPoEtaDaysDTO>(c, "json");
    const { eta, replayed } = await trackingService.revisePoEta(poSlug, body, c.get("user"));
    if (replayed) return sendSuccess(c, { eta, replayed: true }, 200);
    await logActivity(c, "UPDATE", `Revised tracking PO ETA of PO ${poSlug}`);
    return sendSuccess(c, { eta }, 200);
};

// The shipment save is multipart (shipment-arrival api.md): `payload` (JSON, at most 64 KiB), `sj_files`, `packing_list_files`.
const SHIPMENT_PAYLOAD_MAX_BYTES = 64 * 1024;

// A request without a file is small: the payload cap plus the multipart framing. A larger body can carry files, so the upload
// grants are checked before the body is read (BE-SEC-01, S22). A body without a size (chunked) is read up to the same cap for a
// caller without the grants, and refused with the same 403 above it. The command repeats the grants and stays the authority.
const SHIPMENT_FILELESS_MAX_BODY_BYTES = SHIPMENT_PAYLOAD_MAX_BYTES + 16 * 1024;

export const shipmentUploadGuard = async (c: TrackingContext, next: Next) => {
    const sized = c.req.header("content-length") !== undefined && c.req.header("transfer-encoding") === undefined;
    if (sized && Number(c.req.header("content-length")) <= SHIPMENT_FILELESS_MAX_BODY_BYTES) return next();
    const { poSlug } = getValidated<ParamPurchaseTrackingPoDTO>(c, "param");
    try {
        await trackingService.assertShipmentUploadAccess(poSlug, c.get("user"));
    } catch (error) {
        if (sized || !(error instanceof ForbiddenError)) throw error;
        return bodyLimit({ maxSize: SHIPMENT_FILELESS_MAX_BODY_BYTES, onError: () => { throw error; } })(c, next);
    }
    return next();
};

async function parseShipmentParts<T>(c: TrackingContext, schema: z.ZodType<T>): Promise<{ payload: T; files: ArrivalFilesInput }> {
    const { payload, parts } = await readMultipartPayload(c, {
        payloadField: PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD,
        knownParts: [PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD],
        schema,
        invalidMessage: "Data pengiriman tidak valid",
        payloadMaxBytes: SHIPMENT_PAYLOAD_MAX_BYTES,
    });
    return {
        payload,
        files: {
            sj_files: filesOf(parts[PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD], PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD),
            packing_list_files: filesOf(parts[PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD], PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD),
        },
    };
}

const incomingSuffix = (shipment: ResponsePurchaseTrackingShipmentDTO): string =>
    shipment.incoming_created && shipment.qc_incoming ? `, created QC Incoming ${shipment.qc_incoming.code}` : "";

export const createShipmentHandler = async (c: TrackingContext) => {
    const { poSlug } = getValidated<ParamPurchaseTrackingPoDTO>(c, "param");
    const { payload, files } = await parseShipmentParts<RequestPurchaseTrackingShipmentCreateDTO>(c, RequestPurchaseTrackingShipmentCreateSchema);
    const { shipment, replayed } = await trackingService.createShipment(poSlug, payload, c.get("user"), undefined, files);
    if (replayed) return sendSuccess(c, shipment, 200);
    await logActivity(c, "CREATE", `Created tracking shipment ${shipment.slug} for PO ${poSlug}${incomingSuffix(shipment)}`);
    return sendSuccess(c, shipment, 201);
};

export const updateShipmentHandler = async (c: TrackingContext) => {
    const { poSlug, shipmentSlug } = getValidated<ParamPurchaseTrackingShipmentDTO>(c, "param");
    const { payload, files } = await parseShipmentParts<RequestPurchaseTrackingShipmentUpdateDTO>(c, RequestPurchaseTrackingShipmentUpdateSchema);
    const { shipment, replayed, changed } = await trackingService.updateShipment(poSlug, shipmentSlug, payload, c.get("user"), undefined, files);
    // A save that changed nothing wrote no journal row, so it writes no activity row either (BE-SEC-03).
    if (!replayed && changed) await logActivity(c, "UPDATE", `Updated tracking shipment ${shipment.slug} for PO ${poSlug}${incomingSuffix(shipment)}`);
    return sendSuccess(c, shipment, 200);
};
