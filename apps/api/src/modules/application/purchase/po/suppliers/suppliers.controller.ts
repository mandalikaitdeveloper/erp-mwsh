import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { ParamPurchaseRmSupplierCompareDTO } from "./suppliers.schema.js";
import * as suppliersService from "./suppliers.service.js";

export const listSuppliersHandler = async (c: Context) => {
  const { rm_slug } = getValidated<ParamPurchaseRmSupplierCompareDTO>(c, "param");
  const data = await suppliersService.listSuppliersForRm(rm_slug);

  return sendSuccess(c, data, 200);
};
