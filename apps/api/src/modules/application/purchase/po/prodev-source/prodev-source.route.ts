import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { QueryPurchaseOrderProdevSourceSchema } from "./prodev-source.schema.js";
import { listProdevSourcesHandler } from "./prodev-source.controller.js";

const prodevSourceRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Any PO read key opens the route; the service leaves out the lines of a category the actor cannot read.
const readPermissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] as const;

prodevSourceRoute.get("/prodev-sources", requireAnyPerm(...readPermissions), validate("query", QueryPurchaseOrderProdevSourceSchema), listProdevSourcesHandler);

export default prodevSourceRoute;
