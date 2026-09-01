import { Hono } from "hono";
import { validate } from "../../../../../../lib/validator.js";
import { requirePerm } from "../../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../../types/index.js";
import { ParamPurchaseRmSupplierCompareSchema } from "../../suppliers/suppliers.schema.js";
import { RequestPurchaseRmCandidateDraftActionSchema } from "../fragrance/fragrance.schema.js";
import { QueryPurchaseRmCandidateSchema } from "./general-import.schema.js";
import { addGeneralImportCandidateToDraftHandler, listGeneralImportCandidatesHandler, listGeneralImportSuppliersHandler } from "./general-import.controller.js";

const generalImportCandidatesRoute = new Hono<{ Variables: { user: RequestUser } }>();
generalImportCandidatesRoute.post(
  "/:rm_slug/add-to-draft",
  requirePerm("purchase:po:import:write"),
  validate("param", ParamPurchaseRmSupplierCompareSchema, 400),
  validate("json", RequestPurchaseRmCandidateDraftActionSchema, 400),
  addGeneralImportCandidateToDraftHandler,
);
generalImportCandidatesRoute.get(
  "/:rm_slug/suppliers",
  requirePerm("purchase:po:import:read"),
  validate("param", ParamPurchaseRmSupplierCompareSchema, 400),
  listGeneralImportSuppliersHandler,
);
generalImportCandidatesRoute.get(
  "/",
  requirePerm("purchase:po:import:read"),
  validate("query", QueryPurchaseRmCandidateSchema, 400),
  listGeneralImportCandidatesHandler,
);
export default generalImportCandidatesRoute;
