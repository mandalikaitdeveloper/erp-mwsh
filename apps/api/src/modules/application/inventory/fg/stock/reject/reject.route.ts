import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { DOCUMENT_FILE_MAX_BYTES } from "../../../../../../lib/document-file.js";
import { PayloadTooLargeError } from "../../../../../../lib/errors.js";
import { validate } from "../../../../../../lib/validator.js";
import { requirePerm } from "../../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../../types/index.js";
import {
    ParamDocumentAttachmentSchema,
    ParamRejectFGSchema,
    QueryRejectFGSchema,
    RequestDocumentAttachmentSchema,
    RequestRejectFGSchema,
} from "./reject.schema.js";
import {
    createHandler,
    detailHandler,
    downloadAttachmentHandler,
    listHandler,
    removeAttachmentHandler,
    reverseHandler,
    uploadAttachmentHandler,
} from "./reject.controller.js";

const rejectRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Routes pick and require fields from the shared base schemas (contract §2).
const CreateRejectSchema = RequestRejectFGSchema.omit({ expected_version: true });
const ReverseRejectSchema = RequestRejectFGSchema
    .pick({ expected_version: true, idempotency_key: true, reason: true })
    .required({ expected_version: true });
const RemoveAttachmentSchema = RequestDocumentAttachmentSchema
    .pick({ expected_version: true, idempotency_key: true, reason: true })
    .required({ reason: true });
// 50 MiB file + multipart overhead; the service re-checks the exact file size.
const MAX_MULTIPART_BYTES = DOCUMENT_FILE_MAX_BYTES + 1024 * 1024;

rejectRoute.get("/", requirePerm(PERMISSIONS.inventory.fgStockRead), requirePerm(PERMISSIONS.inventory.fgStockReject), validate("query", QueryRejectFGSchema), listHandler);
rejectRoute.post("/", requirePerm(PERMISSIONS.inventory.fgStockReject), validate("json", CreateRejectSchema), createHandler);
rejectRoute.get("/:slug", requirePerm(PERMISSIONS.inventory.fgStockRead), requirePerm(PERMISSIONS.inventory.fgStockReject), validate("param", ParamRejectFGSchema), detailHandler);
rejectRoute.post("/:slug/reverse", requirePerm(PERMISSIONS.inventory.fgStockReverseReject), validate("param", ParamRejectFGSchema), validate("json", ReverseRejectSchema), reverseHandler);
rejectRoute.post(
    "/:slug/attachments",
    requirePerm(PERMISSIONS.inventory.fgStockReject),
    validate("param", ParamRejectFGSchema),
    bodyLimit({ maxSize: MAX_MULTIPART_BYTES, onError: () => { throw new PayloadTooLargeError("Ukuran file maksimal 50 MB", "DOCUMENT_FILE_TOO_LARGE"); } }),
    uploadAttachmentHandler,
);
rejectRoute.get(
    "/:slug/attachments/:attachment_slug/download",
    requirePerm(PERMISSIONS.inventory.fgStockRead),
    requirePerm(PERMISSIONS.inventory.fgStockReject),
    validate("param", ParamDocumentAttachmentSchema),
    downloadAttachmentHandler,
);
rejectRoute.delete(
    "/:slug/attachments/:attachment_slug",
    requirePerm(PERMISSIONS.inventory.fgStockReverseReject),
    validate("param", ParamDocumentAttachmentSchema),
    validate("json", RemoveAttachmentSchema),
    removeAttachmentHandler,
);

export default rejectRoute;
