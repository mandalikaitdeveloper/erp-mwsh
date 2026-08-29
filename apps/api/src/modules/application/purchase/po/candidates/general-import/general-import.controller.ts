import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { getValidated } from "../../../../../../lib/validator.js";
import type { QueryPurchaseRmCandidateDTO } from "./general-import.schema.js";
import * as generalImportService from "./general-import.service.js";

export const listGeneralImportCandidatesHandler = async (c: Context) => {
  const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
  const data = await generalImportService.listGeneralImportCandidates(query);
  return sendSuccess(c, data, 200);
};
