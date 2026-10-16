import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { logActivity } from "../../../../../../lib/activity-logger.js";
import { ValidationError } from "../../../../../../lib/errors.js";
import { getValidated } from "../../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../../types/index.js";
import {
    RequestDocumentAttachmentSchema,
    type ParamDocumentAttachmentDTO,
    type ParamRejectFGDTO,
    type QueryRejectFGDTO,
    type RequestRejectFGDTO,
} from "./reject.schema.js";
import * as rejectService from "./reject.service.js";

type RejectContext = Context<{ Variables: { user: RequestUser } }>;

// Multipart fields of an upload; the route picks and requires them from the shared base schema.
const UploadAttachmentFieldsSchema = RequestDocumentAttachmentSchema
    .pick({ title: true, expected_version: true, idempotency_key: true })
    .required({ title: true });

const actorOf = (c: RejectContext) => {
    const user = c.get("user");
    return { id: user.id, email: user.email };
};

export const listHandler = async (c: RejectContext) => {
    const query = getValidated<QueryRejectFGDTO>(c, "query");
    return sendSuccess(c, await rejectService.list(query), 200);
};

export const detailHandler = async (c: RejectContext) => {
    const { slug } = getValidated<ParamRejectFGDTO>(c, "param");
    return sendSuccess(c, await rejectService.detail(slug), 200);
};

export const createHandler = async (c: RejectContext) => {
    const body = getValidated<RequestRejectFGDTO>(c, "json");
    const { document, replayed } = await rejectService.create(body, actorOf(c));
    // An identical retry returns the first document without a second activity log.
    if (replayed) return sendSuccess(c, document, 200);
    await logActivity(c, "CREATE",
        `Reject FG ${document.document_number} (${document.slug}) ${document.fg.code} @${document.location.slug}: ${document.qty} (${document.reason})`);
    return sendSuccess(c, document, 201);
};

export const reverseHandler = async (c: RejectContext) => {
    const { slug } = getValidated<ParamRejectFGDTO>(c, "param");
    const body = getValidated<rejectService.ReverseRejectFGInput>(c, "json");
    const { document, replayed } = await rejectService.reverse(slug, body, actorOf(c));
    if (replayed) return sendSuccess(c, document, 200);
    await logActivity(c, "CREATE",
        `Pembalik reject FG ${document.document_number} (${document.slug}) untuk ${slug}: ${document.reason}`);
    return sendSuccess(c, document, 201);
};

// validate() supports json/query/param only; multipart fields are parsed here with the shared schema (precedent: term-document).
export const uploadAttachmentHandler = async (c: RejectContext) => {
    const { slug } = getValidated<ParamRejectFGDTO>(c, "param");
    const body = await c.req.parseBody({ all: true });
    const file = body["file"];
    if (Array.isArray(file)) throw new ValidationError("Kirim satu file per unggahan", [{ path: ["file"], message: "Kirim satu file per unggahan" }]);
    if (!(file instanceof File)) throw new ValidationError("File lampiran wajib diisi", [{ path: ["file"], message: "File lampiran wajib diisi" }]);
    const parsed = UploadAttachmentFieldsSchema.safeParse({
        title: body["title"], expected_version: body["expected_version"], idempotency_key: body["idempotency_key"],
    });
    if (!parsed.success) {
        throw new ValidationError("Data lampiran tidak valid", parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message })));
    }
    const { attachment, replayed } = await rejectService.uploadAttachment(slug, parsed.data, file, actorOf(c));
    if (replayed) return sendSuccess(c, attachment, 200);
    await logActivity(c, "UPDATE", `Lampiran "${attachment.title}" diunggah ke dokumen reject FG ${slug}`);
    return sendSuccess(c, attachment, 201);
};

export const downloadAttachmentHandler = async (c: RejectContext) => {
    const { slug, attachment_slug } = getValidated<ParamDocumentAttachmentDTO>(c, "param");
    return sendSuccess(c, await rejectService.getAttachmentDownload(slug, attachment_slug), 200);
};

export const removeAttachmentHandler = async (c: RejectContext) => {
    const { slug, attachment_slug } = getValidated<ParamDocumentAttachmentDTO>(c, "param");
    const body = getValidated<rejectService.RemoveRejectAttachmentInput>(c, "json");
    const { attachment, replayed } = await rejectService.removeAttachment(slug, attachment_slug, body, actorOf(c));
    if (replayed) return sendSuccess(c, attachment, 200);
    await logActivity(c, "DELETE", `Lampiran "${attachment.title}" dihapus dari dokumen reject FG ${slug}`);
    return sendSuccess(c, attachment, 200);
};
