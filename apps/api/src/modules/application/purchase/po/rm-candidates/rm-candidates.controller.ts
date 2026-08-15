import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type {
  ParamPurchaseRmCandidateDTO,
  QueryPurchaseRmCandidateDTO,
} from "./rm-candidates.schema.js";
import * as rmCandidatesService from "./rm-candidates.service.js";

export const listCandidatesHandler = async (c: Context) => {
  const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
  const data = await rmCandidatesService.listCandidates(query);

  return sendSuccess(c, data, 200);
};

export const listSuppliersHandler = async (c: Context) => {
  const { rm_slug } = getValidated<ParamPurchaseRmCandidateDTO>(c, "param");
  const data = await rmCandidatesService.listSuppliersForRm(rm_slug);

  return sendSuccess(c, data, 200);
};
