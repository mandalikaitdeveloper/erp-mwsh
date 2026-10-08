import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { RequestFGImportSchema, ParamFGImportSchema } from "./import.schema.js";
import {
    previewHandler,
    getPreviewHandler,
    executeHandler,
    getStatusHandler,
} from "./import.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const importRoute = new Hono<{ Variables: { user: RequestUser } }>();

importRoute.post(
    "/preview",
    requirePerm("inventory:fg:write"),
    previewHandler,
);

importRoute.get(
    "/preview/:import_id",
    requirePerm("inventory:fg:read"),
    validate("param", ParamFGImportSchema),
    getPreviewHandler,
);

importRoute.post(
    "/execute",
    requirePerm("inventory:fg:write"),
    requirePerm("inventory:fg-forecast:write"),
    validate("json", RequestFGImportSchema),
    executeHandler,
);

importRoute.get(
    "/status/:import_id",
    requirePerm("inventory:fg:read"),
    validate("param", ParamFGImportSchema),
    getStatusHandler,
);

export default importRoute;
