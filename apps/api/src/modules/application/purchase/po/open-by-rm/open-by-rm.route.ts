import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderOpenByRmSchema } from "./open-by-rm.schema.js";
import { getOpenByRmHandler } from "./open-by-rm.controller.js";

const openByRmRoute = new Hono<{ Variables: { user: RequestUser } }>();

openByRmRoute.get(
  "/open/by-rm/:rm_slug",
  requirePerm("purchase:po:read"),
  validate("param", ParamPurchaseOrderOpenByRmSchema, 400),
  getOpenByRmHandler,
);

export default openByRmRoute;
