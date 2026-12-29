import { Hono, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { isMultipartRequest, SIGNED_DOCUMENT_MAX_BODY_BYTES } from "../signed-document/signed-document.upload.shared.js";
import { validate } from "../../../../../lib/validator.js";
import { forbidActAs } from "../../../../../middleware/act-as.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSchema } from "../po.schema.js";
import signedDocumentRoute from "../signed-document/signed-document.route.js";
import { RequestPurchaseOrderBulkSubmitSchema, RequestPurchaseOrderCorrectionSchema, RequestPurchaseOrderSubmitSchema } from "./approval.schema.js";
import { approvalPreviewHandler, approvalProgressHandler, approveHandler, bulkSubmitHandler, requestCorrectionHandler, submitHandler } from "./approval.controller.js";

const approvalRoute = new Hono<{ Variables: { user: RequestUser } }>();
const orderPermissions = [PERMISSIONS.purchase.fragranceOrder, PERMISSIONS.purchase.importOrder, PERMISSIONS.purchase.localOrder] as const;
const approvePermissions = [PERMISSIONS.purchase.fragranceApprove, PERMISSIONS.purchase.importApprove, PERMISSIONS.purchase.localApprove] as const;
const readPermissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] as const;
const slugSchema =ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });
// BR13: the route requires the key; the shared schema keeps it optional until T18 (plan N7).
const submitSchema = RequestPurchaseOrderSubmitSchema.required({ idempotency_key: true });

// BR12, N8: the literal path mounts before the `/:slug` handlers of po.route.ts. Each draft checks its own category key in the service.
approvalRoute.post("/bulk-submit", requireAnyPerm(...orderPermissions), forbidActAs, validate("json", RequestPurchaseOrderBulkSubmitSchema, 400), bulkSubmitHandler);
// BR6, AC4: the submit takes JSON, or multipart with the signed document when the setting is off. The JSON validator
// runs only for a JSON body; the controller parses the form. The body limit is the same 50 MB + 1 MB as the approve.
const submitJsonValidator = validate("json", submitSchema, 400);
const jsonUnlessMultipart: MiddlewareHandler = (c, next) => (isMultipartRequest(c.req.raw.headers) ? next() : submitJsonValidator(c, next));
approvalRoute.post(
    "/:slug/submit",
    requireAnyPerm(...orderPermissions),
    forbidActAs,
    validate("param", slugSchema, 400),
    bodyLimit({ maxSize: SIGNED_DOCUMENT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Ukuran dokumen maksimal 50 MB", "FILE_TOO_LARGE"); } }),
    jsonUnlessMultipart,
    submitHandler,
);
approvalRoute.get("/:slug/approval-preview", requireAnyPerm(...approvePermissions), validate("param", slugSchema, 400), approvalPreviewHandler);
// BR2, AC4: multipart with the signed document. The limit is 50 MB + 1 MB of form overhead; the parse and the file check run in the controller.
approvalRoute.post(
    "/:slug/approve",
    requireAnyPerm(...approvePermissions),
    forbidActAs,
    validate("param", slugSchema, 400),
    bodyLimit({ maxSize: SIGNED_DOCUMENT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Ukuran dokumen maksimal 50 MB", "FILE_TOO_LARGE"); } }),
    approveHandler,
);
approvalRoute.post("/:slug/request-correction", requireAnyPerm(...approvePermissions), forbidActAs, validate("param", slugSchema, 400), validate("json", RequestPurchaseOrderCorrectionSchema, 400), requestCorrectionHandler);
// BR7: the progress read takes any read key; the shared read checks the key of the PO category (S05, AB4).
approvalRoute.get("/:slug/approval-progress", requireAnyPerm(...readPermissions), validate("param", slugSchema, 400), approvalProgressHandler);
// N8: the document reads mount here, after the existing handlers and before the `/:slug` handlers of po.route.ts.
approvalRoute.route("/", signedDocumentRoute);

export default approvalRoute;
