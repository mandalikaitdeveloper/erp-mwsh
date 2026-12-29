import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { withoutControlChars } from "../../../../../lib/log-text.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderDTO } from "../po.schema.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { isMultipartRequest, readSignedDocumentPart, type ParsedSignedDocument } from "../signed-document/signed-document.upload.shared.js";
import { RequestPurchaseOrderApproveFormSchema, RequestPurchaseOrderSubmitFormSchema, type RequestPurchaseOrderBulkSubmitDTO, type RequestPurchaseOrderCorrectionDTO, type RequestPurchaseOrderSubmitDTO, type ResponsePurchaseOrderBulkSubmitDTO } from "./approval.schema.js";
import { readApprovalProgress } from "./approval-progress.shared.js";
import * as approvalService from "./approval.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

/**
 * PU3 BR6 (api.md → Approve with document): the submit takes JSON, or multipart. The multipart text parts parse with the shared
 * form schema (400 before 422); the `document` part is read only when it is sent, so a multipart submit without it behaves as a
 * JSON submit (the service answers 422 when the setting is off).
 */
const readSubmitRequest = async (c: PurchaseContext): Promise<{ body: RequestPurchaseOrderSubmitDTO; document: ParsedSignedDocument | undefined }> => {
    if (!isMultipartRequest(c.req.raw.headers)) return { body: getValidated<RequestPurchaseOrderSubmitDTO>(c, "json"), document: undefined };
    const form = await c.req.parseBody({ all: true });
    const { document: documentPart, ...fields } = form;
    const parsed = RequestPurchaseOrderSubmitFormSchema.safeParse(typeof documentPart === "string" ? { ...fields, document: documentPart } : fields);
    if (!parsed.success) {
        throw new ValidationError("Data pengajuan tidak valid", parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message })), 400);
    }
    const document = documentPart === undefined ? undefined : await readSignedDocumentPart(form);
    return { body: parsed.data, document };
};

export const submitHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const { body, document } = await readSubmitRequest(c);
    const actor = c.get("user");
    const { data, replayed } = await approvalService.submitPurchaseOrder(slug, body, actor, actor.email, document);
    // A replay returns the stored first response and writes no second log (BR13).
    if (!replayed) {
        // BR27: the text names the document only when this request stored one.
        await logActivity(c, "UPDATE", data.status === "ORDERED"
            ? `Purchase Order terbit tanpa approval ${slug}${document === undefined ? "" : " dengan dokumen TTD CSCO"}`
            : `Purchase Order diajukan untuk approval ${slug}`);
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

/**
 * PU3 BR2 (api.md → Approve with document): multipart. `validate()` reads json, query, and param only, so the text parts
 * are parsed here with the shared form schema (precedent: term-document). A text part is checked before the file (400
 * before 422). A text part named `document` stays in the strict schema and gives 400.
 */
export const approveHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const form = await c.req.parseBody({ all: true });
    const { document: documentPart, ...fields } = form;
    const parsed = RequestPurchaseOrderApproveFormSchema.safeParse(typeof documentPart === "string" ? { ...fields, document: documentPart } : fields);
    if (!parsed.success) {
        throw new ValidationError("Data persetujuan tidak valid", parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message })), 400);
    }
    const document = await readSignedDocumentPart(form);
    const actor = c.get("user");
    const { data, replayed } = await approvalService.approvePurchaseOrder(slug, parsed.data, document, actor, actor.email);
    // S11: a replay returns the stored first response and writes no second log.
    if (!replayed) await logActivity(c, "UPDATE", `Purchase Order disetujui ${slug} dengan dokumen TTD CSCO`);
    return sendSuccess(c, data, 200);
};

export const approvalPreviewHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const data = await approvalService.previewPurchaseOrderApproval(slug, c.get("user"));
    return sendSuccess(c, data, 200);
};

// BR7 (api.md → Approval progress): a read, so no activity log. The service-level read key check sits in the shared read.
export const approvalProgressHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    return sendSuccess(c, await readApprovalProgress(slug, c.get("user")), 200);
};

export const requestCorrectionHandler =async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderCorrectionDTO>(c, "json");
    const actor = c.get("user");
    const { data, replayed } = await approvalService.requestPurchaseOrderCorrection(slug, body, actor, actor.email);
    // A replay returns the stored first response and writes no second log (S11).
    if (!replayed) await logActivity(c, "UPDATE", `Purchase Order diminta koreksi ${slug}`);
    return sendSuccess(c, data, 200);
};
