import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import { requestContext } from "../stock-opname.shared.js";
import * as decisionService from "./decision.service.js";
import type {
    ParamStockOpnameDTO, RequestApproveStockOpnameDTO, RequestCancelStockOpnameDTO, RequestPostStockOpnameDTO,
    RequestReturnStockOpnameDTO,
} from "./decision.schema.js";

export const postHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const body = getValidated<RequestPostStockOpnameDTO>(c, "json");
    const { actor, scope } = requestContext(c);
    const data = await decisionService.post(slug, body, actor, scope);
    // A replay writes no second activity log (AC37).
    if (!data.replayed) await logActivity(c, "UPDATE", `Stock Opname ${data.document_number}: diposting (${data.warehouse.slug})`);
    return sendSuccess(c, data, 200);
};

export const approveHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const body = getValidated<RequestApproveStockOpnameDTO>(c, "json");
    const { actor, scope } = requestContext(c);
    const data = await decisionService.approve(slug, body, actor, scope);
    if (!data.replayed) await logActivity(c, "UPDATE", `Stock Opname ${data.document_number}: disetujui dan diposting (${data.warehouse.slug})`);
    return sendSuccess(c, data, 200);
};

export const returnHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const body = getValidated<RequestReturnStockOpnameDTO>(c, "json");
    const { actor, scope } = requestContext(c);
    const data = await decisionService.returnToCounting(slug, body, actor, scope);
    await logActivity(c, "UPDATE", `Stock Opname ${data.document_number}: dikembalikan ke hitung ulang`);
    return sendSuccess(c, data, 200);
};

export const cancelHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const body = getValidated<RequestCancelStockOpnameDTO>(c, "json");
    const { actor, scope } = requestContext(c);
    const data = await decisionService.cancel(slug, body, actor, scope);
    await logActivity(c, "UPDATE", `Stock Opname ${data.document_number}: dibatalkan`);
    return sendSuccess(c, data, 200);
};
