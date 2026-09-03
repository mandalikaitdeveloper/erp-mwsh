import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { listOpenLinesHandler } from "./open-lines.controller.js";
import { QueryPurchaseOrderOpenLinesSchema } from "./open-lines.schema.js";

const openLinesRoute = new Hono<{ Variables: { user: RequestUser } }>();

openLinesRoute.get(
  "/open-lines",
  requireAnyPerm(
    PERMISSIONS.purchase.fragranceRead,
    PERMISSIONS.purchase.importRead,
    PERMISSIONS.purchase.localRead,
  ),
  validate("query", QueryPurchaseOrderOpenLinesSchema, 400),
  listOpenLinesHandler,
);

export default openLinesRoute;
