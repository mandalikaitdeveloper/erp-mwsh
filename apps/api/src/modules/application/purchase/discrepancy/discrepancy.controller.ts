import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { QueryPurchaseOrderDiscrepancyDTO } from "@erp/shared/purchase/discrepancy/discrepancy.schema";
import * as service from "./discrepancy.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: PurchaseContext) => {
  const query = getValidated<QueryPurchaseOrderDiscrepancyDTO>(c, "query");
  return sendSuccess(c, await service.listPurchaseOrderDiscrepancies(query, c.get("user")), 200);
};
