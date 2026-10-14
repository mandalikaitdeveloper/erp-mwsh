import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    PURCHASE_TERM_DOCUMENT_MAX_BYTES,
    ParamPurchaseOrderTermDocumentSchema,
    RequestPurchaseOrderTermDocumentDeleteSchema,
} from "./term-document.schema.js";
import { downloadTermDocumentHandler, removeTermDocumentHandler, uploadTermDocumentHandler } from "./term-document.controller.js";

const termDocumentRoute = new Hono<{ Variables: { user: RequestUser } }>();
const documentPermissions = [PERMISSIONS.purchase.fragranceDocument, PERMISSIONS.purchase.importDocument, PERMISSIONS.purchase.localDocument] as const;
const readPermissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] as const;
const termParams = ParamPurchaseOrderTermDocumentSchema.omit({ document_slug: true });
const documentParams = ParamPurchaseOrderTermDocumentSchema.required({ document_slug: true });
const BASE = "/:slug/payment-terms/:term_slug/documents";
// 50 MB file + multipart overhead; the service re-checks the exact file size.
const MAX_MULTIPART_BYTES = PURCHASE_TERM_DOCUMENT_MAX_BYTES + 1024 * 1024;

termDocumentRoute.post(
    BASE,
    requireAnyPerm(...documentPermissions),
    validate("param", termParams, 400),
    bodyLimit({ maxSize: MAX_MULTIPART_BYTES, onError: () => { throw new PayloadTooLargeError("Ukuran dokumen maksimal 50 MB", "FILE_TOO_LARGE"); } }),
    uploadTermDocumentHandler,
);
termDocumentRoute.delete(`${BASE}/:document_slug`, requireAnyPerm(...documentPermissions), validate("param", documentParams, 400), validate("json", RequestPurchaseOrderTermDocumentDeleteSchema, 400), removeTermDocumentHandler);
termDocumentRoute.get(`${BASE}/:document_slug/download`, requireAnyPerm(...readPermissions), validate("param", documentParams, 400), downloadTermDocumentHandler);

export default termDocumentRoute;
