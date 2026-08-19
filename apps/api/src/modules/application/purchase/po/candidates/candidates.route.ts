import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { QueryPurchaseRmCandidateSchema } from "./candidates.schema.js";
import { listCandidatesHandler } from "./candidates.controller.js";

const candidatesRoute = new Hono<{ Variables: { user: RequestUser } }>();

candidatesRoute.get(
  "/",
  requirePerm("purchase:po:read"),
  validate("query", QueryPurchaseRmCandidateSchema, 400),
  listCandidatesHandler,
);


export default candidatesRoute;
