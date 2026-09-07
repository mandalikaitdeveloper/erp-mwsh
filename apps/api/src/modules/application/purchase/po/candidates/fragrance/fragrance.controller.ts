import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { getValidated } from "../../../../../../lib/validator.js";
import { logActivity } from "../../../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../../../types/index.js";
import type {
  ParamPurchaseRmSupplierCompareDTO,
  QueryPurchaseRmCandidateDTO,
  RequestPurchaseRmCandidateDraftActionDTO,
} from "../candidates.schema.js";
import * as fragranceService from "./fragrance.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listFragranceCandidatesHandler = async (c: PurchaseContext) => {
  const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
  const data = await fragranceService.listFragranceCandidates(query);
  return sendSuccess(c, data, 200);
};

export const listFragranceSuppliersHandler = async (c: PurchaseContext) => {
  const { rm_slug } = getValidated<ParamPurchaseRmSupplierCompareDTO>(c, "param");
  return sendSuccess(c, await fragranceService.listFragranceSuppliers(rm_slug), 200);
};

export const addFragranceCandidateToDraftHandler = async (c: PurchaseContext) => {
  const { rm_slug } = getValidated<ParamPurchaseRmSupplierCompareDTO>(c, "param");
  const body = getValidated<RequestPurchaseRmCandidateDraftActionDTO>(c, "json");
  const actor = c.get("user");
  const data = await fragranceService.addFragranceCandidateToDraft(rm_slug, body, actor.email, actor);
  await logActivity(c, "CREATE", `RM fragrance ${rm_slug} ditambahkan ke draft PO ${data.slug}`);
  // This action may create or update a draft, but the candidate-add operation itself is newly created.
  return sendSuccess(c, data, 201);
};
