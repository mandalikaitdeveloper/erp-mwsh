import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { QueryPurchaseRmCandidateDTO } from "./candidates.schema.js";
import * as candidatesService from "./candidates.service.js";

export const listCandidatesHandler = async (c: Context) => {
  const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
  const data = await candidatesService.listCandidates(query);

  return sendSuccess(c, data, 200);
};
