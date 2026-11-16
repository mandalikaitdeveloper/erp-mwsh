import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { requireAnyPerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { QueryItemOptionsSchema } from "./items.schema.js";
import { listItemOptionsHandler } from "./items.controller.js";

const itemsRoute = new Hono<{ Variables: { user: RequestUser } }>();

// The PO line picker serves the PO screens: any PO category read key, as api.md says (IM15).
itemsRoute.get(
    "/options",
    requireAnyPerm(PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead),
    validate("query", QueryItemOptionsSchema, 400),
    listItemOptionsHandler,
);

export default itemsRoute;
