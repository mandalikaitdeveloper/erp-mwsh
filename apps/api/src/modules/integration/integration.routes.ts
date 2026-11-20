import { Hono } from "hono";
import type { Context } from "hono";
import { env } from "../../config/env.js";
import { authenticateIntegration } from "../../middleware/integration-auth.js";
import { rateLimiter } from "../../middleware/rate.limit.js";
import type { IntegrationClientContext } from "../../types/index.js";
import catalogFgRoute from "./catalog/fg/fg.route.js";
import catalogOutletRoute from "./catalog/outlet/outlet.route.js";
import outletRoute from "./outlet/outlet.route.js";
import forecastGroupRoute from "./forecast-group/forecast-group.route.js";
import outletStockRoute from "./outlet-stock/outlet-stock.route.js";
import purchaseOrderRoute from "./purchase-order/purchase-order.route.js";
import stockDocumentRoute from "./stock-document/stock-document.route.js";
import warehouseRoute from "./warehouse/warehouse.route.js";

// Rate limit per client, bukan per IP (spec D13). Dijalankan setelah auth agar identitas tersedia.
const integrationRateLimit = rateLimiter({
    namespace: "integration",
    maxRequests: env.INTEGRATION_RATE_LIMIT_PER_MIN,
    interval: 60,
    temporaryBlockDuration: 60,
    enableBlocking: false,
    enableLogging: env.isProduction,
    identify: (c: Context) => `client:${(c.get("integrationClient") as IntegrationClientContext).code}`,
});

const integrationRoutes = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>()
    .use(authenticateIntegration)
    .use(integrationRateLimit);

integrationRoutes.route("/catalog/finished-goods", catalogFgRoute);
integrationRoutes.route("/catalog/outlets", catalogOutletRoute);
integrationRoutes.route("/outlets", outletRoute);
integrationRoutes.route("/forecast-groups", forecastGroupRoute);
integrationRoutes.route("/outlets", outletStockRoute);
integrationRoutes.route("/purchase-orders", purchaseOrderRoute);
integrationRoutes.route("/stock-documents", stockDocumentRoute);
integrationRoutes.route("/warehouses", warehouseRoute);

export default integrationRoutes;
