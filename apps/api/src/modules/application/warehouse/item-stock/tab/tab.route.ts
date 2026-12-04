import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { requirePerm } from "../../../../../middleware/permission.js";
import { rateLimiter } from "../../../../../middleware/rate.limit.js";
import { validate } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamItemStockTabSchema, QueryItemStockTabSchema } from "./tab.schema.js";
import { readHandler } from "./tab.controller.js";

// Detail Gudang tab "Stok" of item stock (api.md → Endpoints). The key is the old Warehouse stock key (BR30), and the
// Warehouse scope of the service answers 404 outside it (AB4). The path is /:slug/item-stock, so the old /:slug/stock stays.
const createItemStockTabRoute = () => {
    const route = new Hono<{ Variables: { user: RequestUser } }>();
    // S15: 60 reads per minute (api.md → Rate limits).
    const limitReads = rateLimiter({
        namespace: "warehouse-item-stock-tab",
        maxRequests: 60,
        interval: 60,
        temporaryBlockDuration: 0,
        enableBlocking: false,
    });
    route.get("/:slug/item-stock",
        requirePerm(PERMISSIONS.warehouse.stockRead),
        limitReads,
        validate("param", ParamItemStockTabSchema),
        validate("query", QueryItemStockTabSchema),
        readHandler,
    );
    return route;
};

export default createItemStockTabRoute;
