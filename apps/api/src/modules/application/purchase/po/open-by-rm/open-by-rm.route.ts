import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderOpenByRmSchema } from "./open-by-rm.schema.js";
import { getOpenByRmHandler } from "./open-by-rm.controller.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";

const openByRmRoute = new Hono<{ Variables: { user: RequestUser } }>();

openByRmRoute.get(
  "/open/by-rm/:rm_slug",
  requireAnyPerm(PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead),
  validate("param", ParamPurchaseOrderOpenByRmSchema, 400),
  getOpenByRmHandler,
);

export default openByRmRoute;
