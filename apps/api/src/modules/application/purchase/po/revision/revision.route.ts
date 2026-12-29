import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PURCHASE_SIGNED_DOCUMENT_MAX_BYTES } from "@erp/shared/purchase/po/signed-document/signed-document.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { forbidActAs } from "../../../../../middleware/act-as.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSchema } from "../po.schema.js";
import { ParamPurchaseOrderRevisionSchema, RequestPurchaseOrderRevisionReturnSchema, RequestPurchaseOrderRevisionWithdrawSchema } from "./revision.schema.js";
import { approveHandler, listHandler, readHandler, returnHandler, withdrawHandler } from "./revision.controller.js";

const revisionRoute = new Hono<{ Variables: { user: RequestUser } }>();
const readPermissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] as const;
const approvePermissions = [PERMISSIONS.purchase.fragranceApprove, PERMISSIONS.purchase.importApprove, PERMISSIONS.purchase.localApprove] as const;
// BR29: the request keys of the types. The service checks the key of the type in the PO category (`:amend` for AMEND and SPLIT, `:order` for CANCEL_REMAINDER).
const withdrawPermissions = [
    PERMISSIONS.purchase.fragranceAmend, PERMISSIONS.purchase.importAmend, PERMISSIONS.purchase.localAmend,
    PERMISSIONS.purchase.fragranceOrder, PERMISSIONS.purchase.importOrder, PERMISSIONS.purchase.localOrder,
] as const;
const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });
const revisionParamSchema = ParamPurchaseOrderRevisionSchema;

// api.md → Revision approve: up to two files of 50 MB (SPLIT: `document` and `document_b`) and 1 MB of form overhead. The per-file check runs in the controller.
const REVISION_APPROVE_MAX_BODY_BYTES = 2 * PURCHASE_SIGNED_DOCUMENT_MAX_BYTES + 1024 * 1024;

// N8: mounted from amend.route.ts before the `/:slug` handlers of po.route.ts, so the literal `revisions` segment matches first.
revisionRoute.get("/:slug/revisions", requireAnyPerm(...readPermissions), validate("param", slugSchema, 400), listHandler);
revisionRoute.get("/:slug/revisions/:revision_slug", requireAnyPerm(...readPermissions), validate("param", revisionParamSchema, 400), readHandler);
// BR4, BR21, S14, AB5: the approve and the return are decisions: no act-as. The service checks the requester and the PO creator (AB1).
revisionRoute.post(
    "/:slug/revisions/:revision_slug/approve",
    requireAnyPerm(...approvePermissions),
    forbidActAs,
    validate("param", revisionParamSchema, 400),
    bodyLimit({ maxSize: REVISION_APPROVE_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Ukuran dokumen maksimal 50 MB", "FILE_TOO_LARGE"); } }),
    approveHandler,
);
revisionRoute.post(
    "/:slug/revisions/:revision_slug/return",
    requireAnyPerm(...approvePermissions),
    forbidActAs,
    validate("param", revisionParamSchema, 400),
    validate("json", RequestPurchaseOrderRevisionReturnSchema, 400),
    returnHandler,
);
// BR29, AC42: act-as follows the request routes (allowed; the actor is the token account).
revisionRoute.post(
    "/:slug/revisions/:revision_slug/withdraw",
    requireAnyPerm(...withdrawPermissions),
    validate("param", revisionParamSchema, 400),
    validate("json", RequestPurchaseOrderRevisionWithdrawSchema, 400),
    withdrawHandler,
);

export default revisionRoute;
