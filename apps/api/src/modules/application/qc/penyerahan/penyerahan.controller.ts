import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ParamQCPenyerahanDTO, QueryQCPenyerahanDTO, QueryQCPenyerahanLotDTO, RequestQCPenyerahanDTO, RequestQCPenyerahanReceiveDTO, RequestQCPenyerahanReverseDTO } from "./penyerahan.schema.js";
import * as penyerahanService from "./penyerahan.service.js";

type QCContext = Context<{ Variables: { user: RequestUser } }>;

export const listLotsHandler = async (c: QCContext) =>
    sendSuccess(c, await penyerahanService.listLots(getValidated<QueryQCPenyerahanLotDTO>(c, "query"), c.get("user")), 200);

export const listHandler = async (c: QCContext) =>
    sendSuccess(c, await penyerahanService.list(getValidated<QueryQCPenyerahanDTO>(c, "query"), c.get("user")), 200);

export const detailHandler = async (c: QCContext) =>
    sendSuccess(c, await penyerahanService.detail(getValidated<ParamQCPenyerahanDTO>(c, "param").slug, c.get("user")), 200);

export const createHandler = async (c: QCContext) => {
    const { penyerahan, replayed } = await penyerahanService.create(getValidated<RequestQCPenyerahanDTO>(c, "json"), c.get("user"));
    // An identical retry returns the first result without a second activity log.
    if (replayed) return sendSuccess(c, { ...penyerahan, replayed }, 200);
    await logActivity(c, "CREATE", `Handed over ${penyerahan.lot_count} lot(s) with ${penyerahan.handover_number} (${penyerahan.slug})`);
    return sendSuccess(c, { ...penyerahan, replayed }, 201);
};

export const receiveHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCPenyerahanDTO>(c, "param");
    const { penyerahan, replayed } = await penyerahanService.receive(slug, getValidated<RequestQCPenyerahanReceiveDTO>(c, "json"), c.get("user"));
    if (!replayed) await logActivity(c, "UPDATE", `${penyerahan.status === "REJECTED" ? "Rejected" : "Received"} Penyerahan ${penyerahan.handover_number} (${penyerahan.slug})`);
    return sendSuccess(c, { ...penyerahan, replayed }, 200);
};

export const reverseHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCPenyerahanDTO>(c, "param");
    const { penyerahan, replayed } = await penyerahanService.reverse(slug, getValidated<RequestQCPenyerahanReverseDTO>(c, "json"), c.get("user"));
    if (!replayed) await logActivity(c, "UPDATE", `${penyerahan.status === "CANCELLED" ? "Cancelled" : "Reversed"} Penyerahan ${penyerahan.handover_number} (${penyerahan.slug})`);
    return sendSuccess(c, { ...penyerahan, replayed }, 200);
};
