import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import type { IntegrationClientContext } from "../../../types/index.js";
import * as purchaseOrderService from "./purchase-order.service.js";
import type { ParamIntegrationPurchaseOrderDTO, QueryIntegrationPurchaseOrderDTO } from "./purchase-order.schema.js";

export const listHandler = async (c: Context) => {
    const client = c.get("integrationClient") as IntegrationClientContext;
    const query = getValidated<QueryIntegrationPurchaseOrderDTO>(c, "query");
    return sendSuccess(c, await purchaseOrderService.list(query, client.scopes), 200);
};

export const detailHandler = async (c: Context) => {
    const client = c.get("integrationClient") as IntegrationClientContext;
    const { po_number } = getValidated<ParamIntegrationPurchaseOrderDTO>(c, "param");
    return sendSuccess(c, await purchaseOrderService.detail(po_number, client.scopes), 200);
};
