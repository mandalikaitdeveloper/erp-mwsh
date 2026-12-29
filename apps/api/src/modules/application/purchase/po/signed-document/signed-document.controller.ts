import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderSignedDocumentDTO } from "./signed-document.schema.js";
import * as signedDocumentService from "./signed-document.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listSignedDocumentsHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderSignedDocumentDTO>(c, "param");
    return sendSuccess(c, await signedDocumentService.listSignedDocuments(slug, c.get("user")), 200);
};

export const downloadSignedDocumentHandler = async (c: PurchaseContext) => {
    const { slug, document_slug } = getValidated<ParamPurchaseOrderSignedDocumentDTO>(c, "param");
    return sendSuccess(c, await signedDocumentService.getSignedDocumentDownload(slug, document_slug, c.get("user")), 200);
};
