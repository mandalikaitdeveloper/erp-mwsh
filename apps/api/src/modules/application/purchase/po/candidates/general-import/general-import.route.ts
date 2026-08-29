import { Hono } from "hono";
import { validate } from "../../../../../../lib/validator.js";
import { requirePerm } from "../../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../../types/index.js";
import { QueryPurchaseRmCandidateSchema } from "./general-import.schema.js";
import { listGeneralImportCandidatesHandler } from "./general-import.controller.js";

const generalImportCandidatesRoute = new Hono<{ Variables: { user: RequestUser } }>();
generalImportCandidatesRoute.get(
  "/",
  requirePerm("purchase:candidates:general:read"),
  validate("query", QueryPurchaseRmCandidateSchema, 400),
  listGeneralImportCandidatesHandler,
);
export default generalImportCandidatesRoute;
