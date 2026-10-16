import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { QueryFGStockSchema, QueryFGStockSummarySchema, RequestAdjustFGStockSchema } from "./stock.schema.js";
import { listHandler, summaryHandler, adjustHandler } from "./stock.controller.js";
import importRoute from "./import/import.route.js";
import rejectRoute from "./reject/reject.route.js";
import type { RequestUser } from "../../../../../types/index.js";

const fgStockRoute = new Hono<{ Variables: { user: RequestUser } }>();

fgStockRoute.route("/import", importRoute);
// Mounted before any dynamic stock path (S06 Langkah 4).
fgStockRoute.route("/rejects", rejectRoute);

fgStockRoute.get("/",
    requirePerm("inventory:fg-stock:read"),
    validate("query", QueryFGStockSchema),
    listHandler,
);

fgStockRoute.get("/summary",
    requirePerm("inventory:fg-stock:read"),
    validate("query", QueryFGStockSummarySchema),
    summaryHandler,
);

fgStockRoute.post("/adjust",
    requirePerm("inventory:fg-stock:write"),
    validate("json", RequestAdjustFGStockSchema),
    adjustHandler,
);

export default fgStockRoute;
