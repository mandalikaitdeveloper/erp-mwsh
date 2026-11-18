import type { Context, TypedResponse } from "hono";
import type { JSONParsed } from "hono/utils/types";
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
    RequestPurchaseTrackingProductionDTO,
    RequestPurchaseTrackingShipmentCreateDTO,
    RequestPurchaseTrackingShipmentUpdateDTO,
} from "./tracking.schema.js";
import * as trackingService from "./tracking.service.js";

type TrackingContext = Context<{ Variables: { user: RequestUser } }>;

// `sendSuccess` returns a plain Response, which drops the DTO and the status from the typed RPC client (`AppType`).
// This wrapper still writes the response through `sendSuccess` (same envelope and status on the wire) and only restates
// that envelope as a TypedResponse: the success data (dates as JSON strings) and the literal status. It is scoped to
// the tracking controller; `sendSuccess` and the other controllers are unchanged.
type Reply<T, S extends 200 | 201> = Response & TypedResponse<{ status: "success"; data: JSONParsed<T> }, S, "json">;
const reply = <T, S extends 200 | 201>(c: TrackingContext, data: T, status: S): Reply<T, S> =>
    sendSuccess(c, data, status) as Reply<T, S>;

export const listHandler = async (c: TrackingContext) => {
    const query = getValidated<QueryPurchaseTrackingDTO>(c, "query");
    return reply(c, await trackingService.list(query, c.get("user")), 200);
};

export const detailHandler = async (c: TrackingContext) => {
    const { poSlug } = getValidated<ParamPurchaseTrackingPoDTO>(c, "param");
    return reply(c, await trackingService.detail(poSlug, c.get("user")), 200);
};

export const listShipmentsHandler = async (c: TrackingContext) => {
    const { poSlug } = getValidated<ParamPurchaseTrackingPoDTO>(c, "param");
    const query = getValidated<QueryPurchaseTrackingShipmentDTO>(c, "query");
    return reply(c, await trackingService.listShipments(poSlug, query, c.get("user")), 200);
};

export const shipmentHandler = async (c: TrackingContext) => {
    const { poSlug, shipmentSlug } = getValidated<ParamPurchaseTrackingShipmentDTO>(c, "param");
    return reply(c, await trackingService.getShipment(poSlug, shipmentSlug, c.get("user")), 200);
};

export const listChangesHandler = async (c: TrackingContext) => {
    const { poSlug } = getValidated<ParamPurchaseTrackingPoDTO>(c, "param");
    const query = getValidated<QueryPurchaseTrackingChangeDTO>(c, "query");
    return reply(c, await trackingService.listChanges(poSlug, query, c.get("user")), 200);
};

// The activity event stays minimal: notes, references and before/after values live in the restricted change journal.
// A replay returns the first result and writes no second event.
export const setProductionHandler = async (c: TrackingContext) => {
    const { poSlug, poItemSlug } = getValidated<ParamPurchaseTrackingProductionDTO>(c, "param");
    const body = getValidated<RequestPurchaseTrackingProductionDTO>(c, "json");
    const { production, replayed } = await trackingService.setProduction(poSlug, poItemSlug, body, c.get("user"));
    if (!replayed) await logActivity(c, "UPDATE", `Set tracking production of PO ${poSlug} item ${poItemSlug}: ${production.stage}`);
    return reply(c, production, 200);
};

export const createShipmentHandler = async (c: TrackingContext) => {
    const { poSlug } = getValidated<ParamPurchaseTrackingPoDTO>(c, "param");
    const body = getValidated<RequestPurchaseTrackingShipmentCreateDTO>(c, "json");
    const { shipment, replayed } = await trackingService.createShipment(poSlug, body, c.get("user"));
    if (replayed) return reply(c, shipment, 200);
    await logActivity(c, "CREATE", `Created tracking shipment ${shipment.slug} for PO ${poSlug}`);
    return reply(c, shipment, 201);
};

export const updateShipmentHandler = async (c: TrackingContext) => {
    const { poSlug, shipmentSlug } = getValidated<ParamPurchaseTrackingShipmentDTO>(c, "param");
    const body = getValidated<RequestPurchaseTrackingShipmentUpdateDTO>(c, "json");
    const { shipment, replayed } = await trackingService.updateShipment(poSlug, shipmentSlug, body, c.get("user"));
    if (!replayed) await logActivity(c, "UPDATE", `Updated tracking shipment ${shipment.slug} for PO ${poSlug}`);
    return reply(c, shipment, 200);
};
