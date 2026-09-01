import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { getValidated } from "../../../../../../lib/validator.js";
import type { QueryPurchaseRmCandidateDTO } from "./general-local.schema.js";
import * as generalLocalService from "./general-local.service.js";
import type { ParamPurchaseRmSupplierCompareDTO } from "../../suppliers/suppliers.schema.js";
import type { RequestUser } from "../../../../../../types/index.js";
import type { RequestPurchaseRmCandidateDraftActionDTO } from "../fragrance/fragrance.schema.js";
import { logActivity } from "../../../../../../lib/activity-logger.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listGeneralLocalCandidatesHandler = async (c: PurchaseContext) => {
  const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
  const data = await generalLocalService.listGeneralLocalCandidates(query);
  return sendSuccess(c, data, 200);
};

export const addGeneralLocalCandidateToDraftHandler = async (c: PurchaseContext) => {
  const { rm_slug } = getValidated<ParamPurchaseRmSupplierCompareDTO>(c, "param");
  const body = getValidated<RequestPurchaseRmCandidateDraftActionDTO>(c, "json");
  const actor = c.get("user");
  const data = await generalLocalService.addGeneralLocalCandidateToDraft(rm_slug, body, actor.email, actor);
  await logActivity(c, "CREATE", `RM local ${rm_slug} ditambahkan ke draft PO ${data.slug}`);
  return sendSuccess(c, data, 201);
};

export const listGeneralLocalSuppliersHandler = async (c: PurchaseContext) => {
  const { rm_slug } = getValidated<ParamPurchaseRmSupplierCompareDTO>(c, "param");
  return sendSuccess(c, await generalLocalService.listGeneralLocalSuppliers(rm_slug), 200);
};
