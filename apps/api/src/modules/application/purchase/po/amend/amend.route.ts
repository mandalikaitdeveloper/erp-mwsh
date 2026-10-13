import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSchema } from "../po.schema.js";
import { RequestPurchaseOrderAmendSchema } from "./amend.schema.js";
import { amendHandler } from "./amend.controller.js";

const amendRoute = new Hono<{ Variables: { user: RequestUser } }>();
const orderPermissions = [PERMISSIONS.purchase.fragranceOrder, PERMISSIONS.purchase.importOrder, PERMISSIONS.purchase.localOrder] as const;
const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });

amendRoute.patch("/:slug/amend", requireAnyPerm(...orderPermissions), validate("param", slugSchema, 400), validate("json", RequestPurchaseOrderAmendSchema, 400), amendHandler);

export default amendRoute;
