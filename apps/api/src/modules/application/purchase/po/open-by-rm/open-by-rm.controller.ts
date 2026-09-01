import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { ParamPurchaseOrderOpenByRmDTO } from "./open-by-rm.schema.js";
import * as openByRmService from "./open-by-rm.service.js";
import type { RequestUser } from "../../../../../types/index.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const getOpenByRmHandler = async (c: PurchaseContext) => {
  const { rm_slug } = getValidated<ParamPurchaseOrderOpenByRmDTO>(c, "param");

  return sendSuccess(c, await openByRmService.getOpenByRm(rm_slug, c.get("user")), 200);
};
