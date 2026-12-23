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
    ResponseQCIncomingDTO,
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
// a stale browser tab or an old bundle. The LEGACY create service is gone (S4-2b T20, N11).
// The refused attempt is logged, so a stale client shows in the activity log (R002).
export const createHandler = async (c: QCContext): Promise<never> => {
    const body = getValidated<{ po_slug: string; delivery_note_number: string }>(c, "json");
    await logActivity(c, "CREATE", `Refused QC Incoming create for PO ${withoutControlChars(body.po_slug)}, SJ ${withoutControlChars(body.delivery_note_number)}: arrival starts from Tracking`);
    throw new ConflictError("Kedatangan dicatat dari pengiriman di PO Tracking (Tandai Tiba)", "ARRIVAL_VIA_TRACKING");
};

// The edit of an incoming belongs to the Tracking shipment save (BR12); the service refuses and writes nothing.
export const updateHandler = async (c: QCContext): Promise<never> => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    await logActivity(c, "UPDATE", `Refused QC Incoming edit (${withoutControlChars(slug)}): the edit belongs to the Tracking shipment`);
    return incomingService.refuseEdit(slug, c.get("user"));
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
    await logActivity(c, "CREATE", receiveActivity(incoming, c.get("user")));
    return sendSuccess(c, { ...incoming, replayed }, 201);
};

// The description column of the activity log, with the act-as prefix that activity-logger.ts puts first (BR12 of act-as).
const ACTIVITY_DESCRIPTION_MAX = 255;
const actAsPrefixLength = (user: RequestUser): number => (user.act ? `[act-as ${user.email}] `.length : 0);

/**
 * The first text that fits the description column after the act-as prefix. The texts go from the longest to the shortest. The last
 * text fits for every account email (100 characters), so the logger never cuts.
 */
const fittingActivity = (texts: readonly [string, ...string[]], user: RequestUser): string => {
    const room = ACTIVITY_DESCRIPTION_MAX - actAsPrefixLength(user);
    return texts.find((text) => text.length <= room) ?? texts.at(-1)!;
};

/** BR67: the label "nomor internal" marks the internal SJ number of "Tidak ada nomor SJ". */
const INTERNAL_SJ_LABEL = "nomor internal";

/**
 * The activity log of Terima Fisik. BR67: a reader of the log tells the internal number of "Tidak ada nomor SJ" from a number of the
 * supplier. The slug, then the receipt and the prose, go first when the act-as prefix leaves too little room. The last text keeps the
 * Incoming number, the label, and the SJ number of 100 characters in full.
 */
export const receiveActivity = (incoming: ResponseQCIncomingDTO, user: RequestUser): string => {
    const label = incoming.delivery_note_number_internal ? ` (${INTERNAL_SJ_LABEL})` : "";
    const sj = `SJ${label} ${withoutControlChars(incoming.delivery_note_number ?? "-")}`;
    const receipt = incoming.receipt?.receipt_number ?? "-";
    return fittingActivity([
        `Received QC Incoming ${incoming.incoming_number} (${incoming.slug}) into HOLD, receipt ${receipt}, ${sj}`,
        `Received QC Incoming ${incoming.incoming_number} into HOLD, receipt ${receipt}, ${sj}`,
        `${incoming.incoming_number} ${sj}`,
    ], user);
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
    await logActivity(c, "CREATE", `Moved a HOLD of QC Incoming ${incoming.incoming_number} (${incoming.slug}) to a full inspection: ${body.check} of lot ${withoutControlChars(body.lot_slug)}`);
    return sendSuccess(c, { ...incoming, replayed }, 201);
};

export const correctionHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const body = getValidated<incomingService.CorrectIncomingInput>(c, "json");
    const { incoming, replayed } = await incomingService.correct(slug, body, c.get("user"));
    if (replayed) return sendSuccess(c, { ...incoming, replayed }, 200);
    await logActivity(c, "CREATE",
        `Corrected QC Incoming ${incoming.incoming_number} (${incoming.slug}): ${body.correction_kind} ${withoutControlChars(body.source_event_slug)} (${withoutControlChars(body.reason)})`);
    return sendSuccess(c, { ...incoming, replayed }, 201);
};

// Ubah Terima Fisik (final-decision flow.md → "Change the supplier batch", step 8): one activity log row after a first save, none
// after a replay (S02). The answer is the Incoming detail with `replayed`, status 200, as the other edits.
export const supplierBatchHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const body = getValidated<incomingSupplierBatchService.SupplierBatchInput>(c, "json");
    const result = await incomingSupplierBatchService.changeSupplierBatches(slug, body, c.get("user"));
    if (!result.replayed) await logActivity(c, "UPDATE", supplierBatchActivity(result, c.get("user")));
    return sendSuccess(c, { ...result.incoming, replayed: result.replayed }, 200);
};

/**
 * The activity log of Ubah Terima Fisik. The count of the changed lots: an unchanged line of the request changes nothing (BE1-08).
 * A replacement names the old internal SJ number with its label and the new number, in full (flow.md → Replacement, step 6; BR67,
 * BR71). Two numbers of 100 characters and the act-as prefix leave little room, so the slug, the Incoming number, and the prose go
 * first, then the numbers. The last text has no numbers: the Riwayat keeps both in full (domain event of the replacement).
 */
export const supplierBatchActivity = (
    { incoming, changed_lots, sj_change }: incomingSupplierBatchService.SupplierBatchResult, user: RequestUser,
): string => {
    const lots = `${changed_lots} lot`;
    if (!sj_change) return `Changed the supplier batch of QC Incoming ${incoming.incoming_number} (${incoming.slug}): ${lots}`;
    const from = withoutControlChars(sj_change.from);
    const to = withoutControlChars(sj_change.to);
    return fittingActivity([
        `Replaced SJ (${INTERNAL_SJ_LABEL}) ${from} with ${to} on QC Incoming ${incoming.incoming_number} (${incoming.slug}); ${lots}`,
        `SJ (${INTERNAL_SJ_LABEL}) ${from} -> ${to} on ${incoming.incoming_number}; ${lots}`,
        `SJ internal ${from}->${to};${changed_lots}`,
        `Replaced SJ (${INTERNAL_SJ_LABEL}) on ${incoming.incoming_number}; ${lots}; numbers in Riwayat`,
    ], user);
};

// form-templates api.md: the activity log names the BA number, never a text (AB8). A replay writes no row (S02).
const holdActionLog = ({ incoming, ba_number }: incomingHoldActionService.HoldActionResult, holdSlug: string) =>
    `Changed the Hold texts of ${ba_number ?? withoutControlChars(holdSlug)} in QC Incoming ${incoming.incoming_number} (${incoming.slug})`;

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
