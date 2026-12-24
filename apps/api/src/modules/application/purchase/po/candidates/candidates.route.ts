import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../../lib/validator.js";
import { forbidActAs } from "../../../../../middleware/act-as.js";
import { requireAnyPerm, requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
  ParamPurchaseRmCandidateSchema,
  QueryPurchaseRmCandidateSchema,
  RequestPurchaseRmCandidateApproveSchema,
  RequestPurchaseRmCandidateBulkApproveSchema,
  RequestPurchaseRmCandidateCorrectionDeleteSchema,
  RequestPurchaseRmCandidateCorrectionSchema,
  RequestPurchaseRmCandidateDraftActionSchema,
} from "./candidates.schema.js";
import { QueryApproversSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import {
  approversFragranceHandler,
  approversImportHandler,
  approversLocalHandler,
  addFragranceHandler,
  addImportHandler,
  addLocalHandler,
  approveFragranceHandler,
  approveImportHandler,
  approveLocalHandler,
  bulkApproveFragranceHandler,
  bulkApproveImportHandler,
  bulkApproveLocalHandler,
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

// Bulk WO approval (BR2): no :item_id, so these come before the per-item paths of each category.
candidatesRoute.post("/fragrance/work-order/approve-bulk", requirePerm(PERMISSIONS.purchase.fragranceCandidateApprove), forbidActAs, validate("json", RequestPurchaseRmCandidateBulkApproveSchema, 400), bulkApproveFragranceHandler);
candidatesRoute.post("/general/local/work-order/approve-bulk", requirePerm(PERMISSIONS.purchase.localCandidateApprove), forbidActAs, validate("json", RequestPurchaseRmCandidateBulkApproveSchema, 400), bulkApproveLocalHandler);
candidatesRoute.post("/general/import/work-order/approve-bulk", requirePerm(PERMISSIONS.purchase.importCandidateApprove), forbidActAs, validate("json", RequestPurchaseRmCandidateBulkApproveSchema, 400), bulkApproveImportHandler);

// Approver boxes (BR15): static paths, before the per-item paths of each category.
candidatesRoute.get("/fragrance/approvers", requirePerm(PERMISSIONS.purchase.fragranceRead), validate("query", QueryApproversSchema, 400), approversFragranceHandler);
candidatesRoute.get("/general/local/approvers", requirePerm(PERMISSIONS.purchase.localRead), validate("query", QueryApproversSchema, 400), approversLocalHandler);
candidatesRoute.get("/general/import/approvers", requirePerm(PERMISSIONS.purchase.importRead), validate("query", QueryApproversSchema, 400), approversImportHandler);

// The totals read (BR21, R36): the two forecast keys read the totals of the new flow; the candidate keys of the category read the
// unfinished legacy units. `purchase:po:<category>:read` alone is 403 (AC28b). The service refines it (403 when no legacy unit is left).
candidatesRoute.get("/fragrance", requireAnyPerm(PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve, PERMISSIONS.purchase.fragranceCandidateApprove, PERMISSIONS.purchase.fragranceCandidateCorrection), validate("query", QueryPurchaseRmCandidateSchema, 400), listFragranceHandler);
candidatesRoute.get("/fragrance/:item_id/suppliers", requirePerm(PERMISSIONS.purchase.fragranceRead), validate("param", ParamPurchaseRmCandidateSchema, 400), listFragranceSuppliersHandler);
candidatesRoute.post("/fragrance/:item_id/add-to-draft", requirePerm(PERMISSIONS.purchase.fragranceWrite), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateDraftActionSchema, 400), addFragranceHandler);
candidatesRoute.post("/fragrance/:item_id/work-order/approve", requirePerm(PERMISSIONS.purchase.fragranceCandidateApprove), forbidActAs, validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateApproveSchema, 400), approveFragranceHandler);
candidatesRoute.put("/fragrance/:item_id/correction", requirePerm(PERMISSIONS.purchase.fragranceCandidateCorrection), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateCorrectionSchema, 400), correctionFragranceHandler);
candidatesRoute.delete("/fragrance/:item_id/correction", requirePerm(PERMISSIONS.purchase.fragranceCandidateCorrection), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateCorrectionDeleteSchema, 400), deleteCorrectionFragranceHandler);

candidatesRoute.get("/general/local", requireAnyPerm(PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve, PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.localCandidateCorrection), validate("query", QueryPurchaseRmCandidateSchema, 400), listLocalHandler);
candidatesRoute.get("/general/local/:item_id/suppliers", requirePerm(PERMISSIONS.purchase.localRead), validate("param", ParamPurchaseRmCandidateSchema, 400), listLocalSuppliersHandler);
candidatesRoute.post("/general/local/:item_id/add-to-draft", requirePerm(PERMISSIONS.purchase.localWrite), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateDraftActionSchema, 400), addLocalHandler);
candidatesRoute.post("/general/local/:item_id/work-order/approve", requirePerm(PERMISSIONS.purchase.localCandidateApprove), forbidActAs, validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateApproveSchema, 400), approveLocalHandler);
candidatesRoute.put("/general/local/:item_id/correction", requirePerm(PERMISSIONS.purchase.localCandidateCorrection), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateCorrectionSchema, 400), correctionLocalHandler);
candidatesRoute.delete("/general/local/:item_id/correction", requirePerm(PERMISSIONS.purchase.localCandidateCorrection), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateCorrectionDeleteSchema, 400), deleteCorrectionLocalHandler);

candidatesRoute.get("/general/import", requireAnyPerm(PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve, PERMISSIONS.purchase.importCandidateApprove, PERMISSIONS.purchase.importCandidateCorrection), validate("query", QueryPurchaseRmCandidateSchema, 400), listImportHandler);
candidatesRoute.get("/general/import/:item_id/suppliers", requirePerm(PERMISSIONS.purchase.importRead), validate("param", ParamPurchaseRmCandidateSchema, 400), listImportSuppliersHandler);
candidatesRoute.post("/general/import/:item_id/add-to-draft", requirePerm(PERMISSIONS.purchase.importWrite), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateDraftActionSchema, 400), addImportHandler);
candidatesRoute.post("/general/import/:item_id/work-order/approve", requirePerm(PERMISSIONS.purchase.importCandidateApprove), forbidActAs, validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateApproveSchema, 400), approveImportHandler);
candidatesRoute.put("/general/import/:item_id/correction", requirePerm(PERMISSIONS.purchase.importCandidateCorrection), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateCorrectionSchema, 400), correctionImportHandler);
candidatesRoute.delete("/general/import/:item_id/correction", requirePerm(PERMISSIONS.purchase.importCandidateCorrection), validate("param", ParamPurchaseRmCandidateSchema, 400), validate("json", RequestPurchaseRmCandidateCorrectionDeleteSchema, 400), deleteCorrectionImportHandler);

export default candidatesRoute;
