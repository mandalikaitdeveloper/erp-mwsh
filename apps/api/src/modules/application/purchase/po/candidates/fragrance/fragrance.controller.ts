import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { getValidated } from "../../../../../../lib/validator.js";
import type { QueryPurchaseRmCandidateDTO } from "./fragrance.schema.js";
import * as fragranceService from "./fragrance.service.js";

export const listFragranceCandidatesHandler = async (c: Context) => {
  const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
  const data = await fragranceService.listFragranceCandidates(query);
  return sendSuccess(c, data, 200);
};
