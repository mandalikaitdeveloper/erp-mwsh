import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ParamQCHandoverDTO, QueryQCHandoverDTO } from "./handover.schema.js";
import * as handoverService from "./handover.service.js";

type QCContext = Context<{ Variables: { user: RequestUser } }>;
type Result = handoverService.HandoverResult;
// An identical retry returns the first result with 200 and without a second activity log.
const body = (result: Result) => ({ ...result.handover, replayed: result.replayed });

export const listHandler = async (c: QCContext) => {
    const query = getValidated<QueryQCHandoverDTO>(c, "query");
    return sendSuccess(c, await handoverService.list(query, c.get("user")), 200);
};

export const detailHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCHandoverDTO>(c, "param");
    return sendSuccess(c, await handoverService.detail(slug, c.get("user")), 200);
};

export const createHandler = async (c: QCContext) => {
    const input = getValidated<handoverService.CreateHandoverInput>(c, "json");
    const result = await handoverService.create(input, c.get("user"));
    if (result.replayed) return sendSuccess(c, body(result), 200);
    await logActivity(c, "CREATE", `Created QC handover ${result.handover.handover_number} (${result.handover.slug})`);
    return sendSuccess(c, body(result), 201);
};

export const reviseHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCHandoverDTO>(c, "param");
    const input = getValidated<handoverService.ReviseHandoverInput>(c, "json");
    const result = await handoverService.revise(slug, input, c.get("user"));
    if (!result.replayed) await logActivity(c, "UPDATE", `Revised QC handover ${result.handover.handover_number} (${result.handover.slug}) to revision ${result.handover.revision}`);
    return sendSuccess(c, body(result), 200);
};

export const submitHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCHandoverDTO>(c, "param");
    const input = getValidated<handoverService.SubmitHandoverInput>(c, "json");
    const result = await handoverService.submit(slug, input, c.get("user"));
    if (!result.replayed) await logActivity(c, "UPDATE", `Submitted QC handover ${result.handover.handover_number} (${result.handover.slug})`);
    return sendSuccess(c, body(result), 200);
};

export const cancelHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCHandoverDTO>(c, "param");
    const input = getValidated<handoverService.CancelHandoverInput>(c, "json");
    const result = await handoverService.cancel(slug, input, c.get("user"));
    if (!result.replayed) await logActivity(c, "UPDATE", `Cancelled QC handover ${result.handover.handover_number} (${result.handover.slug}): ${input.reason}`);
    return sendSuccess(c, body(result), 200);
};

export const approveQcHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCHandoverDTO>(c, "param");
    const input = getValidated<handoverService.DecideHandoverInput>(c, "json");
    const result = await handoverService.approveQc(slug, input, c.get("user"));
    if (!result.replayed) await logActivity(c, "UPDATE", `Approved QC handover ${result.handover.handover_number} (${result.handover.slug}) at QC stage, revision ${input.expected_revision}`);
    return sendSuccess(c, body(result), 200);
};

export const approveRmHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCHandoverDTO>(c, "param");
    const input = getValidated<handoverService.DecideHandoverInput>(c, "json");
    const result = await handoverService.approveRm(slug, input, c.get("user"));
    if (!result.replayed) await logActivity(c, "UPDATE", `Approved QC handover ${result.handover.handover_number} (${result.handover.slug}) at RM stage, revision ${input.expected_revision}`);
    return sendSuccess(c, body(result), 200);
};

export const rejectHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCHandoverDTO>(c, "param");
    const input = getValidated<handoverService.DecideHandoverInput>(c, "json");
    const result = await handoverService.reject(slug, input, c.get("user"));
    if (!result.replayed) await logActivity(c, "UPDATE", `Rejected QC handover ${result.handover.handover_number} (${result.handover.slug}): ${input.reason ?? ""}`);
    return sendSuccess(c, body(result), 200);
};

export const receiveHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCHandoverDTO>(c, "param");
    const input = getValidated<handoverService.ReceiveHandoverInput>(c, "json");
    const result = await handoverService.receive(slug, input, c.get("user"));
    if (result.replayed) return sendSuccess(c, body(result), 200);
    await logActivity(c, "CREATE", `Received QC handover ${result.handover.handover_number} (${result.handover.slug}) into RM stock, revision ${input.expected_revision}`);
    return sendSuccess(c, body(result), 201);
};

export const reverseHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCHandoverDTO>(c, "param");
    const input = getValidated<handoverService.ReverseHandoverInput>(c, "json");
    const result = await handoverService.reverse(slug, input, c.get("user"));
    if (result.replayed) return sendSuccess(c, body(result), 200);
    await logActivity(c, "CREATE", `Reversed QC handover ${result.handover.handover_number} (${result.handover.slug}): ${input.reason}`);
    return sendSuccess(c, body(result), 201);
};

// GET print data: no activity log; the read is not proof of a physical print.
export const printDataHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCHandoverDTO>(c, "param");
    return sendSuccess(c, await handoverService.printData(slug, c.get("user")), 200);
};
