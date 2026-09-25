import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { QueryPurchaseOrderDiscrepancySchema } from "@erp/shared/purchase/discrepancy/discrepancy.schema";
import { listHandler } from "./discrepancy.controller.js";

const route = new Hono();
route.get(
  "/",
  requireAnyPerm(PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead),
  validate("query", QueryPurchaseOrderDiscrepancySchema, 400),
  listHandler,
);
export default route;
