import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type {
  ParamPurchaseRmCandidateDTO,
  QueryPurchaseRmCandidateDTO,
  RequestPurchaseRmCandidateDraftActionDTO,
} from "./candidates.schema.js";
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

const supplierHandler = (category: "FRAGRANCE" | "LOCAL" | "IMPORT") => async (c: PurchaseContext) => {
  const { rm_slug } = getValidated<ParamPurchaseRmCandidateDTO>(c, "param");
  return sendSuccess(c, await candidatesService.listSuppliers(category, rm_slug, c.get("user")), 200);
};

const addToDraftHandler = (category: "FRAGRANCE" | "LOCAL" | "IMPORT") => async (c: PurchaseContext) => {
  const { rm_slug } = getValidated<ParamPurchaseRmCandidateDTO>(c, "param");
  const body = getValidated<RequestPurchaseRmCandidateDraftActionDTO>(c, "json");
  const actor = c.get("user");
  const data = await candidatesService.addToDraft(category, rm_slug, body, actor, actor.email);
  await logActivity(c, "CREATE", `RM ${category.toLowerCase()} ${rm_slug} ditambahkan ke draft PO ${data.slug}`);
  return sendSuccess(c, data, 201);
};

export const listFragranceSuppliersHandler = supplierHandler("FRAGRANCE");
export const listLocalSuppliersHandler = supplierHandler("LOCAL");
export const listImportSuppliersHandler = supplierHandler("IMPORT");
export const addFragranceHandler = addToDraftHandler("FRAGRANCE");
export const addLocalHandler = addToDraftHandler("LOCAL");
export const addImportHandler = addToDraftHandler("IMPORT");
