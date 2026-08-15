import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
  ParamPurchaseRmCandidateSchema,
  QueryPurchaseRmCandidateSchema,
} from "./rm-candidates.schema.js";
import {
  listCandidatesHandler,
  listSuppliersHandler,
} from "./rm-candidates.controller.js";

const rmCandidatesRoute = new Hono<{ Variables: { user: RequestUser } }>();

rmCandidatesRoute.get(
  "/",
  requirePerm("purchase:po:read"),
  validate("query", QueryPurchaseRmCandidateSchema, 400),
  listCandidatesHandler,
);

rmCandidatesRoute.get(
  "/:rm_slug/suppliers",
  requirePerm("purchase:po:read"),
  validate("param", ParamPurchaseRmCandidateSchema, 400),
  listSuppliersHandler,
);

export default rmCandidatesRoute;
