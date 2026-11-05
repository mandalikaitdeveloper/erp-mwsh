import { Hono } from "hono";
import { INTEGRATION_PURCHASE_ORDER_SCOPES } from "@erp/shared/integration/scope";
import { validate } from "../../../lib/validator.js";
import { requireAnyScope } from "../../../middleware/integration-scope.js";
import type { IntegrationClientContext } from "../../../types/index.js";
import { ParamIntegrationPurchaseOrderSchema, QueryIntegrationPurchaseOrderSchema } from "./purchase-order.schema.js";
import { detailHandler, listHandler } from "./purchase-order.controller.js";

// Any one PO category scope opens both routes; the service reads only the categories held (BR2).
const PURCHASE_ORDER_SCOPES = Object.values(INTEGRATION_PURCHASE_ORDER_SCOPES);

const purchaseOrderRoute = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();

// Auth and the rate limit run in the parent router. Scope before validation, like the outlet stock route.
purchaseOrderRoute.get("/", requireAnyScope(PURCHASE_ORDER_SCOPES), validate("query", QueryIntegrationPurchaseOrderSchema), listHandler);
purchaseOrderRoute.get(
    "/:po_number",
    requireAnyScope(PURCHASE_ORDER_SCOPES),
    validate("param", ParamIntegrationPurchaseOrderSchema),
    detailHandler,
);

export default purchaseOrderRoute;
