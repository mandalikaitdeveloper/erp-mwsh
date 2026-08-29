import { Hono } from "hono";
import { validate } from "../../../../../../lib/validator.js";
import { requirePerm } from "../../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../../types/index.js";
import { QueryPurchaseRmCandidateSchema } from "./general-local.schema.js";
import { listGeneralLocalCandidatesHandler } from "./general-local.controller.js";

const generalLocalCandidatesRoute = new Hono<{ Variables: { user: RequestUser } }>();
generalLocalCandidatesRoute.get(
  "/",
  requirePerm("purchase:candidates:general:read"),
  validate("query", QueryPurchaseRmCandidateSchema, 400),
  listGeneralLocalCandidatesHandler,
);
export default generalLocalCandidatesRoute;
