import { Hono } from "hono";
import { validate } from "../../../../../../lib/validator.js";
import { requirePerm } from "../../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../../types/index.js";
import { ParamPurchaseRmSupplierCompareSchema } from "../../suppliers/suppliers.schema.js";
import { RequestPurchaseRmCandidateDraftActionSchema } from "../fragrance/fragrance.schema.js";
import { QueryPurchaseRmCandidateSchema } from "./general-local.schema.js";
import { addGeneralLocalCandidateToDraftHandler, listGeneralLocalCandidatesHandler, listGeneralLocalSuppliersHandler } from "./general-local.controller.js";

const generalLocalCandidatesRoute = new Hono<{ Variables: { user: RequestUser } }>();
generalLocalCandidatesRoute.post(
  "/:rm_slug/add-to-draft",
  requirePerm("purchase:po:local:write"),
  validate("param", ParamPurchaseRmSupplierCompareSchema, 400),
  validate("json", RequestPurchaseRmCandidateDraftActionSchema, 400),
  addGeneralLocalCandidateToDraftHandler,
);
generalLocalCandidatesRoute.get(
  "/:rm_slug/suppliers",
  requirePerm("purchase:po:local:read"),
  validate("param", ParamPurchaseRmSupplierCompareSchema, 400),
  listGeneralLocalSuppliersHandler,
);
generalLocalCandidatesRoute.get(
  "/",
  requirePerm("purchase:po:local:read"),
  validate("query", QueryPurchaseRmCandidateSchema, 400),
  listGeneralLocalCandidatesHandler,
);
export default generalLocalCandidatesRoute;
