import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ParamQCIncomingDTO, QueryQCIncomingDTO } from "./incoming.schema.js";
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

export const createHandler = async (c: QCContext) => {
    // T8 interim: the JSON route carries no files, so the service answers 400 QC_SJ_DOCUMENT_REQUIRED (BR1). T9 replaces this with the multipart parser.
    const body = getValidated<Omit<incomingService.CreateIncomingInput, "sj_files" | "packing_list_files">>(c, "json");
    const { incoming, replayed } = await incomingService.create({ ...body, sj_files: [] }, c.get("user"));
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
