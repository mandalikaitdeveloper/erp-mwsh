import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { requireAnyPerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { myTasksCountHandler } from "./my-tasks.controller.js";

const P = PERMISSIONS.warehouse;

// /api/app/warehouse/my-tasks/*. The warehouse route mounts it before /:slug (api.md C8).
const myTasksRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Either read key opens the count; each count inside is shown only with its own key (controller).
myTasksRoute.get("/count", requireAnyPerm(P.transferRead, P.opnameRead), myTasksCountHandler);

export default myTasksRoute;
