import { Hono, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import { DOCUMENT_FILE_MAX_BYTES } from "../../../../lib/document-file.js";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { getValidated, validate } from "../../../../lib/validator.js";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamQCAttachmentSchema, QC_BA_MAX_BYTES, QueryQCAttachmentDownloadSchema, RequestQCAttachmentSchema, type ParamQCAttachmentDTO } from "./attachment.schema.js";
import { downloadHandler, removeHandler, uploadHandler } from "./attachment.controller.js";

const attachmentRoute = new Hono<{ Variables: { user: RequestUser } }>();

// The route admits any owner key of the access level; the service requires the key of the owner type
// and the Purchase category read key of the owner (attachments inherit the owner permission).
const READ_KEYS = [PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.issueRead] as const;
const WRITE_KEYS = [PERMISSIONS.qc.incomingCreate, PERMISSIONS.qc.issueWrite, PERMISSIONS.qc.incomingDecide, PERMISSIONS.qc.incomingCount] as const;
const OWNER_KEYS: Record<ParamQCAttachmentDTO["owner_type"], { read: PermissionKey; write: PermissionKey }> = {
    INCOMING: { read: PERMISSIONS.qc.incomingRead, write: PERMISSIONS.qc.incomingCreate },
    ISSUE: { read: PERMISSIONS.qc.issueRead, write: PERMISSIONS.qc.issueWrite },
    // The signed Berita Acara of a HOLD (lot-inspection BR52).
    DECISION: { read: PERMISSIONS.qc.incomingRead, write: PERMISSIONS.qc.incomingDecide },
    // The signed Berita Acara of a quantity HOLD (final-decision BR7).
    COUNT: { read: PERMISSIONS.qc.incomingRead, write: PERMISSIONS.qc.incomingCount },
};
// The key of the validated owner type before the body limit and the owner lookup; the service check stays the authority.
const requireOwnerPerm = (access: "read" | "write"): MiddlewareHandler<{ Variables: { user: RequestUser } }> => (c, next) =>
    requirePerm(OWNER_KEYS[getValidated<ParamQCAttachmentDTO>(c, "param").owner_type][access])(c, next);
const ParamOwnerSchema = ParamQCAttachmentSchema.pick({ owner_type: true, owner_slug: true });
const ParamAttachmentSchema = ParamQCAttachmentSchema.required({ attachment_slug: true });
const RemoveAttachmentSchema = RequestQCAttachmentSchema
    .pick({ expected_version: true, idempotency_key: true, reason: true })
    .required({ reason: true });
// One file + 1 MiB of multipart overhead; the service re-checks the exact file size.
const fileBodyLimit = (maxFileBytes: number, message: string): MiddlewareHandler =>
    bodyLimit({ maxSize: maxFileBytes + 1024 * 1024, onError: () => { throw new PayloadTooLargeError(message, "DOCUMENT_FILE_TOO_LARGE"); } });
const documentBodyLimit = fileBodyLimit(DOCUMENT_FILE_MAX_BYTES, "Ukuran file maksimal 50 MB");
const baBodyLimit = fileBodyLimit(QC_BA_MAX_BYTES, "Ukuran file maksimal 10 MB");
const ownerBodyLimit: MiddlewareHandler = (c, next) => {
    const { owner_type } = getValidated<ParamQCAttachmentDTO>(c, "param");
    return (owner_type === "DECISION" || owner_type === "COUNT" ? baBodyLimit : documentBodyLimit)(c, next);
};

attachmentRoute.post(
    "/:owner_type/:owner_slug",
    requireAnyPerm(...WRITE_KEYS),
    validate("param", ParamOwnerSchema),
    requireOwnerPerm("write"),
    ownerBodyLimit,
    uploadHandler,
);
attachmentRoute.get(
    "/:owner_type/:owner_slug/:attachment_slug/download",
    requireAnyPerm(...READ_KEYS),
    validate("param", ParamAttachmentSchema),
    requireOwnerPerm("read"),
    validate("query", QueryQCAttachmentDownloadSchema),
    downloadHandler,
);
attachmentRoute.delete(
    "/:owner_type/:owner_slug/:attachment_slug",
    requireAnyPerm(...WRITE_KEYS),
    validate("param", ParamAttachmentSchema),
    requireOwnerPerm("write"),
    validate("json", RemoveAttachmentSchema),
    removeHandler,
);

export default attachmentRoute;
