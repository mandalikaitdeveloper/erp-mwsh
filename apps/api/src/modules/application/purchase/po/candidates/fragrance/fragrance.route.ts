import { Hono } from "hono";
import { validate } from "../../../../../../lib/validator.js";
import { requirePerm } from "../../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../../types/index.js";
import { QueryPurchaseRmCandidateSchema } from "./fragrance.schema.js";
import { listFragranceCandidatesHandler } from "./fragrance.controller.js";

const fragranceCandidatesRoute = new Hono<{ Variables: { user: RequestUser } }>();
fragranceCandidatesRoute.get(
  "/",
  requirePerm("purchase:candidates:fragrance:read"),
  validate("query", QueryPurchaseRmCandidateSchema, 400),
  listFragranceCandidatesHandler,
);
export default fragranceCandidatesRoute;
