import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
  ParamPurchaseRmCandidateSchema,
  QueryPurchaseRmCandidateSchema,
  RequestPurchaseRmCandidateApproveSchema,
  RequestPurchaseRmCandidateCorrectionDeleteSchema,
  RequestPurchaseRmCandidateCorrectionSchema,
  RequestPurchaseRmCandidateDraftActionSchema,
} from "./candidates.schema.js";
import {
  addFragranceHandler,
  addImportHandler,
  addLocalHandler,
  approveFragranceHandler,
  approveImportHandler,
  approveLocalHandler,
  correctionFragranceHandler,
  correctionImportHandler,
  correctionLocalHandler,
  deleteCorrectionFragranceHandler,
  deleteCorrectionImportHandler,
  deleteCorrectionLocalHandler,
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
candidatesRoute.post("/fragrance/:rm_slug/work-order/approve", requirePerm(PERMISSIONS.purchase.fragranceCandidateApprove), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateApproveSchema, 400), approveFragranceHandler);
candidatesRoute.put("/fragrance/:rm_slug/correction", requirePerm(PERMISSIONS.purchase.fragranceCandidateCorrection), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateCorrectionSchema, 400), correctionFragranceHandler);
candidatesRoute.delete("/fragrance/:rm_slug/correction", requirePerm(PERMISSIONS.purchase.fragranceCandidateCorrection), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateCorrectionDeleteSchema, 400), deleteCorrectionFragranceHandler);

candidatesRoute.get("/general/local", requirePerm(PERMISSIONS.purchase.localRead), validate("query", QueryPurchaseRmCandidateSchema, 400), listLocalHandler);
candidatesRoute.get("/general/local/:rm_slug/suppliers", requirePerm(PERMISSIONS.purchase.localRead), validate("param", ParamPurchaseRmCandidateSchema, 400), listLocalSuppliersHandler);
candidatesRoute.post("/general/local/:rm_slug/add-to-draft", requirePerm(PERMISSIONS.purchase.localWrite), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateDraftActionSchema, 400), addLocalHandler);
candidatesRoute.post("/general/local/:rm_slug/work-order/approve", requirePerm(PERMISSIONS.purchase.localCandidateApprove), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateApproveSchema, 400), approveLocalHandler);
candidatesRoute.put("/general/local/:rm_slug/correction", requirePerm(PERMISSIONS.purchase.localCandidateCorrection), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateCorrectionSchema, 400), correctionLocalHandler);
candidatesRoute.delete("/general/local/:rm_slug/correction", requirePerm(PERMISSIONS.purchase.localCandidateCorrection), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateCorrectionDeleteSchema, 400), deleteCorrectionLocalHandler);

candidatesRoute.get("/general/import", requirePerm(PERMISSIONS.purchase.importRead), validate("query", QueryPurchaseRmCandidateSchema, 400), listImportHandler);
candidatesRoute.get("/general/import/:rm_slug/suppliers", requirePerm(PERMISSIONS.purchase.importRead), validate("param", ParamPurchaseRmCandidateSchema, 400), listImportSuppliersHandler);
candidatesRoute.post("/general/import/:rm_slug/add-to-draft", requirePerm(PERMISSIONS.purchase.importWrite), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateDraftActionSchema, 400), addImportHandler);
candidatesRoute.post("/general/import/:rm_slug/work-order/approve", requirePerm(PERMISSIONS.purchase.importCandidateApprove), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateApproveSchema, 400), approveImportHandler);
candidatesRoute.put("/general/import/:rm_slug/correction", requirePerm(PERMISSIONS.purchase.importCandidateCorrection), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateCorrectionSchema, 400), correctionImportHandler);
candidatesRoute.delete("/general/import/:rm_slug/correction", requirePerm(PERMISSIONS.purchase.importCandidateCorrection), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateCorrectionDeleteSchema, 400), deleteCorrectionImportHandler);

export default candidatesRoute;
