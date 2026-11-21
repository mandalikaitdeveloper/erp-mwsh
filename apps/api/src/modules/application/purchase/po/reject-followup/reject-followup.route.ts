import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { forbidActAs } from "../../../../../middleware/act-as.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseRejectFollowupSchema, RequestPurchaseRejectFollowupSchema } from "./reject-followup.schema.js";
import { decideRejectFollowupHandler } from "./reject-followup.controller.js";

const rejectFollowupRoute = new Hono<{ Variables: { user: RequestUser } }>();
// Any category order key passes the route; the service checks the key of the PO category and BR16 (as PATCH /:slug/cancel).
const orderPermissions = [PERMISSIONS.purchase.fragranceOrder, PERMISSIONS.purchase.importOrder, PERMISSIONS.purchase.localOrder] as const;

rejectFollowupRoute.post(
    "/:slug/reject-followups/:followupSlug",
    requireAnyPerm(...orderPermissions),
    forbidActAs,
    validate("param", ParamPurchaseRejectFollowupSchema, 400),
    validate("json", RequestPurchaseRejectFollowupSchema, 400),
    decideRejectFollowupHandler,
);

export default rejectFollowupRoute;
