import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import { readSignedDocumentPart, type ParsedSignedDocument } from "../signed-document/signed-document.upload.shared.js";
import {
    RequestPurchaseOrderRevisionApproveFormSchema,
    type ParamPurchaseOrderRevisionDTO,
    type RequestPurchaseOrderRevisionReturnDTO,
    type RequestPurchaseOrderRevisionWithdrawDTO,
} from "./revision.schema.js";
import type { ParamPurchaseOrderDTO } from "../po.schema.js";
import * as revisionService from "./revision.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    return sendSuccess(c, await revisionService.listRevisions(slug, c.get("user")), 200);
};

export const readHandler = async (c: PurchaseContext) => {
    const { slug, revision_slug: revisionSlug } = getValidated<ParamPurchaseOrderRevisionDTO>(c, "param");
    return sendSuccess(c, await revisionService.readRevision(slug, revisionSlug, c.get("user")), 200);
};

/** A file part is read only when it is sent: the service decides which type needs which part (`SIGNED_DOCUMENT_NOT_EXPECTED`, `_REQUIRED`). */
const optionalPart = async (form: Record<string, unknown>, part: "document" | "document_b"): Promise<ParsedSignedDocument | null> =>
    form[part] === undefined ? null : readSignedDocumentPart(form, part);

/**
 * api.md → Revision approve: multipart. `validate()` reads json, query, and param only, so the text parts parse here with the shared
 * form schema (400 before 422). A text part named `document` or `document_b` stays in the strict schema and gives 400.
 */
export const approveHandler = async (c: PurchaseContext) => {
    const { slug, revision_slug: revisionSlug } = getValidated<ParamPurchaseOrderRevisionDTO>(c, "param");
    const form = await c.req.parseBody({ all: true });
    const { document: documentPart, document_b: documentBPart, ...fields } = form;
    const parsed = RequestPurchaseOrderRevisionApproveFormSchema.safeParse({
        ...fields,
        ...(typeof documentPart === "string" ? { document: documentPart } : {}),
        ...(typeof documentBPart === "string" ? { document_b: documentBPart } : {}),
    });
    if (!parsed.success) {
        throw new ValidationError("Data persetujuan revisi tidak valid", parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message })), 400);
    }
    const document = await optionalPart(form, "document");
    const documentB = await optionalPart(form, "document_b");
    const actor = c.get("user");
    const result = await revisionService.approvePurchaseOrderRevision(slug, revisionSlug, { document, document_b: documentB, idempotency_key: parsed.data.idempotency_key }, actor, actor.email);
    // The service logs in its transaction; this is the fallback, and a replay logs nothing (S11, AC37).
    if (!result.replayed && !result.auditLogged) await logActivity(c, "UPDATE", result.activity);
    return sendSuccess(c, result.data, 200);
};

export const returnHandler = async (c: PurchaseContext) => {
    const { slug, revision_slug: revisionSlug } = getValidated<ParamPurchaseOrderRevisionDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderRevisionReturnDTO>(c, "json");
    const actor = c.get("user");
    const result = await revisionService.returnPurchaseOrderRevision(slug, revisionSlug, body, actor, actor.email);
    if (!result.replayed && !result.auditLogged) await logActivity(c, "UPDATE", result.activity);
    return sendSuccess(c, result.data, 200);
};

export const withdrawHandler = async (c: PurchaseContext) => {
    const { slug, revision_slug: revisionSlug } = getValidated<ParamPurchaseOrderRevisionDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderRevisionWithdrawDTO>(c, "json");
    const actor = c.get("user");
    const result = await revisionService.withdrawPurchaseOrderRevision(slug, revisionSlug, body, actor, actor.email);
    if (!result.replayed && !result.auditLogged) await logActivity(c, "UPDATE", result.activity);
    return sendSuccess(c, result.data, 200);
};
