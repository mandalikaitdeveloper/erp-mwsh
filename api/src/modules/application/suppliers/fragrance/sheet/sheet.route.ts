import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { ParamSupplierFragranceSheetSchema } from "./sheet.schema.js";
import {
    resyncOneHandler,
    resyncFailedHandler,
    resyncAllHandler,
    getResyncAllStatusHandler,
} from "./sheet.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const sheetRoute = new Hono<{ Variables: { user: RequestUser } }>();

sheetRoute.post("/resync-failed",     requirePerm("supplier:fragrance:update"), resyncFailedHandler);
sheetRoute.post("/resync-all",        requirePerm("supplier:fragrance:update"), resyncAllHandler);
sheetRoute.get( "/resync-all/status", requirePerm("supplier:fragrance:update"), getResyncAllStatusHandler);
sheetRoute.post("/resync/:slug",      requirePerm("supplier:fragrance:update"), validate("param", ParamSupplierFragranceSheetSchema), resyncOneHandler);

export default sheetRoute;
