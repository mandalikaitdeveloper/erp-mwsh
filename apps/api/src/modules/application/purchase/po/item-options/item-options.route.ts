import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { QueryPurchaseOrderItemOptionsSchema } from "./item-options.schema.js";
import { listItemOptionsHandler } from "./item-options.controller.js";

const itemOptionsRoute = new Hono<{ Variables: { user: RequestUser } }>();
// Any category read key opens the route; the service checks the key of the supplier's category.
const readPermissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] as const;

itemOptionsRoute.get("/item-options", requireAnyPerm(...readPermissions), validate("query", QueryPurchaseOrderItemOptionsSchema, 400), listItemOptionsHandler);

export default itemOptionsRoute;
