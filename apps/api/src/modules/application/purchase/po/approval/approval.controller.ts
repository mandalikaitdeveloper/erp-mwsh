import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderDTO } from "../po.schema.js";
import type { RequestPurchaseOrderApproveDTO, RequestPurchaseOrderBulkSubmitDTO, RequestPurchaseOrderCorrectionDTO, RequestPurchaseOrderSubmitDTO } from "./approval.schema.js";
import * as approvalService from "./approval.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const submitHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderSubmitDTO>(c, "json");
    const actor = c.get("user");
    const { data, replayed } = await approvalService.submitPurchaseOrder(slug, body, actor, actor.email);
    // A replay returns the stored first response and writes no second log (BR13).
    if (!replayed) {
        await logActivity(c, "UPDATE", data.status === "ORDERED" ? `Purchase Order terbit tanpa approval ${slug}` : `Purchase Order diajukan untuk approval ${slug}`);
    }
    return sendSuccess(c, data, 200);
};

export const bulkSubmitHandler = async (c: PurchaseContext) => {
    const body = getValidated<RequestPurchaseOrderBulkSubmitDTO>(c, "json");
    const actor = c.get("user");
    const result = await approvalService.bulkSubmitPurchaseOrders(body, actor, actor.email);
    // A replay returns the stored result and writes no second log (S11). One log for the request names each slug and outcome (S02).
    if (!result.replayed) {
        const lines = result.results.map((row) => `${row.slug}:${row.outcome}${row.code === null ? "" : `:${row.code}`}`).join(", ");
        await logActivity(c, "UPDATE", `Purchase Order diajukan massal: ${lines}`);
    }
    return sendSuccess(c, result, 200);
};

export const approveHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderApproveDTO>(c, "json");
    const actor = c.get("user");
    const { data, replayed } = await approvalService.approvePurchaseOrder(slug, body, actor, actor.email);
    if (!replayed) await logActivity(c, "UPDATE", `Purchase Order disetujui ${slug}`);
    return sendSuccess(c, data, 200);
};

export const approvalPreviewHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const data = await approvalService.previewPurchaseOrderApproval(slug, c.get("user"));
    return sendSuccess(c, data, 200);
};

export const requestCorrectionHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderCorrectionDTO>(c, "json");
    const actor = c.get("user");
    const { data, replayed } = await approvalService.requestPurchaseOrderCorrection(slug, body, actor, actor.email);
    // A replay returns the stored first response and writes no second log (S11).
    if (!replayed) await logActivity(c, "UPDATE", `Purchase Order diminta koreksi ${slug}`);
    return sendSuccess(c, data, 200);
};
