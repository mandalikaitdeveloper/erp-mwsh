import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSchema } from "../po.schema.js";
import { QueryPurchaseOrderHistorySchema } from "./history.schema.js";
import { listHistoryHandler } from "./history.controller.js";

const historyRoute = new Hono<{ Variables: { user: RequestUser } }>();
// The three read keys; the service checks the category of the PO (S05, AB4).
const readPermissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] as const;
const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });

historyRoute.get("/:slug/history", requireAnyPerm(...readPermissions), validate("param", slugSchema, 400), validate("query", QueryPurchaseOrderHistorySchema, 400), listHistoryHandler);

export default historyRoute;
