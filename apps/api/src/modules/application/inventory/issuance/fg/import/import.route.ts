import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { validate } from "../../../../../../lib/validator.js";
import { MAX_FILE_BYTES } from "../../../../../../lib/get.file.js";
import { PayloadTooLargeError } from "../../../../../../lib/errors.js";
import { requirePerm } from "../../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../../types/index.js";
import {
    ParamFGIssuanceImportSchema,
    RequestExecuteFGIssuanceImportSchema,
} from "./import.schema.js";
import {
    executeHandler,
    getPreviewHandler,
    getStatusHandler,
    previewHandler,
} from "./import.controller.js";

const importRoute = new Hono<{ Variables: { user: RequestUser } }>();
const IMPORT_PERMISSION = "inventory:fg-issuance:import";

importRoute.post(
    "/preview",
    requirePerm(IMPORT_PERMISSION),
    bodyLimit({
        maxSize: MAX_FILE_BYTES + 1024 * 1024,
        onError: () => { throw new PayloadTooLargeError("Ukuran multipart melebihi batas 10 MB"); },
    }),
    previewHandler,
);
importRoute.get(
    "/preview/:import_id",
    requirePerm(IMPORT_PERMISSION),
    validate("param", ParamFGIssuanceImportSchema, 400),
    getPreviewHandler,
);
importRoute.post(
    "/execute",
    requirePerm(IMPORT_PERMISSION),
    validate("json", RequestExecuteFGIssuanceImportSchema, 400),
    executeHandler,
);
importRoute.get(
    "/status/:import_id",
    requirePerm(IMPORT_PERMISSION),
    validate("param", ParamFGIssuanceImportSchema, 400),
    getStatusHandler,
);

export default importRoute;
