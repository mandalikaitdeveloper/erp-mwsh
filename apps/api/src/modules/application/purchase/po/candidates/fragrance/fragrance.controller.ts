import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { getValidated } from "../../../../../../lib/validator.js";
import { logActivity } from "../../../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../../../types/index.js";
import type {
  ParamPurchaseRmSupplierCompareDTO,
  QueryPurchaseRmCandidateDTO,
  RequestPurchaseRmCandidateDraftActionDTO,
} from "./fragrance.schema.js";
import * as fragranceService from "./fragrance.service.js";

export const listFragranceCandidatesHandler = async (c: Context) => {
  const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
  const data = await fragranceService.listFragranceCandidates(query);
  return sendSuccess(c, data, 200);
};

export const listFragranceSuppliersHandler = async (c: Context) => {
  const { rm_slug } = getValidated<ParamPurchaseRmSupplierCompareDTO>(c, "param");
  return sendSuccess(c, await fragranceService.listFragranceSuppliers(rm_slug), 200);
};

export const addFragranceCandidateToDraftHandler = async (c: Context) => {
  const { rm_slug } = getValidated<ParamPurchaseRmSupplierCompareDTO>(c, "param");
  const body = getValidated<RequestPurchaseRmCandidateDraftActionDTO>(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const data = await fragranceService.addFragranceCandidateToDraft(rm_slug, body, actorEmail);
  await logActivity(c, "CREATE", `RM fragrance ${rm_slug} ditambahkan ke draft PO ${data.slug}`);
  // This action may create or update a draft, but the candidate-add operation itself is newly created.
  return sendSuccess(c, data, 201);
};
