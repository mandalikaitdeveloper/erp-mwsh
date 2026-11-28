import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { requireAnyPerm } from "../../../../middleware/permission.js";
import { rateLimiter } from "../../../../middleware/rate.limit.js";
import type { RequestUser } from "../../../../types/index.js";
import { myTasksCountHandler } from "./my-tasks.controller.js";

const P = PERMISSIONS.warehouse;

// /api/app/warehouse/my-tasks/*. The warehouse route mounts it before /:slug (api.md C8).
const myTasksRoute = new Hono<{ Variables: { user: RequestUser } }>();

// S22: each call runs the free-difference query and two counts. Same read budget as the Warehouse stock view (SEC-2).
const limitReads = rateLimiter({ namespace: "warehouse-my-tasks", maxRequests: 30, interval: 60,
    temporaryBlockDuration: 0, enableBlocking: false });

// Either read key opens the count; each count inside is shown only with its own key (controller).
myTasksRoute.get("/count", requireAnyPerm(P.transferRead, P.opnameRead), limitReads, myTasksCountHandler);

export default myTasksRoute;
