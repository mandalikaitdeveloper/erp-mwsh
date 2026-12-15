import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { withoutControlChars } from "../../../../lib/log-text.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ParamQCPenyerahanDTO, QueryQCPenyerahanDTO } from "./penyerahan.schema.js";
import * as penyerahanService from "./penyerahan.service.js";

type QCContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: QCContext) => {
    const query = getValidated<QueryQCPenyerahanDTO>(c, "query");
    return sendSuccess(c, await penyerahanService.list(query, c.get("user")), 200);
};

export const detailHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCPenyerahanDTO>(c, "param");
    return sendSuccess(c, await penyerahanService.detail(slug, c.get("user")), 200);
};

export const printHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCPenyerahanDTO>(c, "param");
    return sendSuccess(c, await penyerahanService.print(slug, c.get("user")), 200);
};

// An identical retry returns the first result and writes no second activity log line (BR41).
export const submitHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCPenyerahanDTO>(c, "param");
    const body = getValidated<penyerahanService.SubmitPenyerahanInput>(c, "json");
    const { penyerahan, replayed } = await penyerahanService.submit(slug, body, c.get("user"));
    if (!replayed) await logActivity(c, "UPDATE", `Submitted QC Penyerahan ${penyerahan.penyerahan_number} (${penyerahan.slug}): ${body.lines.length} line`);
    return sendSuccess(c, { ...penyerahan, replayed }, 200);
};

export const reverseHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCPenyerahanDTO>(c, "param");
    const body = getValidated<penyerahanService.ReversePenyerahanInput>(c, "json");
    const { penyerahan, replayed } = await penyerahanService.reverse(slug, body, c.get("user"));
    if (!replayed) await logActivity(c, "UPDATE", `Reversed QC Penyerahan ${penyerahan.penyerahan_number} (${penyerahan.slug}): ${withoutControlChars(body.reason)}`);
    return sendSuccess(c, { ...penyerahan, replayed }, 200);
};
