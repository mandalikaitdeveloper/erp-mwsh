import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { ParamForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import * as modelHistoryService from "./model-history.service.js";

export const listModelHistoryHandler = async (c: Context) => {
  const { rm_slug } = getValidated<ParamForecastRmDTO>(c, "param");
  return sendSuccess(c, await modelHistoryService.listModelHistory(rm_slug), 200);
};
