import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { QueryPurchaseOrderOpenLinesDTO } from "./open-lines.schema.js";
import * as openLinesService from "./open-lines.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listOpenLinesHandler = async (c: PurchaseContext) => {
  const query = getValidated<QueryPurchaseOrderOpenLinesDTO>(c, "query");
  return sendSuccess(c, await openLinesService.listOpenLines(query, c.get("user")), 200);
};
