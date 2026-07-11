import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { ParamSupplierSheetSchema } from "./sheet.schema.js";
import {
    resyncOneHandler,
    resyncFailedHandler,
    resyncAllHandler,
    getResyncAllStatusHandler,
} from "./sheet.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const sheetRoute = new Hono<{ Variables: { user: RequestUser } }>();

sheetRoute.post("/resync-failed",      requirePerm("supplier:update"), resyncFailedHandler);
sheetRoute.post("/resync-all",         requirePerm("supplier:update"), resyncAllHandler);
sheetRoute.get( "/resync-all/status",  requirePerm("supplier:update"), getResyncAllStatusHandler);
sheetRoute.post("/resync/:slug",       requirePerm("supplier:update"), validate("param", ParamSupplierSheetSchema), resyncOneHandler);

export default sheetRoute;
