import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { rateLimiter } from "../../../../middleware/rate.limit.js";
import { validate } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamOutletStockSchema, QueryOutletStockDetailSchema, QueryOutletStockSchema } from "./stock.schema.js";
import { detailHandler, listHandler } from "./stock.controller.js";

const createStockRoute = () => {
    const route = new Hono<{ Variables: { user: RequestUser } }>();
    // Summary and detail share one budget for the aggregate stock read.
    const limitReads = rateLimiter({ namespace: "outlet-stock", maxRequests: 30,
        interval: 60, temporaryBlockDuration: 0, enableBlocking: false });
    route.get("/",
        requirePerm("outlet:stock:read"),
        limitReads,
        validate("query", QueryOutletStockSchema),
        listHandler,
    );
    route.get("/:slug",
        requirePerm("outlet:stock:read"),
        limitReads,
        validate("param", ParamOutletStockSchema),
        validate("query", QueryOutletStockDetailSchema),
        detailHandler,
    );
    return route;
};
export default createStockRoute;
