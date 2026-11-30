import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import { executeHandler, getPreviewHandler, getStatusHandler, previewHandler, templateHandler } from "./import.controller.js";
import { limitReports } from "../issuance-report.shared.js";
import { ITEM_ISSUANCE_IMPORT_MAX_BYTES, ParamItemIssuanceImportSchema, QueryItemIssuanceImportTemplateSchema, RequestExecuteItemIssuanceImportSchema } from "./import.schema.js";

// S06: the limit applies before the multipart body is read. The extra bytes cover the multipart framing;
// the service checks the file itself against ITEM_ISSUANCE_IMPORT_MAX_BYTES.
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

const tooLarge = () => {
    throw new PayloadTooLargeError("File import melebihi 10 MiB");
};

const item = PERMISSIONS.item;
const uploadLimit = bodyLimit({ maxSize: ITEM_ISSUANCE_IMPORT_MAX_BYTES + MULTIPART_OVERHEAD_BYTES, onError: tooLarge });

const importRoute = new Hono();

// Mounted at `/api/app/item/issuance`: the paths are `/fg/import/...` and `/rm/import/...`. Each route has its own permission (S01).
importRoute.get("/fg/import/template", requirePerm(item.fgIssuanceImport), limitReports, validate("query", QueryItemIssuanceImportTemplateSchema, 400), templateHandler("FG"));
importRoute.post("/fg/import/preview", requirePerm(item.fgIssuanceImport), uploadLimit, previewHandler("FG"));
importRoute.get("/fg/import/preview/:import_id", requirePerm(item.fgIssuanceImport), validate("param", ParamItemIssuanceImportSchema), getPreviewHandler("FG"));
importRoute.post("/fg/import/execute", requirePerm(item.fgIssuanceImport), validate("json", RequestExecuteItemIssuanceImportSchema), executeHandler("FG"));
importRoute.get("/fg/import/status/:import_id", requirePerm(item.fgIssuanceImport), validate("param", ParamItemIssuanceImportSchema), getStatusHandler("FG"));

importRoute.get("/rm/import/template", requirePerm(item.rmIssuanceImport), limitReports, validate("query", QueryItemIssuanceImportTemplateSchema, 400), templateHandler("RM"));
importRoute.post("/rm/import/preview", requirePerm(item.rmIssuanceImport), uploadLimit, previewHandler("RM"));
importRoute.get("/rm/import/preview/:import_id", requirePerm(item.rmIssuanceImport), validate("param", ParamItemIssuanceImportSchema), getPreviewHandler("RM"));
importRoute.post("/rm/import/execute", requirePerm(item.rmIssuanceImport), validate("json", RequestExecuteItemIssuanceImportSchema), executeHandler("RM"));
importRoute.get("/rm/import/status/:import_id", requirePerm(item.rmIssuanceImport), validate("param", ParamItemIssuanceImportSchema), getStatusHandler("RM"));

export default importRoute;
