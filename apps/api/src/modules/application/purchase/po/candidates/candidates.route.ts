import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
  ParamPurchaseRmCandidateSchema,
  QueryPurchaseRmCandidateSchema,
  RequestPurchaseRmCandidateDraftActionSchema,
} from "./candidates.schema.js";
import {
  addFragranceHandler,
  addImportHandler,
  addLocalHandler,
  listFragranceHandler,
  listFragranceSuppliersHandler,
  listImportHandler,
  listImportSuppliersHandler,
  listLocalHandler,
  listLocalSuppliersHandler,
} from "./candidates.controller.js";

const candidatesRoute = new Hono<{ Variables: { user: RequestUser } }>();

candidatesRoute.get("/fragrance", requirePerm(PERMISSIONS.purchase.fragranceRead), validate("query", QueryPurchaseRmCandidateSchema, 400), listFragranceHandler);
candidatesRoute.get("/fragrance/:rm_slug/suppliers", requirePerm(PERMISSIONS.purchase.fragranceRead), validate("param", ParamPurchaseRmCandidateSchema, 400), listFragranceSuppliersHandler);
candidatesRoute.post("/fragrance/:rm_slug/add-to-draft", requirePerm(PERMISSIONS.purchase.fragranceWrite), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateDraftActionSchema, 400), addFragranceHandler);

candidatesRoute.get("/general/local", requirePerm(PERMISSIONS.purchase.localRead), validate("query", QueryPurchaseRmCandidateSchema, 400), listLocalHandler);
candidatesRoute.get("/general/local/:rm_slug/suppliers", requirePerm(PERMISSIONS.purchase.localRead), validate("param", ParamPurchaseRmCandidateSchema, 400), listLocalSuppliersHandler);
candidatesRoute.post("/general/local/:rm_slug/add-to-draft", requirePerm(PERMISSIONS.purchase.localWrite), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateDraftActionSchema, 400), addLocalHandler);

candidatesRoute.get("/general/import", requirePerm(PERMISSIONS.purchase.importRead), validate("query", QueryPurchaseRmCandidateSchema, 400), listImportHandler);
candidatesRoute.get("/general/import/:rm_slug/suppliers", requirePerm(PERMISSIONS.purchase.importRead), validate("param", ParamPurchaseRmCandidateSchema, 400), listImportSuppliersHandler);
candidatesRoute.post("/general/import/:rm_slug/add-to-draft", requirePerm(PERMISSIONS.purchase.importWrite), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateDraftActionSchema, 400), addImportHandler);

export default candidatesRoute;
