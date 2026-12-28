import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    RequestPurchaseOrderTermDocumentSchema,
    type ParamPurchaseOrderTermDocumentDTO,
    type RequestPurchaseOrderTermDocumentDeleteDTO,
} from "./term-document.schema.js";
import * as termDocumentService from "./term-document.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

// validate() supports json/query/param only; multipart text fields are parsed here with the shared schema (precedent: me/signature).
export const uploadTermDocumentHandler = async (c: PurchaseContext) => {
    const { slug, term_slug } = getValidated<ParamPurchaseOrderTermDocumentDTO>(c, "param");
    const body = await c.req.parseBody({ all: true });
    const file = body["file"];
    if (Array.isArray(file)) throw new ValidationError("Kirim satu file per unggahan", [{ path: ["file"], message: "Kirim satu file per unggahan" }]);
    if (!(file instanceof File)) throw new ValidationError("File dokumen wajib diisi", [{ path: ["file"], message: "File dokumen wajib diisi" }]);
    const parsed = RequestPurchaseOrderTermDocumentSchema.safeParse({
        document_type: body["document_type"], title: body["title"], idempotency_key: body["idempotency_key"],
        invoice_number: body["invoice_number"], invoice_date: body["invoice_date"],
    });
    if (!parsed.success) {
        throw new ValidationError("Data dokumen tidak valid", parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message })));
    }
    const actor = c.get("user");
    const { document, replayed } = await termDocumentService.uploadTermDocument(slug, term_slug, parsed.data, file, actor, actor.email);
    // S11: the first attempt already wrote the activity row; a replay writes none.
    if (!replayed) await logActivity(c, "UPDATE", `Dokumen termin "${document.title}" diunggah ke Purchase Order ${slug}`);
    return sendSuccess(c, document, 201);
};

export const removeTermDocumentHandler = async (c: PurchaseContext) => {
    const { slug, term_slug, document_slug } = getValidated<Required<ParamPurchaseOrderTermDocumentDTO>>(c, "param");
    const body = getValidated<RequestPurchaseOrderTermDocumentDeleteDTO>(c, "json");
    const actor = c.get("user");
    const data = await termDocumentService.removeTermDocument(slug, term_slug, document_slug, body, actor, actor.email);
    await logActivity(c, "DELETE", `Dokumen termin "${data.title}" dihapus dari Purchase Order ${slug}`);
    return sendSuccess(c, data, 200);
};

export const downloadTermDocumentHandler = async (c: PurchaseContext) => {
    const { slug, term_slug, document_slug } = getValidated<Required<ParamPurchaseOrderTermDocumentDTO>>(c, "param");
    return sendSuccess(c, await termDocumentService.getTermDocumentDownload(slug, term_slug, document_slug, c.get("user")), 200);
};
