import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSchema } from "../po.schema.js";
import { RequestPurchaseOrderWorkOrderReturnPreviewSchema, RequestPurchaseOrderWorkOrderReturnSchema } from "./work-order-return.schema.js";
import { previewHandler, returnHandler } from "./work-order-return.controller.js";

const workOrderReturnRoute = new Hono<{ Variables: { user: RequestUser } }>();

// The route lets any holder of a delete key in. The service needs the `:delete` key and the `:write` key of the draft category (S05, N6 step 1).
const deletePermissions = [PERMISSIONS.purchase.fragranceDelete, PERMISSIONS.purchase.importDelete, PERMISSIONS.purchase.localDelete] as const;
const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });

workOrderReturnRoute.post(
    "/:slug/work-order-returns/preview", requireAnyPerm(...deletePermissions), validate("param", slugSchema, 400),
    validate("json", RequestPurchaseOrderWorkOrderReturnPreviewSchema, 400), previewHandler,
);
workOrderReturnRoute.post(
    "/:slug/work-order-returns", requireAnyPerm(...deletePermissions), validate("param", slugSchema, 400),
    validate("json", RequestPurchaseOrderWorkOrderReturnSchema, 400), returnHandler,
);

export default workOrderReturnRoute;
