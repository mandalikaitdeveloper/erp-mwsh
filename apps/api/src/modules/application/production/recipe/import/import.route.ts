import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { PRODUCTION_RECIPE_IMPORT_MAX_BODY_BYTES } from "./import-parse.shared.js";
import {
    executeHandler,
    getPreviewHandler,
    getStatusHandler,
    previewHandler,
} from "./import.controller.js";
import {
    ParamProductionRecipeImportSchema,
    RequestProductionRecipeImportSchema,
} from "./import.schema.js";

// Every import route takes the write key: the import changes the recipes (api.md → Permission keys).
const importRoute = new Hono<{ Variables: { user: RequestUser } }>();
const writeKey = PERMISSIONS.production.recipeWrite;

// S06: the multipart body is checked before the file is read. The file limit (10 MiB) answers 413 in `GetUploadedFile`.
importRoute.post("/preview",
    requirePerm(writeKey),
    bodyLimit({
        maxSize: PRODUCTION_RECIPE_IMPORT_MAX_BODY_BYTES,
        onError: () => { throw new PayloadTooLargeError("Ukuran file melebihi batas 10 MB"); },
    }),
    previewHandler,
);

importRoute.get("/preview/:import_id",
    requirePerm(writeKey),
    validate("param", ParamProductionRecipeImportSchema),
    getPreviewHandler,
);

importRoute.post("/execute",
    requirePerm(writeKey),
    validate("json", RequestProductionRecipeImportSchema),
    executeHandler,
);

importRoute.get("/status/:import_id",
    requirePerm(writeKey),
    validate("param", ParamProductionRecipeImportSchema),
    getStatusHandler,
);

export default importRoute;
