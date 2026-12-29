import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSchema } from "../po.schema.js";
import { RequestPurchaseOrderAmendSchema } from "./amend.schema.js";
import { amendHandler } from "./amend.controller.js";
import revisionRoute from "../revision/revision.route.js";

const amendRoute = new Hono<{ Variables: { user: RequestUser } }>();
// BR7: amend has its own key; order no longer allows it.
const amendPermissions = [PERMISSIONS.purchase.fragranceAmend, PERMISSIONS.purchase.importAmend, PERMISSIONS.purchase.localAmend] as const;
const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });

amendRoute.patch("/:slug/amend", requireAnyPerm(...amendPermissions), validate("param", slugSchema, 400), validate("json", RequestPurchaseOrderAmendSchema, 400), amendHandler);
amendRoute.route("/", revisionRoute);

export default amendRoute;
