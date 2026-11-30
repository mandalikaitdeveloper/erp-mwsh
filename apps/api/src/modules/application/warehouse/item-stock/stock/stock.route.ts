import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { requirePerm } from "../../../../../middleware/permission.js";
import { rateLimiter } from "../../../../../middleware/rate.limit.js";
import { validate } from "../../../../../lib/validator.js";
import {
    QueryItemStockSchema,
    QueryItemStockSummarySchema,
    RequestAdjustItemStockFgSchema,
    RequestAdjustItemStockRmSchema,
} from "./stock.schema.js";
import { createStockHandlers } from "./stock.controller.js";

// Item stock reads and writes (api.md → Endpoints). Static paths only; each type has its own keys (BR30 keys stay on the old stock).
// S15: list and summary reads share one budget of 60 per minute (api.md → Rate limits).
const route = new Hono();
const limitReads = rateLimiter({
    namespace: "warehouse-item-stock-read",
    maxRequests: 60,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});
// S15: adjust posts stock and shares one budget of 30 per minute (api.md → Rate limits).
const limitWrites = rateLimiter({
    namespace: "warehouse-item-stock-write",
    maxRequests: 30,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});

const fg = createStockHandlers("FG");
const rm = createStockHandlers("RM");
const keys = PERMISSIONS.warehouse;

route.get("/fg", requirePerm(keys.itemStockFgRead), limitReads, validate("query", QueryItemStockSchema), fg.list);
route.get("/fg/summary", requirePerm(keys.itemStockFgRead), limitReads, validate("query", QueryItemStockSummarySchema), fg.summary);
route.get("/fg/locations", requirePerm(keys.itemStockFgRead), fg.locations);

route.get("/rm", requirePerm(keys.itemStockRmRead), limitReads, validate("query", QueryItemStockSchema), rm.list);
route.get("/rm/summary", requirePerm(keys.itemStockRmRead), limitReads, validate("query", QueryItemStockSummarySchema), rm.summary);
route.get("/rm/locations", requirePerm(keys.itemStockRmRead), rm.locations);

route.post("/fg/adjust", requirePerm(keys.itemStockFgWrite), limitWrites, validate("json", RequestAdjustItemStockFgSchema), fg.adjust);
route.post("/rm/adjust", requirePerm(keys.itemStockRmWrite), limitWrites, validate("json", RequestAdjustItemStockRmSchema), rm.adjust);

export default route;
