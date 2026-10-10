import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { QueryRmWorkOrderHistoryDTO } from "@erp/shared/forecast/rm/work-order.schema";
import * as historyService from "./history.service.js";

export const listHistoryHandler = async (c: Context) => {
  const { rm_slug } = getValidated<{ rm_slug: string }>(c, "param");
  const query = getValidated<QueryRmWorkOrderHistoryDTO>(c, "query");
  return sendSuccess(c, await historyService.listHistory(rm_slug, query), 200);
};
