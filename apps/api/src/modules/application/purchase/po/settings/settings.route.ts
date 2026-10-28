import { Hono } from "hono";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { settingsHandler } from "./settings.controller.js";

const settingsRoute = new Hono<{ Variables: { user: RequestUser } }>();
// Any category read key: every PO screen needs the flag to show or hide the approval step.
const readPermissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] as const;

settingsRoute.get("/settings", requireAnyPerm(...readPermissions), settingsHandler);

export default settingsRoute;
