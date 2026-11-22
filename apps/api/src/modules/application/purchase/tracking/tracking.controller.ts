import type { Context } from "hono";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type {
    ParamPurchaseTrackingPoDTO,
    ParamPurchaseTrackingProductionDTO,
    ParamPurchaseTrackingShipmentDTO,
    QueryPurchaseTrackingChangeDTO,
    QueryPurchaseTrackingDTO,
    QueryPurchaseTrackingShipmentDTO,
    RequestPurchaseTrackingArrivalDTO,
    RequestPurchaseTrackingProductionDTO,
    RequestPurchaseTrackingShipmentCreateDTO,
    RequestPurchaseTrackingShipmentUpdateDTO,
} from "./tracking.schema.js";
import * as trackingService from "./tracking.service.js";

type TrackingContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: TrackingContext) => {
    const query = getValidated<QueryPurchaseTrackingDTO>(c, "query");
    return sendSuccess(c, await trackingService.list(query, c.get("user")), 200);
};

export const detailHandler = async (c: TrackingContext) => {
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

export const createShipmentHandler = async (c: TrackingContext) => {
    const { poSlug } = getValidated<ParamPurchaseTrackingPoDTO>(c, "param");
    const body = getValidated<RequestPurchaseTrackingShipmentCreateDTO>(c, "json");
    const { shipment, replayed } = await trackingService.createShipment(poSlug, body, c.get("user"));
    if (replayed) return sendSuccess(c, shipment, 200);
    await logActivity(c, "CREATE", `Created tracking shipment ${shipment.slug} for PO ${poSlug}`);
    return sendSuccess(c, shipment, 201);
};

// Tandai Tiba: 201 on the first arrival, 200 with replayed: true on a replay of the same key (no second activity event).
export const arriveShipmentHandler = async (c: TrackingContext) => {
    const { poSlug, shipmentSlug } = getValidated<ParamPurchaseTrackingShipmentDTO>(c, "param");
    const body = getValidated<RequestPurchaseTrackingArrivalDTO>(c, "json");
    // T26 placeholder: the route still takes a JSON body, so no file arrives and the service answers 400 QC_SJ_DOCUMENT_REQUIRED.
    // T27 replaces the JSON body with the multipart parts and passes the files here.
    const { arrival, replayed } = await trackingService.arriveShipment(poSlug, shipmentSlug, body, c.get("user"), { sj_files: [] });
    if (replayed) return sendSuccess(c, arrival, 200);
    await logActivity(c, "CREATE", `Marked tracking shipment ${arrival.slug} of PO ${poSlug} arrived, QC Incoming ${arrival.qc_incoming.code}`);
    return sendSuccess(c, arrival, 201);
};

export const updateShipmentHandler = async (c: TrackingContext) => {
    const { poSlug, shipmentSlug } = getValidated<ParamPurchaseTrackingShipmentDTO>(c, "param");
    const body = getValidated<RequestPurchaseTrackingShipmentUpdateDTO>(c, "json");
    const { shipment, replayed } = await trackingService.updateShipment(poSlug, shipmentSlug, body, c.get("user"));
    if (!replayed) await logActivity(c, "UPDATE", `Updated tracking shipment ${shipment.slug} for PO ${poSlug}`);
    return sendSuccess(c, shipment, 200);
};
