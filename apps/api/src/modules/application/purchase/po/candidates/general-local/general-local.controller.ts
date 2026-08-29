import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { getValidated } from "../../../../../../lib/validator.js";
import type { QueryPurchaseRmCandidateDTO } from "./general-local.schema.js";
import * as generalLocalService from "./general-local.service.js";

export const listGeneralLocalCandidatesHandler = async (c: Context) => {
  const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
  const data = await generalLocalService.listGeneralLocalCandidates(query);
  return sendSuccess(c, data, 200);
};
