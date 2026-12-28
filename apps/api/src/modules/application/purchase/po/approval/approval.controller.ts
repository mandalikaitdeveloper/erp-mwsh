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

/**
 * S02: the counts, then each slug with its outcome (`SUBMITTED`, `PUBLISHED`, or `FAILED:<code>`). The log column holds 255
 * characters and the logger cuts a longer text, so the list shrinks until the text fits and the omitted entries become "+N lainnya".
 * Failed drafts come first, so a cut never hides which PO failed. The full result lives in the stored bulk response.
 */
const bulkSubmitDescription = (result: ResponsePurchaseOrderBulkSubmitDTO): string => {
    const head = `PO diajukan massal: ${result.results.length} draf (diajukan ${result.submitted_count}, terbit ${result.published_count}, gagal ${result.failed_count})`;
    // S26 (L139): a slug comes from the request body, also when no PO has it, so control characters leave first.
    const entry = (row: ResponsePurchaseOrderBulkSubmitDTO["results"][number]): string =>
        `${withoutControlChars(row.slug)}:${row.outcome}${row.code === null ? "" : `:${row.code}`}`;
    const entries = [...result.results.filter((row) => row.outcome === "FAILED"), ...result.results.filter((row) => row.outcome !== "FAILED")].map(entry);
    for (let shown = entries.length; shown > 0; shown -= 1) {
        const rest = entries.length - shown;
        const text = `${head}: ${entries.slice(0, shown).join(", ")}${rest > 0 ? `, +${rest} lainnya` : ""}`;
        if (text.length <= LOG_DESCRIPTION_MAX) return text;
    }
    return `${head}: +${entries.length} lainnya`;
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
