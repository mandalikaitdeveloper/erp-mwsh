import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { requireAnyPerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { QueryItemOptionsSchema } from "./items.schema.js";
import { listItemOptionsHandler } from "./items.controller.js";

const itemsRoute = new Hono<{ Variables: { user: RequestUser } }>();

// The PO line picker serves the PO editors: the key of a PO write in any category (IM15).
itemsRoute.get(
    "/options",
    requireAnyPerm(PERMISSIONS.purchase.fragranceWrite, PERMISSIONS.purchase.importWrite, PERMISSIONS.purchase.localWrite),
    validate("query", QueryItemOptionsSchema),
    listItemOptionsHandler,
);

export default itemsRoute;
