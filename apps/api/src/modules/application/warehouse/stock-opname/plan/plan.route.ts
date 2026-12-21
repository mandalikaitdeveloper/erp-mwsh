import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { rateLimiter } from "../../../../../middleware/rate.limit.js";
import { validate } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    ParamStockOpnameSchema, QueryStockOpnameItemSchema, QueryStockOpnamePicOptionSchema, QueryStockOpnameSchema,
    RequestCreateStockOpnameSchema, RequestUpdateStockOpnameSchema,
} from "./plan.schema.js";
import { createHandler, detailHandler, itemsHandler, listHandler, picOptionsHandler, updateHandler } from "./plan.controller.js";

// The key opens the endpoint. The service adds the Warehouse read scope and answers 404 outside it (S05).
const planRoute = new Hono<{ Variables: { user: RequestUser } }>();

// S15, S22: the item list reads the whole item set of an opname per page.
const limitItems = rateLimiter({ namespace: "stock-opname-items", maxRequests: 120, interval: 60, temporaryBlockDuration: 0, enableBlocking: false });

// Static paths before /:slug.
planRoute.get("/",
    requirePerm("warehouse:opname:read"),
    validate("query", QueryStockOpnameSchema),
    listHandler,
);

planRoute.get("/pic-options",
    requirePerm("warehouse:opname:write"),
    validate("query", QueryStockOpnamePicOptionSchema),
    picOptionsHandler,
);

planRoute.post("/",
    requirePerm("warehouse:opname:write"),
    validate("json", RequestCreateStockOpnameSchema),
    createHandler,
);

planRoute.put("/:slug",
    requirePerm("warehouse:opname:write"),
    validate("param", ParamStockOpnameSchema),
    validate("json", RequestUpdateStockOpnameSchema),
    updateHandler,
);

planRoute.get("/:slug",
    requirePerm("warehouse:opname:read"),
    validate("param", ParamStockOpnameSchema),
    detailHandler,
);

planRoute.get("/:slug/items",
    requirePerm("warehouse:opname:read"),
    limitItems,
    validate("param", ParamStockOpnameSchema),
    validate("query", QueryStockOpnameItemSchema),
    itemsHandler,
);

export default planRoute;
