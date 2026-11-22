import type { Context } from "hono";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { ValidationError } from "../../../../lib/errors.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ArrivalFilesInput } from "../../qc/incoming/internal/incoming-arrival-files.shared.js";
import {
    PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD,
    PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD,
    PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD,
    RequestPurchaseTrackingArrivalSchema,
    type ParamPurchaseTrackingPoDTO,
    type ParamPurchaseTrackingProductionDTO,
    type ParamPurchaseTrackingShipmentDTO,
    type QueryPurchaseTrackingChangeDTO,
    type QueryPurchaseTrackingDTO,
    type QueryPurchaseTrackingShipmentDTO,
    type RequestPurchaseTrackingArrivalDTO,
    type RequestPurchaseTrackingProductionDTO,
    type RequestPurchaseTrackingShipmentCreateDTO,
    type RequestPurchaseTrackingShipmentUpdateDTO,
} from "./tracking.schema.js";
import * as trackingService from "./tracking.service.js";

type TrackingContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: TrackingContext) => {
    const query = getValidated<QueryPurchaseTrackingDTO>(c, "query");
    return sendSuccess(c, await trackingService.list(query, c.get("user")), 200);
};

export const listQcWarehousesHandler = async (c: TrackingContext) =>
    sendSuccess(c, await trackingService.listQcWarehouses(), 200);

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

export const createShipmentHandler = async (c: TrackingContext) => {
    const { poSlug } = getValidated<ParamPurchaseTrackingPoDTO>(c, "param");
    const body = getValidated<RequestPurchaseTrackingShipmentCreateDTO>(c, "json");
    const { shipment, replayed } = await trackingService.createShipment(poSlug, body, c.get("user"));
    if (replayed) return sendSuccess(c, shipment, 200);
    await logActivity(c, "CREATE", `Created tracking shipment ${shipment.slug} for PO ${poSlug}`);
    return sendSuccess(c, shipment, 201);
};

const refuse = (message: string, path: Array<string | number>, statusCode = 400) => new ValidationError(message, [{ path, message }], statusCode);

/** One or many parts of a field as files; a text value in a file part is refused (the service never sees it). */
function filesOf(value: string | File | Array<string | File> | undefined, field: string): File[] {
    const parts = value === undefined ? [] : Array.isArray(value) ? value : [value];
    return parts.map((part, index) => {
        if (!(part instanceof File)) throw refuse("Bagian ini harus berupa file", [field, index]);
        return part;
    });
}

// validate() supports json/query/param only; the multipart parts are parsed here with the shared schema (precedent: the attachment upload).
const KNOWN_ARRIVAL_PARTS: ReadonlySet<string> = new Set([
    PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD,
    PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD,
    PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD,
]);

// A valid payload has 7 short fields (under 1 KB); the cap stops a huge text part before JSON.parse builds an object graph (S22).
const ARRIVAL_PAYLOAD_MAX_CHARS = 16 * 1024;

async function parseArrivalParts(c: TrackingContext): Promise<{ payload: RequestPurchaseTrackingArrivalDTO; files: ArrivalFilesInput }> {
    if (!c.req.header("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
        throw refuse("Permintaan harus multipart/form-data dengan bagian payload dan file Surat Jalan", [PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD]);
    }
    // A broken multipart body (for example a missing boundary) makes parseBody throw; that is a client error, not a 500.
    const parts = await c.req.parseBody({ all: true }).catch(() => {
        throw refuse("Badan multipart tidak valid", [PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD]);
    });
    const unknownPart = Object.keys(parts).find((key) => !KNOWN_ARRIVAL_PARTS.has(key));
    if (unknownPart !== undefined) throw refuse("Bagian tidak dikenal", [unknownPart], 422);
    const payloadText = parts[PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD];
    if (typeof payloadText !== "string") throw refuse("Bagian payload wajib berisi teks JSON", [PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD]);
    if (payloadText.length > ARRIVAL_PAYLOAD_MAX_CHARS) {
        throw refuse("Bagian payload terlalu besar (maksimal 16 KiB)", [PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD], 422);
    }
    let raw: unknown;
    try {
        raw = JSON.parse(payloadText);
    } catch {
        throw refuse("Bagian payload bukan JSON yang valid", [PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD]);
    }
    // The field paths stay as the JSON route answered them, so the form maps each error onto its field.
    const parsed = RequestPurchaseTrackingArrivalSchema.safeParse(raw);
    if (!parsed.success) {
        throw new ValidationError("Data kedatangan tidak valid", parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message })), 422);
    }
    return {
        payload: parsed.data,
        files: {
            sj_files: filesOf(parts[PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD], PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD),
            packing_list_files: filesOf(parts[PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD], PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD),
        },
    };
}

// Tandai Tiba: multipart (AC17). 201 on the first arrival, 200 with replayed: true on a replay of the same key (no second activity event).
export const arriveShipmentHandler = async (c: TrackingContext) => {
    const { poSlug, shipmentSlug } = getValidated<ParamPurchaseTrackingShipmentDTO>(c, "param");
    await trackingService.assertArrivalAllowed(poSlug, c.get("user"));
    const { payload, files } = await parseArrivalParts(c);
    const { arrival, replayed } = await trackingService.arriveShipment(poSlug, shipmentSlug, payload, c.get("user"), files);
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
