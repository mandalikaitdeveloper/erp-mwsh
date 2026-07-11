import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { RequestSupplierImportSchema, ParamSupplierImportSchema } from "./import.schema.js";
import {
    previewHandler,
    getPreviewHandler,
    executeHandler,
    getStatusHandler,
} from "./import.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const importRoute = new Hono<{ Variables: { user: RequestUser } }>();

importRoute.post(
    "/preview",
    requirePerm("supplier:read"),
    previewHandler,
);

importRoute.get(
    "/preview/:import_id",
    requirePerm("supplier:read"),
    validate("param", ParamSupplierImportSchema),
    getPreviewHandler,
);

importRoute.post(
    "/execute",
    requirePerm("supplier:create"),
    validate("json", RequestSupplierImportSchema),
    executeHandler,
);

importRoute.get(
    "/status/:import_id",
    requirePerm("supplier:read"),
    validate("param", ParamSupplierImportSchema),
    getStatusHandler,
);

export default importRoute;
