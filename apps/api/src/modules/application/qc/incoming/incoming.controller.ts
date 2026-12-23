import type { Context } from "hono";
import { QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD, QC_INCOMING_RECEIVE_PAYLOAD_FIELD, QC_INCOMING_RECEIVE_SJ_FILES_FIELD } from "@erp/shared/qc/incoming/incoming.schema";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { ConflictError } from "../../../../lib/errors.js";
import { withoutControlChars } from "../../../../lib/log-text.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { filesOf, readMultipartPayload } from "./internal/incoming-multipart.shared.js";
import { RECEIVE_MAX_PAYLOAD_BYTES, ReceiveIncomingPayloadSchema } from "./internal/incoming-receive.shared.js";
import type {
    ParamQCCountHoldActionDTO, ParamQCDecisionHoldActionDTO, ParamQCIncomingDTO, QCInternalBatchSuggestionQueryDTO, QueryQCIncomingDTO,
} from "./incoming.schema.js";
import * as incomingCountService from "./incoming.count.service.js";
import * as incomingFullInspectionService from "./incoming.full-inspection.service.js";
import * as incomingHoldActionService from "./incoming.hold-action.service.js";
import * as incomingReceiveService from "./incoming.receive.service.js";
import * as incomingService from "./incoming.service.js";
import * as incomingSupplierBatchService from "./incoming.supplier-batch.service.js";

type QCContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: QCContext) => {
    const query = getValidated<QueryQCIncomingDTO>(c, "query");
    return sendSuccess(c, await incomingService.list(query, c.get("user")), 200);
};

// FS01-B1: Terima Fisik destinations (BR14). The route guard is qc:incoming:receive.
export const listDestinationWarehousesHandler = async (c: QCContext) =>
    sendSuccess(c, await incomingReceiveService.listDestinationWarehouses(), 200);

export const detailHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    return sendSuccess(c, await incomingService.detail(slug, c.get("user")), 200);
};

// Terima Fisik and Ubah Terima Fisik read the internal batch number suggestion (BR58). A read: no activity log (S02).
export const internalBatchSuggestionHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const query = getValidated<QCInternalBatchSuggestionQueryDTO>(c, "query");
    return sendSuccess(c, await incomingService.internalBatchSuggestion(slug, query, c.get("user")), 200);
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
    if (!replayed) await logActivity(c, "UPDATE", `Cancelled QC Incoming ${incoming.incoming_number} (${incoming.slug}): ${withoutControlChars(body.reason)}`);
    return sendSuccess(c, { ...incoming, replayed }, 200);
};

// T26: the receive is multipart (api.md → Receive request). Part `payload` holds the JSON fields; `sj_files` and `packing_list_files` hold the new files.
export const receiveHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const { payload, parts } = await readMultipartPayload(c, {
        payloadField: QC_INCOMING_RECEIVE_PAYLOAD_FIELD,
        knownParts: [QC_INCOMING_RECEIVE_SJ_FILES_FIELD, QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD],
        schema: ReceiveIncomingPayloadSchema,
        payloadMaxBytes: RECEIVE_MAX_PAYLOAD_BYTES,
        invalidMessage: "Data penerimaan tidak valid",
    });
    const { incoming, replayed } = await incomingReceiveService.receive(slug, {
        ...payload,
        sj_files: filesOf(parts[QC_INCOMING_RECEIVE_SJ_FILES_FIELD], QC_INCOMING_RECEIVE_SJ_FILES_FIELD),
        packing_list_files: filesOf(parts[QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD], QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD),
    }, c.get("user"));
    if (replayed) return sendSuccess(c, { ...incoming, replayed }, 200);
    await logActivity(c, "CREATE",
        `Received QC Incoming ${incoming.incoming_number} (${incoming.slug}) into HOLD, receipt ${incoming.receipt?.receipt_number ?? "-"}, SJ ${withoutControlChars(incoming.sj_number ?? "-")}`);
    return sendSuccess(c, { ...incoming, replayed }, 201);
};

export const countHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const body = getValidated<incomingCountService.CountIncomingInput>(c, "json");
    const { incoming, replayed } = await incomingCountService.recordCounts(slug, body, c.get("user"));
    if (replayed) return sendSuccess(c, { ...incoming, replayed }, 200);
    await logActivity(c, "CREATE", `Counted QC Incoming ${incoming.incoming_number} (${incoming.slug}): ${body.count_items.length} lot`);
    return sendSuccess(c, { ...incoming, replayed }, 201);
};

// The move of an open HOLD to "Sortir 100%" or "Hitung 100%" (full-inspection BR13): it creates the order, so the first save is 201.
export const fullInspectionHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const body = getValidated<incomingFullInspectionService.FullInspectionInput>(c, "json");
    const { incoming, replayed } = await incomingFullInspectionService.moveToFullInspection(slug, body, c.get("user"));
    if (replayed) return sendSuccess(c, { ...incoming, replayed }, 200);
    await logActivity(c, "CREATE", `Moved a HOLD of QC Incoming ${incoming.incoming_number} (${incoming.slug}) to a full inspection: ${body.check} of lot ${body.lot_slug}`);
    return sendSuccess(c, { ...incoming, replayed }, 201);
};

export const correctionHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const body = getValidated<incomingService.CorrectIncomingInput>(c, "json");
    const { incoming, replayed } = await incomingService.correct(slug, body, c.get("user"));
    if (replayed) return sendSuccess(c, { ...incoming, replayed }, 200);
    await logActivity(c, "CREATE",
        `Corrected QC Incoming ${incoming.incoming_number} (${incoming.slug}): ${body.correction_kind} ${body.source_event_slug} (${withoutControlChars(body.reason)})`);
    return sendSuccess(c, { ...incoming, replayed }, 201);
};

// Ubah Terima Fisik (final-decision flow.md → "Change the supplier batch", step 8): one activity log row after a first save, none
// after a replay (S02). The answer is the Incoming detail with `replayed`, status 200, as the other edits.
export const supplierBatchHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const body = getValidated<incomingSupplierBatchService.SupplierBatchInput>(c, "json");
    const { incoming, replayed, changed_lots } = await incomingSupplierBatchService.changeSupplierBatches(slug, body, c.get("user"));
    // The count of the changed lots: an unchanged line of the request changes nothing (BE1-08).
    if (!replayed) await logActivity(c, "UPDATE", `Changed the supplier batch of QC Incoming ${incoming.incoming_number} (${incoming.slug}): ${changed_lots} lot`);
    return sendSuccess(c, { ...incoming, replayed }, 200);
};

// form-templates api.md: the activity log names the BA number, never a text (AB8). A replay writes no row (S02).
const holdActionLog = ({ incoming, ba_number }: incomingHoldActionService.HoldActionResult, holdSlug: string) =>
    `Changed the Hold texts of ${ba_number ?? holdSlug} in QC Incoming ${incoming.incoming_number} (${incoming.slug})`;

export const decisionHoldActionHandler = async (c: QCContext) => {
    const { slug, decisionSlug } = getValidated<ParamQCDecisionHoldActionDTO>(c, "param");
    const body = getValidated<incomingHoldActionService.HoldActionInput>(c, "json");
    const result = await incomingHoldActionService.changeHoldAction({ slug, type: "DECISION", hold_slug: decisionSlug }, body, c.get("user"));
    if (!result.replayed) await logActivity(c, "UPDATE", holdActionLog(result, decisionSlug));
    return sendSuccess(c, { ...result.incoming, replayed: result.replayed }, 200);
};

export const countHoldActionHandler = async (c: QCContext) => {
    const { slug, countSlug } = getValidated<ParamQCCountHoldActionDTO>(c, "param");
    const body = getValidated<incomingHoldActionService.HoldActionInput>(c, "json");
    const result = await incomingHoldActionService.changeHoldAction({ slug, type: "COUNT", hold_slug: countSlug }, body, c.get("user"));
    if (!result.replayed) await logActivity(c, "UPDATE", holdActionLog(result, countSlug));
    return sendSuccess(c, { ...result.incoming, replayed: result.replayed }, 200);
};
