import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { ParamRmWorkOrderHistoryDTO, QueryRmWorkOrderHistoryDTO } from "@erp/shared/forecast/rm/work-order.schema";
import * as historyService from "./history.service.js";

export const listHistoryHandler = async (c: Context) => {
  const { item_id } = getValidated<ParamRmWorkOrderHistoryDTO>(c, "param");
  const query = getValidated<QueryRmWorkOrderHistoryDTO>(c, "query");
  return sendSuccess(c, await historyService.listHistory(item_id, query), 200);
};
