import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { QueryRMStockSchema, QueryRMStockSummarySchema, RequestAdjustRMStockSchema } from "./stock.schema.js";
import { listHandler, summaryHandler, adjustHandler } from "./stock.controller.js";
import importRoute from "./import/import.route.js";
import type { RequestUser } from "../../../../../types/index.js";

const rmStockRoute = new Hono<{ Variables: { user: RequestUser } }>();

rmStockRoute.route("/import", importRoute);

rmStockRoute.get("/",
    requirePerm("inventory:rm-stock:read"),
    validate("query", QueryRMStockSchema),
    listHandler,
);

rmStockRoute.get("/summary",
    requirePerm("inventory:rm-stock:read"),
    validate("query", QueryRMStockSummarySchema),
    summaryHandler,
);

rmStockRoute.post("/adjust",
    requirePerm("inventory:rm-stock:write"),
    validate("json", RequestAdjustRMStockSchema),
    adjustHandler,
);

export default rmStockRoute;
