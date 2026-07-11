import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { RequestExecuteRMImportSchema, ParamRMImportSchema } from "./import.schema.js";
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
    requirePerm("inventory:rm:read"),
    previewHandler,
);

importRoute.get(
    "/preview/:import_id",
    requirePerm("inventory:rm:read"),
    validate("param", ParamRMImportSchema),
    getPreviewHandler,
);

importRoute.post(
    "/execute",
    requirePerm("inventory:rm:write"),
    validate("json", RequestExecuteRMImportSchema),
    executeHandler,
);

importRoute.get(
    "/status/:import_id",
    requirePerm("inventory:rm:read"),
    validate("param", ParamRMImportSchema),
    getStatusHandler,
);

export default importRoute;
