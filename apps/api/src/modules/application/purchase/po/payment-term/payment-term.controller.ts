import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderDTO, ParamPurchaseOrderPaymentDTO } from "../po.schema.js";
import * as paymentTermService from "./payment-term.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const recordPaymentHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<paymentTermService.RecordPaymentInput>(c, "json");
    const actor = c.get("user");
    const { data, replayed, started_production } = await paymentTermService.recordPurchaseOrderPayment(slug, body, actor, actor.email);
    // A replay wrote nothing, so it logs nothing (S11). The first payment also names the production rows it started (BR15).
    const started = started_production > 0 ? ` (produksi dimulai: ${started_production} item)` : "";
    if (!replayed) await logActivity(c, "CREATE", `Pembayaran Purchase Order dicatat ${data.po_number ?? data.slug}${started}`);
    return sendSuccess(c, data, 201);
};

export const cancelPaymentHandler = async (c: PurchaseContext) => {
    const { slug, payment_slug } = getValidated<ParamPurchaseOrderPaymentDTO>(c, "param");
    const body = getValidated<paymentTermService.CancelPaymentInput>(c, "json");
    const actor = c.get("user");
    const { data, replayed } = await paymentTermService.cancelPurchaseOrderPayment(slug, payment_slug, body, actor, actor.email);
    // A replay wrote nothing, so it logs nothing (S11).
    if (!replayed) await logActivity(c, "UPDATE", `Pembayaran Purchase Order dibatalkan ${data.po_number ?? data.slug}`);
    return sendSuccess(c, data, 200);
};
