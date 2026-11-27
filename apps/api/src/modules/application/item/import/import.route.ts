import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import { executeHandler, getPreviewHandler, getStatusHandler, previewHandler } from "./import.controller.js";
import { ITEM_IMPORT_MAX_BYTES, ParamItemImportSchema, RequestExecuteItemImportSchema } from "./import.schema.js";

// S06: the limit applies before the multipart body is read. The extra bytes cover the multipart framing;
// the service checks the file itself against ITEM_IMPORT_MAX_BYTES.
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

const tooLarge = () => {
    throw new PayloadTooLargeError("File import melebihi 5 MiB");
};

const importRoute = new Hono();

// Mounted at `/api/app/item`: the paths are `/fg/import/...` and `/rm/import/...`. Each route has its own permission (S01).
importRoute.post(
    "/fg/import/preview",
    requirePerm(PERMISSIONS.item.fgRead),
    bodyLimit({ maxSize: ITEM_IMPORT_MAX_BYTES + MULTIPART_OVERHEAD_BYTES, onError: tooLarge }),
    previewHandler("FG"),
);
importRoute.get("/fg/import/preview/:import_id", requirePerm(PERMISSIONS.item.fgRead), validate("param", ParamItemImportSchema), getPreviewHandler("FG"));
importRoute.post("/fg/import/execute", requirePerm(PERMISSIONS.item.fgWrite), validate("json", RequestExecuteItemImportSchema), executeHandler("FG"));
importRoute.get("/fg/import/status/:import_id", requirePerm(PERMISSIONS.item.fgRead), validate("param", ParamItemImportSchema), getStatusHandler("FG"));

importRoute.post(
    "/rm/import/preview",
    requirePerm(PERMISSIONS.item.rmRead),
    bodyLimit({ maxSize: ITEM_IMPORT_MAX_BYTES + MULTIPART_OVERHEAD_BYTES, onError: tooLarge }),
    previewHandler("RM"),
);
importRoute.get("/rm/import/preview/:import_id", requirePerm(PERMISSIONS.item.rmRead), validate("param", ParamItemImportSchema), getPreviewHandler("RM"));
importRoute.post("/rm/import/execute", requirePerm(PERMISSIONS.item.rmWrite), validate("json", RequestExecuteItemImportSchema), executeHandler("RM"));
importRoute.get("/rm/import/status/:import_id", requirePerm(PERMISSIONS.item.rmRead), validate("param", ParamItemImportSchema), getStatusHandler("RM"));

export default importRoute;
