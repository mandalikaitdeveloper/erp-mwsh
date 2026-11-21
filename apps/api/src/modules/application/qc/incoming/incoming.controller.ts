import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { ValidationError } from "../../../../lib/errors.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    QC_INCOMING_CREATE_PACKING_LIST_FILES_FIELD,
    QC_INCOMING_CREATE_PAYLOAD_FIELD,
    QC_INCOMING_CREATE_SJ_FILES_FIELD,
    RequestQCIncomingCreatePayloadSchema,
    type ParamQCIncomingDTO,
    type QueryQCIncomingDTO,
} from "./incoming.schema.js";
import * as incomingService from "./incoming.service.js";

type QCContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: QCContext) => {
    const query = getValidated<QueryQCIncomingDTO>(c, "query");
    return sendSuccess(c, await incomingService.list(query, c.get("user")), 200);
};

export const detailHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    return sendSuccess(c, await incomingService.detail(slug, c.get("user")), 200);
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
const KNOWN_PARTS: ReadonlySet<string> = new Set([QC_INCOMING_CREATE_PAYLOAD_FIELD, QC_INCOMING_CREATE_SJ_FILES_FIELD, QC_INCOMING_CREATE_PACKING_LIST_FILES_FIELD]);

export const createHandler = async (c: QCContext) => {
    if (!c.req.header("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
        throw refuse("Permintaan harus multipart/form-data dengan bagian payload dan file Surat Jalan", ["payload"]);
    }
    const parts = await c.req.parseBody({ all: true });
    const unknownPart = Object.keys(parts).find((key) => !KNOWN_PARTS.has(key));
    if (unknownPart !== undefined) throw refuse("Bagian tidak dikenal", [unknownPart], 422);
    const payloadText = parts[QC_INCOMING_CREATE_PAYLOAD_FIELD];
    if (typeof payloadText !== "string") throw refuse("Bagian payload wajib berisi teks JSON", [QC_INCOMING_CREATE_PAYLOAD_FIELD]);
    let raw: unknown;
    try {
        raw = JSON.parse(payloadText);
    } catch {
        throw refuse("Bagian payload bukan JSON yang valid", [QC_INCOMING_CREATE_PAYLOAD_FIELD]);
    }
    const parsed = RequestQCIncomingCreatePayloadSchema.safeParse(raw);
    if (!parsed.success) {
        throw new ValidationError("Data kedatangan tidak valid", parsed.error.issues.map((issue) => ({ path: [QC_INCOMING_CREATE_PAYLOAD_FIELD, ...issue.path], message: issue.message })), 422);
    }
    const sjFiles = filesOf(parts[QC_INCOMING_CREATE_SJ_FILES_FIELD], QC_INCOMING_CREATE_SJ_FILES_FIELD);
    const packingFiles = filesOf(parts[QC_INCOMING_CREATE_PACKING_LIST_FILES_FIELD], QC_INCOMING_CREATE_PACKING_LIST_FILES_FIELD);
    const { incoming, replayed } = await incomingService.create({ ...parsed.data, sj_files: sjFiles, packing_list_files: packingFiles }, c.get("user"));
    // An identical retry returns the first result without a second activity log.
    if (replayed) return sendSuccess(c, { ...incoming, replayed }, 200);
    await logActivity(c, "CREATE", `Created QC Incoming ${incoming.incoming_number} (${incoming.slug}) for PO ${incoming.po.slug}, SJ ${incoming.sj_number}`);
    return sendSuccess(c, { ...incoming, replayed }, 201);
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

export const receiveHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const body = getValidated<incomingService.ReceiveIncomingInput>(c, "json");
    const { incoming, replayed } = await incomingService.receive(slug, body, c.get("user"));
    if (replayed) return sendSuccess(c, { ...incoming, replayed }, 200);
    await logActivity(c, "CREATE",
        `Received QC Incoming ${incoming.incoming_number} (${incoming.slug}) into HOLD, receipt ${incoming.receipt?.receipt_number ?? "-"}`);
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
