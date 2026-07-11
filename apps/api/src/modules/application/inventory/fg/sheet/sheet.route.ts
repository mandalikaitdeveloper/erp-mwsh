import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { ParamResyncFGSheetSchema } from "./sheet.schema.js";
import { resyncOneHandler, resyncFailedHandler, resyncAllHandler, resyncAllStatusHandler } from "./sheet.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const sheetRoute = new Hono<{ Variables: { user: RequestUser } }>();

sheetRoute.post(
    "/resync-failed",
    requirePerm("inventory:fg:write"),
    resyncFailedHandler,
);

sheetRoute.post(
    "/resync-all",
    requirePerm("inventory:fg:write"),
    resyncAllHandler,
);

sheetRoute.get(
    "/resync-all/status",
    requirePerm("inventory:fg:read"),
    resyncAllStatusHandler,
);

sheetRoute.post(
    "/resync/:slug",
    requirePerm("inventory:fg:write"),
    validate("param", ParamResyncFGSheetSchema),
    resyncOneHandler,
);

export default sheetRoute;

