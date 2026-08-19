import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { ParamPurchaseOrderOpenByRmDTO } from "./open-by-rm.schema.js";
import * as openByRmService from "./open-by-rm.service.js";

export const getOpenByRmHandler = async (c: Context) => {
  const { rm_slug } = getValidated<ParamPurchaseOrderOpenByRmDTO>(c, "param");

  return sendSuccess(c, await openByRmService.getOpenByRm(rm_slug), 200);
};
