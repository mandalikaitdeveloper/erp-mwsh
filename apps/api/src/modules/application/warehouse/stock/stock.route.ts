import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { rateLimiter } from "../../../../middleware/rate.limit.js";
import { validate } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamWarehouseStockSchema, QueryWarehouseStockSchema } from "./stock.schema.js";
import { readHandler } from "./stock.controller.js";

const createStockRoute = () => {
    const route = new Hono<{ Variables: { user: RequestUser } }>();
    // S22: an aggregate read per request, same budget as the outlet stock view.
    const limitReads = rateLimiter({ namespace: "warehouse-stock", maxRequests: 30, interval: 60,
        temporaryBlockDuration: 0, enableBlocking: false });
    // The key opens the endpoint. The service adds the Warehouse read scope and answers 404 outside it.
    route.get("/:slug/stock",
        requirePerm("warehouse:stock:read"),
        limitReads,
        validate("param", ParamWarehouseStockSchema),
        validate("query", QueryWarehouseStockSchema),
        readHandler,
    );
    return route;
};
export default createStockRoute;
