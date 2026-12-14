import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type {
  ParamPurchaseRmCandidateDTO,
  QueryPurchaseRmCandidateDTO,
  RequestPurchaseRmCandidateApproveDTO,
  RequestPurchaseRmCandidateBulkApproveDTO,
  RequestPurchaseRmCandidateCorrectionDeleteDTO,
  RequestPurchaseRmCandidateCorrectionDTO,
  RequestPurchaseRmCandidateDraftActionDTO,
} from "./candidates.schema.js";
import type { QueryApproversDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import * as approversService from "./candidates.approvers.service.js";
import * as candidatesService from "./candidates.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listFragranceHandler = async (c: PurchaseContext) => {
  const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
  return sendSuccess(c, await candidatesService.listCandidates("FRAGRANCE", query, c.get("user")), 200);
};

export const listLocalHandler = async (c: PurchaseContext) => {
  const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
  return sendSuccess(c, await candidatesService.listCandidates("LOCAL", query, c.get("user")), 200);
};

export const listImportHandler = async (c: PurchaseContext) => {
  const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
  return sendSuccess(c, await candidatesService.listCandidates("IMPORT", query, c.get("user")), 200);
};

const approversHandler = (category: "FRAGRANCE" | "LOCAL" | "IMPORT") => async (c: PurchaseContext) => {
  const query = getValidated<QueryApproversDTO>(c, "query");
  return sendSuccess(c, await approversService.listApprovers(category, query, c.get("user")), 200);
};
export const approversFragranceHandler = approversHandler("FRAGRANCE");
export const approversLocalHandler = approversHandler("LOCAL");
export const approversImportHandler = approversHandler("IMPORT");

const supplierHandler = (category: "FRAGRANCE" | "LOCAL" | "IMPORT") => async (c: PurchaseContext) => {
  const { item_id } = getValidated<ParamPurchaseRmCandidateDTO>(c, "param");
  return sendSuccess(c, await candidatesService.listSuppliers(category, item_id, c.get("user")), 200);
};

const addToDraftHandler = (category: "FRAGRANCE" | "LOCAL" | "IMPORT") => async (c: PurchaseContext) => {
  const { item_id } = getValidated<ParamPurchaseRmCandidateDTO>(c, "param");
  const body = getValidated<RequestPurchaseRmCandidateDraftActionDTO>(c, "json");
  const actor = c.get("user");
  const { data, replayed } = await candidatesService.addToDraft(category, item_id, body, actor, actor.email);
  // A replay returns the first result and writes no second activity log (S11).
  if (!replayed) await logActivity(c, "CREATE", `Item ${category.toLowerCase()} ${item_id} ditambahkan ke draft PO ${data.slug}`);
  return sendSuccess(c, data, 201);
};

const approveHandler = (category: "FRAGRANCE" | "LOCAL" | "IMPORT") => async (c: PurchaseContext) => {
  const { item_id } = getValidated<ParamPurchaseRmCandidateDTO>(c, "param");
  const body = getValidated<RequestPurchaseRmCandidateApproveDTO>(c, "json");
  const actor = c.get("user");
  const data = await candidatesService.approveWorkOrder(category, item_id, body, actor, actor.email);
  await logActivity(c, "UPDATE", `Work Order kandidat ${category.toLowerCase()} ${item_id} ${body.month}/${body.year} disetujui`);
  return sendSuccess(c, data, 200);
};

// One activity entry per call (plan T10), with the approved ids; failed rows wrote nothing.
const bulkApproveHandler = (category: "FRAGRANCE" | "LOCAL" | "IMPORT") => async (c: PurchaseContext) => {
  const body = getValidated<RequestPurchaseRmCandidateBulkApproveDTO>(c, "json");
  const actor = c.get("user");
  const data = await candidatesService.approveWorkOrdersBulk(category, body, actor, actor.email);
  const approvedIds = data.results.filter((row) => row.status === "APPROVED").map((row) => row.work_order_id);
  await logActivity(c, "UPDATE", `Bulk approve Work Order kandidat ${category.toLowerCase()}: ${data.approved_count} disetujui, ${data.failed_count} gagal [${approvedIds.join(", ")}]`);
  return sendSuccess(c, data, 200);
};

const correctionHandler = (category: "FRAGRANCE" | "LOCAL" | "IMPORT") => async (c: PurchaseContext) => {
  const { item_id } = getValidated<ParamPurchaseRmCandidateDTO>(c, "param");
  const body = getValidated<RequestPurchaseRmCandidateCorrectionDTO>(c, "json");
  const actor = c.get("user");
  const data = await candidatesService.saveCorrection(category, item_id, body, actor, actor.email);
  await logActivity(c, "UPDATE", `Koreksi kandidat ${category.toLowerCase()} ${item_id} ${body.month}/${body.year}`);
  return sendSuccess(c, data, 200);
};

const deleteCorrectionHandler = (category: "FRAGRANCE" | "LOCAL" | "IMPORT") => async (c: PurchaseContext) => {
  const { item_id } = getValidated<ParamPurchaseRmCandidateDTO>(c, "param");
  const body = getValidated<RequestPurchaseRmCandidateCorrectionDeleteDTO>(c, "json");
  const actor = c.get("user");
  const data = await candidatesService.deleteCorrection(category, item_id, body, actor, actor.email);
  await logActivity(c, "DELETE", `Koreksi kandidat ${category.toLowerCase()} ${item_id} ${body.month}/${body.year} dihapus`);
  return sendSuccess(c, data, 200);
};

export const listFragranceSuppliersHandler = supplierHandler("FRAGRANCE");
export const listLocalSuppliersHandler = supplierHandler("LOCAL");
export const listImportSuppliersHandler = supplierHandler("IMPORT");
export const addFragranceHandler = addToDraftHandler("FRAGRANCE");
export const addLocalHandler = addToDraftHandler("LOCAL");
export const addImportHandler = addToDraftHandler("IMPORT");
export const approveFragranceHandler = approveHandler("FRAGRANCE");
export const approveLocalHandler = approveHandler("LOCAL");
export const approveImportHandler = approveHandler("IMPORT");
export const bulkApproveFragranceHandler = bulkApproveHandler("FRAGRANCE");
export const bulkApproveLocalHandler = bulkApproveHandler("LOCAL");
export const bulkApproveImportHandler = bulkApproveHandler("IMPORT");
export const correctionFragranceHandler = correctionHandler("FRAGRANCE");
export const correctionLocalHandler = correctionHandler("LOCAL");
export const correctionImportHandler = correctionHandler("IMPORT");
export const deleteCorrectionFragranceHandler = deleteCorrectionHandler("FRAGRANCE");
export const deleteCorrectionLocalHandler = deleteCorrectionHandler("LOCAL");
export const deleteCorrectionImportHandler = deleteCorrectionHandler("IMPORT");
