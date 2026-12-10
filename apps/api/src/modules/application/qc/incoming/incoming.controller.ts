import type { Context } from "hono";
import { QC_INCOMING_RECEIVE_PAYLOAD_FIELD, QC_INCOMING_RECEIVE_SJ_FILES_FIELD } from "@erp/shared/qc/incoming/incoming.schema";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { ConflictError } from "../../../../lib/errors.js";
import { withoutControlChars } from "../../../../lib/log-text.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { filesOf, readMultipartPayload } from "./internal/incoming-multipart.shared.js";
import { ReceiveIncomingPayloadSchema } from "./internal/incoming-receive.shared.js";
import {
    type ParamQCIncomingDTO,
    type QueryQCIncomingDTO,
    type QueryQCIncomingSamplingPlansDTO,
} from "./incoming.schema.js";
import * as incomingService from "./incoming.service.js";

type QCContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: QCContext) => {
    const query = getValidated<QueryQCIncomingDTO>(c, "query");
    return sendSuccess(c, await incomingService.list(query, c.get("user")), 200);
};

// FS01-B1: Terima Fisik destinations (BR14). The route guard is qc:incoming:receive.
export const listDestinationWarehousesHandler = async (c: QCContext) =>
    sendSuccess(c, await incomingService.listDestinationWarehouses(), 200);

export const detailHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    return sendSuccess(c, await incomingService.detail(slug, c.get("user")), 200);
};

// sampling-standard-simplify BR12: the plans of one PUBLISHED version for the version choice of "Keputusan Kualitas".
export const samplingPlansHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const query = getValidated<QueryQCIncomingSamplingPlansDTO>(c, "query");
    return sendSuccess(c, await incomingService.samplingPlans(slug, query, c.get("user")), 200);
};

// Receipt flow BR12, AB5: an arrival starts from a Tracking shipment ("Tandai Tiba"). This route stays only to refuse
// a stale browser tab or an old bundle. `incomingService.create` stays for the LEGACY fixtures of the QC suites.
// The refused attempt is logged, so a stale client shows in the activity log (R002).
export const createHandler = async (c: QCContext): Promise<never> => {
    const body = getValidated<incomingService.CreateIncomingInput>(c, "json");
    await logActivity(c, "CREATE", `Refused QC Incoming create for PO ${body.po_slug}, SJ ${withoutControlChars(body.sj_number)}: arrival starts from Tracking`);
    throw new ConflictError("Kedatangan dicatat dari pengiriman di PO Tracking (Tandai Tiba)", "ARRIVAL_VIA_TRACKING");
};

export const updateHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const body = getValidated<incomingService.UpdateIncomingInput>(c, "json");
    const { incoming, replayed } = await incomingService.update(slug, body, c.get("user"));
    if (!replayed) await logActivity(c, "UPDATE", `Updated QC Incoming ${incoming.incoming_number} (${incoming.slug})`);
    return sendSuccess(c, { ...incoming, replayed }, 200);
};

export const cancelHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const body = getValidated<incomingService.CancelIncomingInput>(c, "json");
    const { incoming, replayed } = await incomingService.cancel(slug, body, c.get("user"));
    if (!replayed) await logActivity(c, "UPDATE", `Cancelled QC Incoming ${incoming.incoming_number} (${incoming.slug}): ${body.reason}`);
    return sendSuccess(c, { ...incoming, replayed }, 200);
};

// T26: the receive is multipart (api.md → Receive request). Part `payload` holds the JSON fields; `sj_files` holds the new files.
export const receiveHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const { payload, parts } = await readMultipartPayload(c, {
        payloadField: QC_INCOMING_RECEIVE_PAYLOAD_FIELD,
        knownParts: [QC_INCOMING_RECEIVE_SJ_FILES_FIELD],
        schema: ReceiveIncomingPayloadSchema,
        invalidMessage: "Data penerimaan tidak valid",
    });
    const sjFiles = filesOf(parts[QC_INCOMING_RECEIVE_SJ_FILES_FIELD], QC_INCOMING_RECEIVE_SJ_FILES_FIELD);
    const { incoming, replayed } = await incomingService.receive(slug, { ...payload, sj_files: sjFiles }, c.get("user"));
    if (replayed) return sendSuccess(c, { ...incoming, replayed }, 200);
    await logActivity(c, "CREATE",
        `Received QC Incoming ${incoming.incoming_number} (${incoming.slug}) into HOLD, receipt ${incoming.receipt?.receipt_number ?? "-"}, SJ ${withoutControlChars(incoming.sj_number ?? "-")}`);
    return sendSuccess(c, { ...incoming, replayed }, 201);
};

export const countHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const body = getValidated<incomingService.CountIncomingInput>(c, "json");
    const { incoming, replayed } = await incomingService.recordCounts(slug, body, c.get("user"));
    if (replayed) return sendSuccess(c, { ...incoming, replayed }, 200);
    await logActivity(c, "CREATE", `Counted QC Incoming ${incoming.incoming_number} (${incoming.slug}): ${body.count_items.length} lot`);
    return sendSuccess(c, { ...incoming, replayed }, 201);
};

export const correctionHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const body = getValidated<incomingService.CorrectIncomingInput>(c, "json");
    const { incoming, replayed } = await incomingService.correct(slug, body, c.get("user"));
    if (replayed) return sendSuccess(c, { ...incoming, replayed }, 200);
    await logActivity(c, "CREATE",
        `Corrected QC Incoming ${incoming.incoming_number} (${incoming.slug}): ${body.correction_kind} ${body.source_event_slug} (${body.reason})`);
    return sendSuccess(c, { ...incoming, replayed }, 201);
};

export const decisionHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const body = getValidated<incomingService.DecideIncomingInput>(c, "json");
    const { incoming, replayed } = await incomingService.recordDecisions(slug, body, c.get("user"));
    if (replayed) return sendSuccess(c, { ...incoming, replayed }, 200);
    await logActivity(c, "CREATE", `Decided QC Incoming ${incoming.incoming_number} (${incoming.slug}): ${body.decision_items.length} lot`);
    return sendSuccess(c, { ...incoming, replayed }, 201);
};
