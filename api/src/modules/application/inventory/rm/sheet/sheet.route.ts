import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { ParamResyncRMSheetSchema } from "./sheet.schema.js";
import {
    resyncOneHandler,
    resyncFailedHandler,
    resyncAllHandler,
    getResyncAllStatusHandler,
} from "./sheet.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const sheetRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Specific paths MUST come before dynamic /:slug
sheetRoute.post(
    "/resync-all",
    requirePerm("inventory:rm:write"),
    resyncAllHandler,
);
sheetRoute.get(
    "/resync-all/status",
    requirePerm("inventory:rm:read"),
    getResyncAllStatusHandler,
);
sheetRoute.post(
    "/resync-failed",
    requirePerm("inventory:rm:write"),
    resyncFailedHandler,
);
sheetRoute.post(
    "/resync/:slug",
    requirePerm("inventory:rm:write"),
    validate("param", ParamResyncRMSheetSchema),
    resyncOneHandler,
);

export default sheetRoute;
