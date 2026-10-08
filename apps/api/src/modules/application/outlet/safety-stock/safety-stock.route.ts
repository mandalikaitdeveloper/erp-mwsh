import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { rateLimiter } from "../../../../middleware/rate.limit.js";
import { validate } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { QueryOutletSafetyStockSchema } from "./safety-stock.schema.js";
import { detailHandler, summaryHandler } from "./safety-stock.controller.js";

// Same read permission as Sales data: the output is derived from Sales only, so no new permission is introduced.
const createSafetyStockRoute = () => {
    const route = new Hono<{ Variables: { user: RequestUser } }>();
    const limitReads = rateLimiter({ namespace: "outlet-sales-safety-stock", maxRequests: 30,
        interval: 60, temporaryBlockDuration: 0, enableBlocking: false });
    route.get("/", requirePerm("outlet:sales:read"), limitReads, validate("query", QueryOutletSafetyStockSchema), detailHandler);
    route.get("/summary", requirePerm("outlet:sales:read"), limitReads, validate("query", QueryOutletSafetyStockSchema), summaryHandler);
    return route;
};
export default createSafetyStockRoute;
