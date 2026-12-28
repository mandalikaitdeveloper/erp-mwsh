import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { withoutControlChars } from "../../../../../lib/log-text.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderDTO } from "../po.schema.js";
import type { RequestPurchaseOrderApproveDTO, RequestPurchaseOrderBulkSubmitDTO, RequestPurchaseOrderCorrectionDTO, RequestPurchaseOrderSubmitDTO, ResponsePurchaseOrderBulkSubmitDTO } from "./approval.schema.js";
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

const LOG_DESCRIPTION_MAX = 255;
const LOG_SLUGS_MAX = 10;

/**
 * S02: the counts and the first slugs, never the whole list: the log column holds 255 characters and the logger cuts a longer text.
 * The slug list shrinks until the text fits; the rest is a number. The per-draft outcomes live in the stored bulk response.
 */
const bulkSubmitDescription = (result: ResponsePurchaseOrderBulkSubmitDTO): string => {
    const head = `PO diajukan massal: ${result.results.length} draf (diajukan ${result.submitted_count}, terbit ${result.published_count}, gagal ${result.failed_count})`;
    // S26 (L139): a slug comes from the request body, also when no PO has it, so control characters leave first.
    const slugs = result.results.map((row) => withoutControlChars(row.slug));
    for (let shown = Math.min(LOG_SLUGS_MAX, slugs.length); shown > 0; shown -= 1) {
        const rest = slugs.length - shown;
        const text = `${head}: ${slugs.slice(0, shown).join(", ")}${rest > 0 ? ` dan ${rest} lainnya` : ""}`;
        if (text.length <= LOG_DESCRIPTION_MAX) return text;
    }
    return head;
};

export const bulkSubmitHandler = async (c: PurchaseContext) => {
    const body = getValidated<RequestPurchaseOrderBulkSubmitDTO>(c, "json");
    const actor = c.get("user");
    const result = await approvalService.bulkSubmitPurchaseOrders(body, actor, actor.email);
    // A replay returns the stored result and writes no second log (S11). One log for the request names each slug and outcome (S02).
    if (!result.replayed) await logActivity(c, "UPDATE", bulkSubmitDescription(result));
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
