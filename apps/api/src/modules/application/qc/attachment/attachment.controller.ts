import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { ValidationError } from "../../../../lib/errors.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { RequestQCAttachmentSchema, type ParamQCAttachmentDTO, type QueryQCAttachmentDownloadDTO } from "./attachment.schema.js";
import * as attachmentService from "./attachment.service.js";

type QCContext = Context<{ Variables: { user: RequestUser } }>;
type AttachmentParam = Required<ParamQCAttachmentDTO>;

// Multipart fields of an upload; the strict shared base rejects extra fields such as an owner id.
// document_type stays optional here: the service requires it for INCOMING and accepts only the one type of the other owners.
const UploadFieldsSchema = RequestQCAttachmentSchema
    .pick({ document_type: true, title: true, expected_version: true, idempotency_key: true, keeps_opening_version: true })
    .required({ title: true });

// validate() supports json/query/param only; multipart fields are parsed here with the shared schema (precedent: reject FG).
export const uploadHandler = async (c: QCContext) => {
    const { owner_type, owner_slug } = getValidated<ParamQCAttachmentDTO>(c, "param");
    const body = await c.req.parseBody({ all: true });
    const file = body["file"];
    if (Array.isArray(file)) throw new ValidationError("Kirim satu file per unggahan", [{ path: ["file"], message: "Kirim satu file per unggahan" }]);
    if (!(file instanceof File)) throw new ValidationError("File lampiran wajib diisi", [{ path: ["file"], message: "File lampiran wajib diisi" }]);
    const fields = Object.fromEntries(Object.entries(body).filter(([key]) => key !== "file"));
    const parsed = UploadFieldsSchema.safeParse(fields);
    if (!parsed.success) {
        // A document type outside the enum is 400, as the service answers a missing one (api.md → Error cases); other field errors stay 422.
        const typeOnly = parsed.error.issues.every((issue) => issue.path[0] === "document_type");
        throw new ValidationError("Data lampiran tidak valid", parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message })), typeOnly ? 400 : 422);
    }
    const { attachment, replayed } = await attachmentService.upload(owner_type, owner_slug, parsed.data, file, c.get("user"));
    if (replayed) return sendSuccess(c, attachment, 200);
    await logActivity(c, "UPDATE", `QC attachment ${attachment.slug} "${attachment.title}" uploaded to ${owner_type} ${owner_slug}`);
    return sendSuccess(c, attachment, 201);
};

export const downloadHandler = async (c: QCContext) => {
    const { owner_type, owner_slug, attachment_slug } = getValidated<AttachmentParam>(c, "param");
    const { disposition } = getValidated<QueryQCAttachmentDownloadDTO>(c, "query");
    return sendSuccess(c, await attachmentService.download(owner_type, owner_slug, attachment_slug, c.get("user"), disposition), 200);
};

export const removeHandler = async (c: QCContext) => {
    const { owner_type, owner_slug, attachment_slug } = getValidated<AttachmentParam>(c, "param");
    const input = getValidated<attachmentService.RemoveAttachmentInput>(c, "json");
    const { attachment, replayed } = await attachmentService.remove(owner_type, owner_slug, attachment_slug, input, c.get("user"));
    if (replayed) return sendSuccess(c, attachment, 200);
    await logActivity(c, "DELETE", `QC attachment ${attachment.slug} "${attachment.title}" deleted from ${owner_type} ${owner_slug}: ${input.reason}`);
    return sendSuccess(c, attachment, 200);
};
