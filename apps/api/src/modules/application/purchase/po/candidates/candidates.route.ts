import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
  ParamPurchaseRmCandidateSchema,
  QueryPurchaseRmCandidateSchema,
} from "./candidates.schema.js";
import {
  listCandidatesHandler,
  listSuppliersHandler,
} from "./candidates.controller.js";

const candidatesRoute = new Hono<{ Variables: { user: RequestUser } }>();

candidatesRoute.get(
  "/",
  requirePerm("purchase:po:read"),
  validate("query", QueryPurchaseRmCandidateSchema, 400),
  listCandidatesHandler,
);

candidatesRoute.get(
  "/:rm_slug/suppliers",
  requirePerm("purchase:po:read"),
  validate("param", ParamPurchaseRmCandidateSchema, 400),
  listSuppliersHandler,
);

export default candidatesRoute;
