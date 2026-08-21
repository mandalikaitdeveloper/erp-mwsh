import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseRmSupplierCompareSchema } from "./suppliers.schema.js";
import { listSuppliersHandler } from "./suppliers.controller.js";

const suppliersRoute = new Hono<{ Variables: { user: RequestUser } }>();

suppliersRoute.get(
  "/:rm_slug/suppliers",
  requirePerm("purchase:po:read"),
  validate("param", ParamPurchaseRmSupplierCompareSchema, 400),
  listSuppliersHandler,
);

export default suppliersRoute;
