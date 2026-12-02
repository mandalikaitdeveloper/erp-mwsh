import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { MAX_FILE_BYTES } from "../../../../../lib/get.file.js";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { RequestSupplierImportSchema, ParamSupplierImportSchema } from "./import.schema.js";
import {
    previewHandler,
    getPreviewHandler,
    executeHandler,
    getStatusHandler,
} from "./import.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const fragImportRoute = new Hono<{ Variables: { user: RequestUser } }>();

fragImportRoute.post(
    "/preview",
    requirePerm("supplier:fragrance:read"),
    bodyLimit({
        maxSize: MAX_FILE_BYTES + 1024 * 1024,
        onError: () => { throw new PayloadTooLargeError("Ukuran multipart melebihi batas 10 MB"); },
    }),
    previewHandler,
);

fragImportRoute.get(
    "/preview/:import_id",
    requirePerm("supplier:fragrance:read"),
    validate("param", ParamSupplierImportSchema),
    getPreviewHandler,
);

fragImportRoute.post(
    "/execute",
    requirePerm("supplier:fragrance:create"),
    validate("json", RequestSupplierImportSchema),
    executeHandler,
);

fragImportRoute.get(
    "/status/:import_id",
    requirePerm("supplier:fragrance:read"),
    validate("param", ParamSupplierImportSchema),
    getStatusHandler,
);

export default fragImportRoute;
