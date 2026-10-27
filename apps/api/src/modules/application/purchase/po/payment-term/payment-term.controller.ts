import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderPaymentTermDTO, RequestPurchaseOrderPaymentTermPayDTO, RequestPurchaseOrderPaymentTermUnpayDTO } from "../po.schema.js";
import * as paymentTermService from "./payment-term.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const payHandler = async (c: PurchaseContext) => {
    const { slug, term_slug } = getValidated<ParamPurchaseOrderPaymentTermDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderPaymentTermPayDTO>(c, "json");
    const actor = c.get("user");
    const data = await paymentTermService.payPurchaseOrderPaymentTerm(slug, term_slug, body, actor, actor.email);
    await logActivity(c, "UPDATE", `Termin Purchase Order dibayar ${term_slug}`);
    return sendSuccess(c, data, 200);
};

export const unpayHandler = async (c: PurchaseContext) => {
    const { slug, term_slug } = getValidated<ParamPurchaseOrderPaymentTermDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderPaymentTermUnpayDTO>(c, "json");
    const actor = c.get("user");
    const data = await paymentTermService.unpayPurchaseOrderPaymentTerm(slug, term_slug, body, actor, actor.email);
    await logActivity(c, "UPDATE", `Termin Purchase Order pembayaran dibatalkan ${term_slug}`);
    return sendSuccess(c, data, 200);
};
