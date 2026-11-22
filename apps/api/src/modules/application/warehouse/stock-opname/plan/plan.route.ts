import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    ParamStockOpnameSchema, QueryStockOpnameItemSchema, QueryStockOpnamePjOptionSchema, QueryStockOpnameSchema,
    RequestCreateStockOpnameSchema, RequestUpdateStockOpnameSchema,
} from "./plan.schema.js";
import { createHandler, detailHandler, itemsHandler, listHandler, pjOptionsHandler, updateHandler } from "./plan.controller.js";

// The key opens the endpoint. The service adds the Warehouse read scope and answers 404 outside it (S05).
const planRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Static paths before /:slug.
planRoute.get("/",
    requirePerm("warehouse:opname:read"),
    validate("query", QueryStockOpnameSchema),
    listHandler,
);

planRoute.get("/pj-options",
    requirePerm("warehouse:opname:write"),
    validate("query", QueryStockOpnamePjOptionSchema),
    pjOptionsHandler,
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
    validate("param", ParamStockOpnameSchema),
    validate("query", QueryStockOpnameItemSchema),
    itemsHandler,
);

export default planRoute;
