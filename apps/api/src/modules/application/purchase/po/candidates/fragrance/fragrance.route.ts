import { Hono } from "hono";
import { validate } from "../../../../../../lib/validator.js";
import { requirePerm } from "../../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../../types/index.js";
import {
  ParamPurchaseRmSupplierCompareSchema,
  QueryPurchaseRmCandidateSchema,
  RequestPurchaseRmCandidateDraftActionSchema,
} from "./fragrance.schema.js";
import {
  addFragranceCandidateToDraftHandler,
  listFragranceCandidatesHandler,
  listFragranceSuppliersHandler,
} from "./fragrance.controller.js";

const fragranceCandidatesRoute = new Hono<{ Variables: { user: RequestUser } }>();
fragranceCandidatesRoute.get(
  "/",
  requirePerm("purchase:candidates:fragrance:read"),
  validate("query", QueryPurchaseRmCandidateSchema, 400),
  listFragranceCandidatesHandler,
);
fragranceCandidatesRoute.get(
  "/:rm_slug/suppliers",
  requirePerm("purchase:candidates:fragrance:read"),
  validate("param", ParamPurchaseRmSupplierCompareSchema, 400),
  listFragranceSuppliersHandler,
);
fragranceCandidatesRoute.post(
  "/:rm_slug/add-to-draft",
  requirePerm("purchase:candidates:fragrance:read"),
  requirePerm("purchase:candidates:fragrance:create"),
  validate("param", ParamPurchaseRmSupplierCompareSchema, 400),
  validate("json", RequestPurchaseRmCandidateDraftActionSchema, 400),
  addFragranceCandidateToDraftHandler,
);
export default fragranceCandidatesRoute;
